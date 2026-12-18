import { CourseCompletionService } from '../progress/course-completion.service';
import { computeCourseProgress } from '../learner/learning-progress.util';
import { fetchQualifyingAttendanceCourseIds } from '../progress/attendance-completion.helper';
import { RbacService } from '../rbac/rbac.service';
import { isMandatoryCourse, mandatoryDeadlines } from './mandatory-course';
import {
  ADMIN_MANUAL_REACTIVATION_MESSAGE,
  NON_ADMIN_MANUAL_CANCELLED,
  recordEnrollmentSourcesBatch,
} from './enrollment-sources';
import {
  activeEnrollment,
  enrollmentFields,
  updateActiveProgress,
} from './active-enrollment';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CourseEnrollmentMode,
  EnrollmentRequestStatus,
  EnrollmentSourceType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ensurePendingEnrollmentRequest,
  lockEnrollmentRequestTarget,
} from './pending-enrollment-request';
import {
  requireAcademicLearner,
  assertCourseRegistrationAllowed,
  loadPublishedCourseRegistrationMode,
} from './course-registration-policy';

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly completion: CourseCompletionService,
    private readonly rbac: RbacService,
  ) {}

  async enroll(userId: string, courseId: string) {
    return this.prisma.$transaction(async (db) => {
      await requireAcademicLearner(db, userId);
      const mode = await loadPublishedCourseRegistrationMode(db, courseId);
      await lockEnrollmentRequestTarget(db, userId, { courseId });
      const where = { userId, courseId };
      const existing = await db.enrollment.findUnique({
        where: { userId_courseId: where },
        select: { id: true, status: true, cancellationReason: true },
      });
      if (existing?.status === 'ACTIVE')
        throw new ConflictException('User is already enrolled in this course');
      if (
        existing?.status === 'CANCELLED' &&
        existing.cancellationReason === 'ADMIN_MANUAL'
      ) {
        throw new ConflictException(ADMIN_MANUAL_REACTIVATION_MESSAGE);
      }
      assertCourseRegistrationAllowed(mode);

      if (mode === CourseEnrollmentMode.APPROVAL_REQUIRED) {
        await ensurePendingEnrollmentRequest(db, userId, { courseId });
        return {
          pendingApproval: true,
          requestStatus: EnrollmentRequestStatus.PENDING,
          courseId,
        };
      }
      const granted = existing
        ? await db.enrollment.updateMany({
            where: { id: existing.id, ...NON_ADMIN_MANUAL_CANCELLED },
            data: {
              status: 'ACTIVE',
              cancellationReason: null,
              cancelledAt: null,
              cancelledById: null,
            },
          })
        : await db.enrollment.createMany({ data: where, skipDuplicates: true });
      if (!granted.count)
        throw new ConflictException('User is already enrolled in this course');
      await recordEnrollmentSourcesBatch(db, {
        userIds: [userId],
        courseIds: [courseId],
        sourceType: EnrollmentSourceType.SELF_ENROLLMENT,
        sourceKey: 'SELF_ENROLLMENT',
        grantedById: userId,
      });
      return db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: where },
        select: {
          ...enrollmentFields,
          course: { select: { id: true, title: true } },
        },
      });
    });
  }

  async getEnrollmentStatus(userId: string, courseId: string) {
    const [enrollment, latestRequest] = await Promise.all([
      this.prisma.enrollment.findFirst({
        where: activeEnrollment(userId, courseId),
        select: enrollmentFields,
      }),
      this.prisma.enrollmentRequest.findFirst({
        where: {
          userId,
          courseId,
          course: { organizationId: 'default-academic' },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { status: true },
      }),
    ]);

    return {
      isEnrolled: !!enrollment,
      enrollment: enrollment
        ? {
            ...enrollment,
            dueAt:
              (await mandatoryDeadlines(this.prisma, userId, [courseId])).get(
                courseId,
              ) ?? null,
          }
        : null,
      requestStatus: enrollment ? null : (latestRequest?.status ?? null),
    };
  }

  async getUserEnrollments(userId: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        course: {
          organizationId: 'default-academic',
          status: 'PUBLISHED',
        },
      },
      select: {
        ...enrollmentFields,
        course: {
          select: {
            id: true,
            title: true,
            description: true,
            imageUrl: true,
            deliveryMode: true,
            requireAttendanceForCompletion: true,
            author: {
              select: {
                id: true,
                username: true,
                firstName: true,
                lastName: true,
              },
            },
            lessons: {
              select: {
                id: true,
                title: true,
                order: true,
                _count: {
                  select: {
                    videoProgress: { where: { userId, completed: true } },
                  },
                },
              },
              orderBy: {
                order: 'asc',
              },
            },
          },
        },
      },
    });
    const courseIds = enrollments.map((e) => e.courseId);
    const [
      requiredHomework,
      requiredAssessmentLinks,
      deadlines,
      attendedCourseIds,
    ] =
      courseIds.length > 0
        ? await Promise.all([
            this.prisma.homeworkAssignment.findMany({
              where: {
                courseId: { in: courseIds },
                status: 'PUBLISHED',
                requiredForCompletion: true,
              },
              select: {
                courseId: true,
                submissions: {
                  where: { userId, currentStatus: 'APPROVED' },
                  select: { id: true },
                },
              },
            }),
            this.prisma.courseAssessmentLink.findMany({
              where: {
                courseId: { in: courseIds },
                requiredForCompletion: true,
                assessment: { status: 'PUBLISHED' },
              },
              select: { courseId: true, assessmentId: true },
            }),
            mandatoryDeadlines(this.prisma, userId, courseIds),
            fetchQualifyingAttendanceCourseIds(this.prisma, userId, courseIds),
          ])
        : [[], [], new Map<string, Date | null>(), new Set<string>()];

    const requiredAssessmentIds = [
      ...new Set(requiredAssessmentLinks.map((l) => l.assessmentId)),
    ];
    const passedAssessments =
      requiredAssessmentIds.length > 0
        ? await this.prisma.assessmentAttempt.findMany({
            where: {
              userId,
              assessmentId: { in: requiredAssessmentIds },
              passed: true,
            },
            select: { assessmentId: true },
          })
        : [];
    const passedAssessmentSet = new Set(
      passedAssessments.map((a) => a.assessmentId),
    );

    const hwByCourse = new Map<string, { total: number; approved: number }>();
    for (const row of requiredHomework) {
      const entry = hwByCourse.get(row.courseId) ?? { total: 0, approved: 0 };
      entry.total += 1;
      if (row.submissions.length > 0) entry.approved += 1;
      hwByCourse.set(row.courseId, entry);
    }

    const quizByCourse = new Map<string, Set<string>>();
    for (const link of requiredAssessmentLinks) {
      const set = quizByCourse.get(link.courseId) ?? new Set<string>();
      set.add(link.assessmentId);
      quizByCourse.set(link.courseId, set);
    }

    return enrollments.map(({ course, ...enrollment }) => {
      const completedLessonIds = new Set(
        course.lessons
          .filter((lesson) => lesson._count.videoProgress > 0)
          .map((lesson) => lesson.id),
      );
      const hw = hwByCourse.get(enrollment.courseId);
      const quizIds = quizByCourse.get(enrollment.courseId);
      let quizPassed = 0;
      if (quizIds) {
        for (const id of quizIds) {
          if (passedAssessmentSet.has(id)) quizPassed += 1;
        }
      }
      const stats = computeCourseProgress({
        lessonIds: course.lessons.map((l) => l.id),
        completedLessonIds,
        enrollmentProgress: enrollment.progress,
        requiredHomeworkTotal: hw?.total ?? 0,
        requiredHomeworkApproved: hw?.approved ?? 0,
        requiredAssessmentsTotal: quizIds?.size ?? 0,
        requiredAssessmentsPassed: quizPassed,
        requireAttendance:
          course.deliveryMode === 'OFFLINE' &&
          course.requireAttendanceForCompletion,
        attendanceCompleted: attendedCourseIds.has(enrollment.courseId),
      });
      return {
        ...enrollment,
        dueAt: deadlines.get(enrollment.courseId) ?? null,
        progress: stats.progress,
        completed: stats.completed,
        learningStatus: stats.status,
        completedLessonCount: stats.completedLessonCount,
        course: {
          ...course,
          lessons: course.lessons.map(({ id, title, order }) => ({
            id,
            title,
            order,
          })),
        },
      };
    });
  }

  updateProgress(userId: string, courseId: string) {
    return updateActiveProgress(this.prisma, userId, courseId);
  }

  async certificate(userId: string, courseId: string) {
    const certificate = await this.prisma.certificate.findFirst({
      where: {
        organizationId: 'default-academic',
        userId,
        courseId,
        source: 'COURSE',
        approvalStatus: 'APPROVED',
      },
      include: {
        snapshot: true,
      },
    });
    if (!certificate)
      throw new NotFoundException(
        'Complete the course to receive a certificate',
      );
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId: 'default-academic' },
      select: { author: { select: { username: true } } },
    });
    const { snapshot, ...certFields } = certificate;
    return {
      ...certFields,
      instructorName: course?.author?.username ?? '',
      snapshotVersion: snapshot?.snapshotVersion ?? null,
      renderContractVersion: snapshot?.renderContractVersion ?? null,
      snapshot: snapshot?.snapshotJson ?? null,
      isDynamicLegacyRender: !snapshot,
    };
  }

  async unenroll(userId: string, courseId: string) {
    const where = activeEnrollment(userId, courseId);
    return this.rbac.mutate(async (db) => {
      await requireAcademicLearner(db, userId);
      await lockEnrollmentRequestTarget(db, userId, { courseId });
      const [entry] = await db.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Enrollment"
        WHERE "userId" = ${userId} AND "courseId" = ${courseId} AND "status" = 'ACTIVE'
        FOR UPDATE
      `;
      if (!entry) throw new NotFoundException('Enrollment not found');
      const completion = await this.completion.evaluateCourseCompletion(
        db,
        userId,
        courseId,
      );
      if (completion.reason === 'COURSE_NOT_FOUND')
        throw new NotFoundException('Course not found');
      if (
        completion.eligible ||
        (await db.certificate.findFirst({
          where: {
            organizationId: 'default-academic',
            userId,
            courseId,
            approvalStatus: 'APPROVED',
          },
          select: { id: true },
        }))
      )
        throw new ConflictException('Completed courses cannot be cancelled');
      if (await isMandatoryCourse(db, userId, courseId))
        throw new ConflictException('Mandatory courses cannot be cancelled');
      const cancelled = await db.enrollment.update({
        where: { ...where, id: entry.id },
        data: {
          status: 'CANCELLED',
          cancellationReason: 'LEARNER_SELF',
          cancelledAt: new Date(),
          cancelledById: userId,
        },
        select: enrollmentFields,
      });
      const openRegistrations = await db.offlineAttendance.findMany({
        where: {
          userId,
          status: 'REGISTERED',
          checkedInAt: null,
          checkedOutAt: null,
          session: {
            courseId,
            status: { in: ['SCHEDULED', 'CHECK_IN_OPEN'] },
          },
        },
        select: { id: true, sessionId: true },
      });
      const sessionIds = [
        ...new Set(openRegistrations.map((r) => r.sessionId)),
      ].sort();
      for (const sessionId of sessionIds) {
        await db.$queryRaw`
          SELECT "id" FROM "OfflineSession"
          WHERE "id" = ${sessionId}
          FOR UPDATE
        `;
      }
      if (openRegistrations.length > 0) {
        await db.offlineAttendance.updateMany({
          where: {
            id: { in: openRegistrations.map((r) => r.id) },
            status: 'REGISTERED',
            checkedInAt: null,
            checkedOutAt: null,
          },
          data: { status: 'CANCELLED', updatedById: userId },
        });
      }
      return cancelled;
    });
  }
}
