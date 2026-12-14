import { CourseCompletionService } from '../progress/course-completion.service';
import { RbacService } from '../rbac/rbac.service';
import { isMandatoryCourse } from './mandatory-course';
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
import { CourseEnrollmentMode, EnrollmentRequestStatus } from '@prisma/client';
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
        select: { id: true, status: true },
      });
      if (existing?.status === 'ACTIVE')
        throw new ConflictException('User is already enrolled in this course');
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
            where: { id: existing.id, status: 'CANCELLED' },
            data: { status: 'ACTIVE' },
          })
        : await db.enrollment.createMany({ data: where, skipDuplicates: true });
      if (!granted.count)
        throw new ConflictException('User is already enrolled in this course');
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
      enrollment: enrollment || null,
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
    return enrollments.map(({ course, ...enrollment }) => ({
      ...enrollment,
      completedLessonCount: course.lessons.reduce(
        (count, lesson) => count + lesson._count.videoProgress,
        0,
      ),
      course: {
        ...course,
        lessons: course.lessons.map(({ id, title, order }) => ({
          id,
          title,
          order,
        })),
      },
    }));
  }

  updateProgress(userId: string, courseId: string, progress: number) {
    return updateActiveProgress(this.prisma, userId, courseId, progress);
  }

  async certificate(userId: string, courseId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: 'default-academic' },
    });
    if (
      !organization ||
      !JSON.parse(organization.modules).includes('certifications')
    )
      throw new NotFoundException('Certification module unavailable');
    const certificate = await this.prisma.certificate.findFirst({
      where: { organizationId: 'default-academic', userId, courseId },
    });
    if (!certificate)
      throw new NotFoundException(
        'Complete the course to receive a certificate',
      );
    return certificate;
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
          where: { organizationId: 'default-academic', userId, courseId, approvalStatus: 'APPROVED' },
          select: { id: true },
        }))
      )
        throw new ConflictException('Completed courses cannot be cancelled');
      if (await isMandatoryCourse(db, userId, courseId))
        throw new ConflictException('Mandatory courses cannot be cancelled');
      return db.enrollment.update({
        where: { ...where, id: entry.id },
        data: { status: 'CANCELLED' },
        select: enrollmentFields,
      });
    });
  }
}
