import {
  activeEnrollment,
  updateActiveProgress,
  lockLearningEnrollment,
  refreshLessonProgress,
} from '../enrollments/active-enrollment';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateVideoProgressDto } from './dto/update-video-progress.dto';
import { CourseCompletionService } from './course-completion.service';
import { assertCoursePrerequisitesMet } from './course-gate.util';

/** Tolerance for client timer drift when accumulating study time. */
const STUDY_TIME_SLACK_SECONDS = 5;
const INITIAL_STUDY_SECONDS = 20;

@Injectable()
export default class ProgressService {
  constructor(
    private prisma: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  async getUserProgress(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: activeEnrollment(userId, courseId),
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found');
    }

    return {
      progress: enrollment.progress,
      lastAccessed: enrollment.updatedAt,
    };
  }

  updateProgress(userId: string, courseId: string) {
    return updateActiveProgress(this.prisma, userId, courseId);
  }

  async getCoursesProgress(userId: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        course: {
          organizationId: 'default-academic',
          status: 'PUBLISHED',
        },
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

  async updateVideoProgress(userId: string, dto: UpdateVideoProgressDto) {
    return this.prisma.$transaction(async (tx) => {
      const enrollment = await lockLearningEnrollment(tx, userId, dto.courseId);

      const lesson = await tx.lesson.findUnique({
        select: {
          courseId: true,
          order: true,
          videoUrl: true,
          primaryMediaId: true,
          minReadMinutes: true,
          videoCompletionPercent: true,
          videoDurationSeconds: true,
        },
        where: { id: dto.lessonId },
      });

      if (!lesson || lesson.courseId !== dto.courseId) {
        throw new NotFoundException('Lesson not found');
      }

      // Enforce prerequisite required assessments & homework (PRE_COURSE and earlier chapters)
      await assertCoursePrerequisitesMet(
        tx,
        userId,
        dto.courseId,
        lesson.order,
      );

      const existing = await tx.videoProgress.findUnique({
        where: {
          userId_lessonId: {
            userId,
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
      const age = existing
        ? Math.max(0, Math.floor((now - existing.createdAt.getTime()) / 1000))
        : 0;
      const ceiling = Math.min(
        Math.max(
          INITIAL_STUDY_SECONDS,
          previousSeconds + elapsedSeconds + STUDY_TIME_SLACK_SECONDS,
        ),
        INITIAL_STUDY_SECONDS + age,
      );
      const nextWatchTime =
        dto.watchTime === undefined
          ? previousSeconds
          : Math.max(
              previousSeconds,
              Math.min(Math.floor(dto.watchTime), ceiling),
            );

      const completing = dto.completed === true && !existing?.completed;
      if (existing && !completing && nextWatchTime === previousSeconds)
        return existing;
      if (completing) {
        await this.assertLessonConditions(tx, lesson, dto, nextWatchTime);
        await this.assertRequiredChapterAssessments(
          tx,
          userId,
          dto.courseId,
          dto.lessonId,
        );
        await this.assertRequiredChapterHomework(
          tx,
          userId,
          dto.courseId,
          dto.lessonId,
        );
      }

      const videoProgress = await tx.videoProgress.upsert({
        where: {
          userId_lessonId: {
            userId,
            lessonId: dto.lessonId,
          },
        },
        update: {
          ...(dto.watchTime !== undefined && { watchTime: nextWatchTime }),
          ...(completing && { completed: true }),
        },
        create: {
          userId,
          lessonId: dto.lessonId,
          courseId: dto.courseId,
          watchTime: nextWatchTime,
          completed: dto.completed || false,
        },
      });

      if (completing) {
        const updated = await refreshLessonProgress(
          tx,
          userId,
          dto.courseId,
          enrollment.id,
        );
        if (updated.progress === 100)
          await this.completion.reconcileEnrollment(tx, enrollment.id);
      }
      return videoProgress;
    });
  }

  /**
   * Completion rule: video lessons need `videoCompletionPercent` of the video
   * actually watched (preferring DB `videoDurationSeconds`, falling back to
   * client duration with `minReadMinutes` floor when DB is null); reading
   * lessons need `minReadMinutes` of study time.
   */
  private async assertLessonConditions(
    tx: Prisma.TransactionClient,
    lesson: {
      videoUrl: string | null;
      primaryMediaId: string | null;
      minReadMinutes: number;
      videoCompletionPercent: number;
      videoDurationSeconds: number | null;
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

    const minReadSeconds = Math.max(0, lesson.minReadMinutes) * 60;
    const dbDuration =
      lesson.videoDurationSeconds !== null && lesson.videoDurationSeconds > 0
        ? lesson.videoDurationSeconds
        : null;

    let requiredSeconds: number;
    if (!hasVideo) {
      requiredSeconds = minReadSeconds;
    } else if (dbDuration !== null) {
      requiredSeconds = Math.ceil(
        (dbDuration * lesson.videoCompletionPercent) / 100,
      );
    } else {
      const clientDuration = dto.videoDurationSeconds ?? 0;
      const videoRequiredSeconds =
        clientDuration > 0
          ? Math.ceil((clientDuration * lesson.videoCompletionPercent) / 100)
          : 0;
      requiredSeconds = Math.max(videoRequiredSeconds, minReadSeconds);
    }

    if (
      (hasVideo && requiredSeconds <= 0) ||
      watchedSeconds < requiredSeconds
    ) {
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

  async getVideoProgress(userId: string, lessonId: string) {
    return this.prisma.videoProgress.findUnique({
      where: {
        course: {
          organizationId: 'default-academic',
          enrollments: { some: { userId, status: 'ACTIVE' } },
        },
        userId_lessonId: {
          userId,
          lessonId,
        },
      },
    });
  }

  async getCourseVideosProgress(userId: string, courseId: string) {
    const enrollment = await this.prisma.enrollment.findFirst({
      where: activeEnrollment(userId, courseId),
      select: {
        progress: true,
        course: { select: { organization: { select: { modules: true } } } },
      },
    });

    if (!enrollment) {
      throw new NotFoundException('User is not enrolled in this course');
    }

    const [lessons, videoProgress, linkedAssessments] = await Promise.all([
      this.prisma.lesson.findMany({
        where: { courseId },
        orderBy: { order: 'asc' },
        select: {
          id: true,
          title: true,
          order: true,
          courseId: true,
          minReadMinutes: true,
          videoCompletionPercent: true,
          videoDurationSeconds: true,
        },
      }),
      this.prisma.videoProgress.findMany({
        where: {
          userId,
          courseId,
        },
      }),
      this.prisma.courseAssessmentLink.findMany({
        where: { courseId, assessment: { status: 'PUBLISHED' } },
        select: { assessmentId: true },
      }),
    ]);

    const linkedAssessmentIds = [
      ...new Set(linkedAssessments.map((l) => l.assessmentId)),
    ];
    const passedAttempts = linkedAssessmentIds.length
      ? await this.prisma.assessmentAttempt.findMany({
          where: {
            userId,
            assessmentId: { in: linkedAssessmentIds },
            passed: true,
          },
          select: { assessmentId: true },
        })
      : [];
    const passedAssessmentIds = [
      ...new Set(passedAttempts.map((a) => a.assessmentId)),
    ];

    const byLesson = new Map(videoProgress.map((row) => [row.lessonId, row]));
    const lessonsWithProgress = lessons.map((lesson) => {
      const progress = byLesson.get(lesson.id) || {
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
      hasCertificate:
        JSON.parse(enrollment.course.organization.modules).includes(
          'certifications',
        ) &&
        Boolean(
          await this.prisma.certificate.findFirst({
            where: {
              userId,
              courseId,
              organizationId: 'default-academic',
              approvalStatus: 'APPROVED',
            },
            select: { id: true },
          }),
        ),
      overallProgress: enrollment.progress,
      lessons: lessonsWithProgress,
      passedAssessmentIds,
    };
  }
}
