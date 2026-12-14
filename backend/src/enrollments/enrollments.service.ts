import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  CourseEnrollmentMode,
  EnrollmentRequestStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ensurePendingEnrollmentRequest, lockEnrollmentRequestTarget } from './pending-enrollment-request';
import { assertCourseRegistrationAllowed, loadPublishedCourseRegistrationMode } from './course-registration-policy';

@Injectable()
export class EnrollmentsService {
  constructor(private prisma: PrismaService) {}

  async enroll(userId: string, courseId: string) {
    return this.prisma.$transaction(async (db) => {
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
        return { pendingApproval: true, requestStatus: EnrollmentRequestStatus.PENDING, courseId };
      }
      const inserted = await db.enrollment.createMany({ data: where, skipDuplicates: true });
      if (!inserted.count)
        throw new ConflictException('User is already enrolled in this course');
      return db.enrollment.findUniqueOrThrow({ where: { userId_courseId: where }, include: { course: true } });
    });
  }

  async getEnrollmentStatus(userId: number, courseId: string) {
    const [enrollment, latestRequest] = await Promise.all([
      this.prisma.enrollment.findFirst({
        where: {
          userId: userId.toString(),
          courseId: courseId,
          status: 'ACTIVE',
        },
      }),
      this.prisma.enrollmentRequest.findFirst({
        where: {
          userId: userId.toString(),
          courseId: courseId,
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
      where: { userId, course: { organizationId: 'default-academic', isPublic: true } },
      include: {
        course: {
          include: {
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
                  select: { videoProgress: { where: { userId, completed: true } } },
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
      completedLessonCount: course.lessons.reduce((count, lesson) => count + lesson._count.videoProgress, 0),
      course: {
        ...course,
        lessons: course.lessons.map(({ id, title, order }) => ({ id, title, order })),
      },
    }));
  }

  async updateProgress(userId: number, courseId: string, progress: number) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        userId: userId.toString(),
        courseId: courseId,
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found');
    }

    return this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: { progress },
    });
  }

  async certificate(userId: string, courseId: string) {
    const organization = await this.prisma.organization.findUnique({ where: { id: 'default-academic' } });
    if (!organization || !JSON.parse(organization.modules).includes('certifications')) throw new NotFoundException('Certification module unavailable');
    const certificate = await this.prisma.certificate.findFirst({ where: { organizationId: 'default-academic', userId, courseId } });
    if (!certificate) throw new NotFoundException('Complete the course to receive a certificate');
    return certificate;
  }

  async unenroll(userId: number, courseId: string) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        userId: userId.toString(),
        courseId: courseId,
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found');
    }

    return this.prisma.enrollment.delete({
      where: { id: enrollment.id },
    });
  }
}
