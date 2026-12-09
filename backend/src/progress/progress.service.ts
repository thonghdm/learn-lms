import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateVideoProgressDto } from './dto/update-video-progress.dto';
import { CourseCompletionService } from './course-completion.service';

/** Tolerance for client timer drift when accumulating study time. */
const STUDY_TIME_SLACK_SECONDS = 5;

@Injectable()
export default class ProgressService {
  constructor(
    private prisma: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  async getUserProgress(userId: number, courseId: string) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        userId: userId.toString(),
        courseId: courseId.toString(),
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found');
    }

    return {
      progress: enrollment.progress,
      lastAccessed: enrollment.updatedAt,
    };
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

  async getCoursesProgress(userId: number) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        userId: userId.toString(),
        course: { organizationId: 'default-academic', isPublic: true },
      },
      include: {
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    return enrollments.map((enrollment) => ({
      courseId: enrollment.courseId,
      courseTitle: enrollment.course.title,
      progress: enrollment.progress,
      lastAccessed: enrollment.updatedAt,
    }));
  }

  async updateVideoProgress(userId: number, dto: UpdateVideoProgressDto) {
    return this.prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({
        where: { id: dto.lessonId },
      });

      if (!lesson || lesson.courseId !== dto.courseId) {
        throw new NotFoundException('Lesson not found');
      }

      const enrollment = await tx.enrollment.findFirst({
        where: {
          userId: userId.toString(),
          courseId: dto.courseId,
        },
      });

      if (!enrollment) {
        throw new NotFoundException('User is not enrolled in this course');
      }

      // Enforce prerequisite required assessments (PRE_COURSE and earlier chapters)
      await this.assertPrerequisiteAssessments(
        tx,
        userId.toString(),
        dto.courseId,
        lesson.order,
      );

      const existing = await tx.videoProgress.findUnique({
        where: {
          userId_lessonId: {
            userId: userId.toString(),
            lessonId: dto.lessonId,
          },
        },
      });

      // Study time can only grow, and never faster than real elapsed time.
      const now = Date.now();
      const previousSeconds = existing?.watchTime ?? 0;
      const elapsedSeconds = existing
        ? Math.max(0, Math.floor((now - existing.updatedAt.getTime()) / 1000))
        : 0;
      const ceiling = existing
        ? previousSeconds + elapsedSeconds + STUDY_TIME_SLACK_SECONDS
        : STUDY_TIME_SLACK_SECONDS * 4;
      const nextWatchTime =
        dto.watchTime === undefined
          ? previousSeconds
          : Math.max(
              previousSeconds,
              Math.min(Math.floor(dto.watchTime), ceiling),
            );

      if (dto.completed === true && !existing?.completed) {
        await this.assertLessonConditions(tx, lesson, dto, nextWatchTime);
        await this.assertRequiredChapterAssessments(
          tx,
          userId.toString(),
          dto.courseId,
          dto.lessonId,
        );
        await this.assertRequiredChapterHomework(
          tx,
          userId.toString(),
          dto.courseId,
          dto.lessonId,
        );
      }

      const videoProgress = await tx.videoProgress.upsert({
        where: {
          userId_lessonId: {
            userId: userId.toString(),
            lessonId: dto.lessonId,
          },
        },
        update: {
          ...(dto.watchTime !== undefined && { watchTime: nextWatchTime }),
          ...(dto.completed !== undefined && { completed: dto.completed }),
        },
        create: {
          userId: userId.toString(),
          lessonId: dto.lessonId,
          courseId: dto.courseId,
          watchTime: nextWatchTime,
          completed: dto.completed || false,
        },
      });

      const totalLessons = await tx.lesson.count({
        where: { courseId: dto.courseId },
      });
      const completedLessons = await tx.videoProgress.count({
        where: {
          userId: userId.toString(),
          courseId: dto.courseId,
          completed: true,
        },
      });
      const progress =
        totalLessons > 0 ? (completedLessons / totalLessons) * 100 : 0;

      await tx.enrollment.update({
        where: { id: enrollment.id },
        data: { progress },
      });
      await this.completion.reconcileEnrollment(tx, enrollment.id);
      return videoProgress;
    });
  }

  /**
   * Completion rule: video lessons need `videoCompletionPercent` of the video
   * actually watched; reading lessons need `minReadMinutes` of study time.
   */
  private async assertLessonConditions(
    tx: Prisma.TransactionClient,
    lesson: {
      videoUrl: string | null;
      primaryMediaId: string | null;
      minReadMinutes: number;
      videoCompletionPercent: number;
    },
    dto: UpdateVideoProgressDto,
    watchedSeconds: number,
  ) {
    let hasVideo = Boolean(lesson.videoUrl?.trim());
    if (!hasVideo && lesson.primaryMediaId) {
      const asset = await tx.mediaAsset.findUnique({
        where: { id: lesson.primaryMediaId },
        select: { mimeType: true },
      });
      hasVideo = Boolean(asset?.mimeType.startsWith('video/'));
    }

    const duration = dto.videoDurationSeconds ?? 0;
    const requiredSeconds =
      hasVideo && duration > 0
        ? Math.ceil((duration * lesson.videoCompletionPercent) / 100)
        : Math.max(0, lesson.minReadMinutes) * 60;

    if (watchedSeconds < requiredSeconds) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Lesson completion conditions are not met',
        code: 'LESSON_CONDITIONS_NOT_MET',
        requiredSeconds,
        watchedSeconds,
      });
    }
  }

  private async assertPrerequisiteAssessments(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: string,
    lessonOrder: number,
  ) {
    const requiredLinks = await tx.courseAssessmentLink.findMany({
      where: {
        courseId,
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
        OR: [
          { placement: 'PRE_COURSE' },
          {
            placement: 'CHAPTER',
            chapter: { order: { lt: lessonOrder } },
          },
        ],
      },
      select: { assessmentId: true },
    });
    if (requiredLinks.length) {
      const requiredIds = [...new Set(requiredLinks.map((l) => l.assessmentId))];
      const passed = await tx.assessmentAttempt.findMany({
        where: {
          userId,
          assessmentId: { in: requiredIds },
          passed: true,
        },
        select: { assessmentId: true },
      });
      const passedSet = new Set(passed.map((p) => p.assessmentId));
      if (requiredIds.some((id) => !passedSet.has(id))) {
        throw new ForbiddenException({
          statusCode: 403,
          error: 'Forbidden',
          message: 'Required prerequisite assessment must be passed first',
          code: 'PREREQUISITE_ASSESSMENT_REQUIRED',
        });
      }
    }

    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: { homeworkEnabled: true },
    });
    if (!course?.homeworkEnabled) return;
    const prevRequiredHomework = await tx.homeworkAssignment.findMany({
      where: {
        courseId,
        status: 'PUBLISHED',
        requiredForCompletion: true,
        lesson: { order: { lt: lessonOrder } },
      },
      select: { id: true },
    });
    if (!prevRequiredHomework.length) return;
    const hwIds = prevRequiredHomework.map((hw) => hw.id);
    const submissions = await tx.homeworkSubmission.findMany({
      where: {
        userId,
        assignmentId: { in: hwIds },
        currentStatus: { in: ['SUBMITTED', 'APPROVED'] },
      },
      select: { assignmentId: true },
    });
    const doneSet = new Set(submissions.map((s) => s.assignmentId));
    if (hwIds.some((id) => !doneSet.has(id))) {
      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        message: 'Required prerequisite chapter homework must be submitted first',
        code: 'PREREQUISITE_HOMEWORK_REQUIRED',
      });
    }
  }

  private async assertRequiredChapterAssessments(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: string,
    lessonId: string,
  ) {
    const requiredLinks = await tx.courseAssessmentLink.findMany({
      where: {
        courseId,
        chapterId: lessonId,
        placement: 'CHAPTER',
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
      },
      select: { assessmentId: true },
    });
    if (!requiredLinks.length) return;
    const requiredIds = [...new Set(requiredLinks.map((l) => l.assessmentId))];
    const passed = await tx.assessmentAttempt.findMany({
      where: {
        userId,
        assessmentId: { in: requiredIds },
        passed: true,
      },
      select: { assessmentId: true },
    });
    const passedSet = new Set(passed.map((p) => p.assessmentId));
    if (requiredIds.some((id) => !passedSet.has(id))) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Required chapter assessment must be passed first',
        code: 'ASSESSMENT_REQUIRED_NOT_PASSED',
      });
    }
  }

  private async assertRequiredChapterHomework(
    tx: Prisma.TransactionClient,
    userId: string,
    courseId: string,
    lessonId: string,
  ) {
    const course = await tx.course.findUnique({
      where: { id: courseId },
      select: { homeworkEnabled: true },
    });
    if (!course?.homeworkEnabled) return;
    const requiredHomework = await tx.homeworkAssignment.findMany({
      where: {
        courseId,
        lessonId,
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
      select: { id: true },
    });
    if (!requiredHomework.length) return;
    const requiredIds = requiredHomework.map((hw) => hw.id);
    const submissions = await tx.homeworkSubmission.findMany({
      where: {
        userId,
        assignmentId: { in: requiredIds },
        currentStatus: { in: ['SUBMITTED', 'APPROVED'] },
      },
      select: { assignmentId: true },
    });
    const doneSet = new Set(submissions.map((s) => s.assignmentId));
    if (requiredIds.some((id) => !doneSet.has(id))) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        message: 'Required chapter homework must be submitted first',
        code: 'HOMEWORK_REQUIRED_NOT_SUBMITTED',
      });
    }
  }

  async getVideoProgress(userId: number, lessonId: string) {
    return this.prisma.videoProgress.findUnique({
      where: {
        userId_lessonId: {
          userId: userId.toString(),
          lessonId,
        },
      },
    });
  }

  async getCourseVideosProgress(userId: number, courseId: string) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: {
        userId: userId.toString(),
        courseId,
      },
    });

    if (!enrollment) {
      throw new NotFoundException('User is not enrolled in this course');
    }

    const lessons = await this.prisma.lesson.findMany({
      where: { courseId },
      orderBy: { order: 'asc' },
    });

    const videoProgress = await this.prisma.videoProgress.findMany({
      where: {
        userId: userId.toString(),
        courseId,
      },
    });

    const lessonsWithProgress = lessons.map((lesson) => {
      const progress = videoProgress.find((p) => p.lessonId === lesson.id) || {
        completed: false,
        watchTime: 0,
      };

      return {
        ...lesson,
        completed: progress.completed,
        watchTime: progress.watchTime,
      };
    });

    return {
      overallProgress: enrollment.progress,
      lessons: lessonsWithProgress,
    };
  }
}
