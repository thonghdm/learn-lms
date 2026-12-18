import { Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import {
  CertificateSnapshotService,
  type PreparedCertificateAssets,
} from './certificate-snapshot.service';
import { fetchQualifyingAttendanceCourseIds } from './attendance-completion.helper';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

type DbLike = Prisma.TransactionClient | PrismaService;

export type CourseCompletionFailureReason =
  | 'COURSE_NOT_FOUND'
  | 'NOT_ENROLLED'
  | 'INACTIVE_USER'
  | 'LESSONS_INCOMPLETE'
  | 'HOMEWORK_INCOMPLETE'
  | 'ASSESSMENTS_INCOMPLETE'
  | 'ATTENDANCE_INCOMPLETE';

export interface CourseCompletionEvaluation {
  eligible: boolean;
  reason: CourseCompletionFailureReason | null;
  completedLessons: number;
  totalLessons: number;
}

@Injectable()
export class CourseCompletionService {
  constructor(
    @Optional()
    private readonly snapshots?: CertificateSnapshotService,
  ) {}

  async prepareCertificateAssets(
    courseId: string,
  ): Promise<PreparedCertificateAssets | undefined> {
    return this.snapshots?.prepareForCourseId(courseId);
  }

  private async hasQualifyingAttendance(
    db: DbLike,
    userId: string,
    courseId: string,
  ): Promise<boolean> {
    const ids = await fetchQualifyingAttendanceCourseIds(db, userId, [courseId]);
    return ids.has(courseId);
  }

  async evaluateCourseCompletion(
    db: DbLike,
    userId: string,
    courseId: string,
  ): Promise<CourseCompletionEvaluation> {
    const course = await db.course.findFirst({
      where: {
        id: courseId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        status: 'PUBLISHED',
      },
      select: {
        id: true,
        homeworkEnabled: true,
        deliveryMode: true,
        requireAttendanceForCompletion: true,
      },
    });
    if (!course) {
      return {
        eligible: false,
        reason: 'COURSE_NOT_FOUND',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    const [enrollment, user] = await Promise.all([
      db.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
        select: { status: true },
      }),
      db.user.findUnique({
        where: { id: userId },
        select: {
          active: true,
          memberships: {
            where: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              active: true,
            },
            select: { id: true },
            take: 1,
          },
        },
      }),
    ]);

    if (!enrollment || enrollment.status !== 'ACTIVE') {
      return {
        eligible: false,
        reason: 'NOT_ENROLLED',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    if (!user?.active || !user.memberships.length) {
      return {
        eligible: false,
        reason: 'INACTIVE_USER',
        completedLessons: 0,
        totalLessons: 0,
      };
    }

    const [totalLessons, completedLessons] = await Promise.all([
      db.lesson.count({ where: { courseId } }),
      db.videoProgress.count({
        where: {
          userId,
          courseId,
          completed: true,
          lesson: { courseId },
        },
      }),
    ]);

    const attendanceRequired =
      course.deliveryMode === 'OFFLINE' &&
      course.requireAttendanceForCompletion;
    const lessonsIncomplete = attendanceRequired
      ? totalLessons > 0 && completedLessons < totalLessons
      : totalLessons === 0 || completedLessons < totalLessons;

    if (lessonsIncomplete) {
      return {
        eligible: false,
        reason: 'LESSONS_INCOMPLETE',
        completedLessons,
        totalLessons,
      };
    }

    if (course.homeworkEnabled) {
      const requiredAssignments = await db.homeworkAssignment.findMany({
        where: {
          courseId,
          status: 'PUBLISHED',
          requiredForCompletion: true,
        },
        select: { id: true },
      });
      if (requiredAssignments.length) {
        const approvedSubmissions = await db.homeworkSubmission.findMany({
          where: {
            userId,
            assignmentId: { in: requiredAssignments.map(({ id }) => id) },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        });
        if (
          new Set(approvedSubmissions.map(({ assignmentId }) => assignmentId))
            .size < requiredAssignments.length
        ) {
          return {
            eligible: false,
            reason: 'HOMEWORK_INCOMPLETE',
            completedLessons,
            totalLessons,
          };
        }
      }
    }

    const requiredAssessmentLinks = await db.courseAssessmentLink.findMany({
      where: {
        courseId,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (requiredAssessmentLinks.length) {
      const requiredAssessmentIds = [
        ...new Set(
          requiredAssessmentLinks.map(({ assessmentId }) => assessmentId),
        ),
      ];
      const passedAttempts = await db.assessmentAttempt.findMany({
        where: {
          userId,
          assessmentId: { in: requiredAssessmentIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      if (
        new Set(passedAttempts.map(({ assessmentId }) => assessmentId)).size <
        requiredAssessmentIds.length
      ) {
        return {
          eligible: false,
          reason: 'ASSESSMENTS_INCOMPLETE',
          completedLessons,
          totalLessons,
        };
      }
    }

    if (
      attendanceRequired &&
      !(await this.hasQualifyingAttendance(db, userId, courseId))
    ) {
      return {
        eligible: false,
        reason: 'ATTENDANCE_INCOMPLETE',
        completedLessons,
        totalLessons,
      };
    }

    return {
      eligible: true,
      reason: null,
      completedLessons,
      totalLessons,
    };
  }

  async reconcileEnrollmentByUserCourse(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: string,
    preparedAssets?: PreparedCertificateAssets,
  ): Promise<void> {
    const enrollment = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true, status: true },
    });
    if (!enrollment || enrollment.status !== 'ACTIVE') return;
    await this.reconcileEnrollment(tx, enrollment.id, preparedAssets);
  }

  async reconcileEnrollment(
    tx: Prisma.TransactionClient,
    enrollmentId: string,
    preparedAssets?: PreparedCertificateAssets,
  ): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "Enrollment" WHERE "id" = ${enrollmentId} FOR UPDATE`;
    const enrollment = await tx.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            organizationId: true,
            homeworkEnabled: true,
            deliveryMode: true,
            requireAttendanceForCompletion: true,
            status: true,
            certificationEnabled: true,
            organization: { select: { modules: true } },
          },
        },
        user: {
          select: {
            id: true,
            active: true,
            memberships: {
              where: {
                organizationId: ACADEMIC_ORGANIZATION_ID,
                active: true,
              },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    });
    if (
      !enrollment ||
      enrollment.status !== 'ACTIVE' ||
      !enrollment.user.active ||
      !enrollment.user.memberships.length ||
      enrollment.course.organizationId !== ACADEMIC_ORGANIZATION_ID
    )
      return;


    const modules: unknown = JSON.parse(enrollment.course.organization.modules);
    if (
      enrollment.course.status !== 'PUBLISHED' ||
      !enrollment.course.certificationEnabled ||
      !Array.isArray(modules) ||
      !modules.includes('certifications')
    )
      return;

    const [existingCertificate, totalLessons, completedLessons] =
      await Promise.all([
        tx.certificate.findFirst({
          where: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
          },
          select: { id: true },
        }),
        tx.lesson.count({ where: { courseId: enrollment.course.id } }),
        tx.videoProgress.count({
          where: {
            userId: enrollment.user.id,
            courseId: enrollment.course.id,
            lesson: { courseId: enrollment.course.id },
            completed: true,
          },
        }),
      ]);
    const attendanceRequired =
      enrollment.course.deliveryMode === 'OFFLINE' &&
      enrollment.course.requireAttendanceForCompletion;
    const lessonsIncomplete = attendanceRequired
      ? totalLessons > 0 && completedLessons < totalLessons
      : totalLessons === 0 || completedLessons < totalLessons;
    if (existingCertificate || lessonsIncomplete) return;

    if (enrollment.course.homeworkEnabled) {
      const requiredAssignments = await tx.homeworkAssignment.findMany({
        where: {
          courseId: enrollment.course.id,
          status: 'PUBLISHED',
          requiredForCompletion: true,
        },
        select: { id: true },
      });
      if (requiredAssignments.length) {
        const approvedSubmissions = await tx.homeworkSubmission.findMany({
          where: {
            userId: enrollment.user.id,
            assignmentId: { in: requiredAssignments.map(({ id }) => id) },
            currentStatus: 'APPROVED',
          },
          select: { assignmentId: true },
        });
        if (
          new Set(approvedSubmissions.map(({ assignmentId }) => assignmentId))
            .size < requiredAssignments.length
        )
          return;
      }
    }

    const requiredAssessmentLinks = await tx.courseAssessmentLink.findMany({
      where: {
        courseId: enrollment.course.id,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (requiredAssessmentLinks.length) {
      const requiredAssessmentIds = [
        ...new Set(
          requiredAssessmentLinks.map(({ assessmentId }) => assessmentId),
        ),
      ];
      const passedAttempts = await tx.assessmentAttempt.findMany({
        where: {
          userId: enrollment.user.id,
          assessmentId: { in: requiredAssessmentIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      if (
        new Set(passedAttempts.map(({ assessmentId }) => assessmentId)).size <
        requiredAssessmentIds.length
      ) {
        return;
      }
    }

    if (
      attendanceRequired &&
      !(await this.hasQualifyingAttendance(
        tx,
        enrollment.user.id,
        enrollment.course.id,
      ))
    ) {
      return;
    }

    const settings = await tx.siteSettings.findUnique({
      where: { id: 'default' },
      select: { autoIssueCertificates: true },
    });
    const autoIssue = settings?.autoIssueCertificates ?? true;
    const certificateId = `academic-${enrollment.id}`;
    const created = await tx.certificate.createMany({
      data: [
        {
          id: certificateId,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId: enrollment.user.id,
          courseId: enrollment.course.id,
          courseTitle: enrollment.course.title,
          approvalStatus: autoIssue ? 'APPROVED' : 'PENDING',
          issuedAt: autoIssue ? new Date() : null,
        },
      ],
      skipDuplicates: true,
    });
    if (autoIssue && created.count > 0 && this.snapshots) {
      await this.snapshots.createSnapshotInTx(tx, certificateId, preparedAssets);
    }
  }
}
