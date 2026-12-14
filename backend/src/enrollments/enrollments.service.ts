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
  constructor(private prisma: PrismaService) {}

  async enroll(userId: string, courseId: string) {
    return this.prisma.$transaction(async (db) => {
      await requireAcademicLearner(db, userId);
      const mode = await loadPublishedCourseRegistrationMode(db, courseId);
      await lockEnrollmentRequestTarget(db, userId, { courseId });
      const where = { userId, courseId };
      const existing = await db.enrollment.findUnique({
        where: { userId_courseId: where },
        select: { id: true },
      });
      if (existing)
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
      const inserted = await db.enrollment.createMany({
        data: where,
        skipDuplicates: true,
      });
      if (!inserted.count)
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
          isPublic: true,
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
    return this.prisma.$transaction(async (db) => {
      const enrollment = await db.enrollment.findFirst({
        where,
        select: enrollmentFields,
      });
      if (!enrollment) throw new NotFoundException('Enrollment not found');
      const deleted = await db.enrollment.deleteMany({
        where: { ...where, id: enrollment.id },
      });
      if (!deleted.count) throw new NotFoundException('Enrollment not found');
      return enrollment;
    });
  }
}
