import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { RbacAction, RbacModuleKey } from '../rbac/rbac.constants';
import { hasPermission, roleInclude } from '../rbac/rbac.service';

export async function requireAcademicCourseActor(
  db: Prisma.TransactionClient,
  actorId: string,
  module: RbacModuleKey,
  action: RbacAction,
) {
  const actor = await db.user.findUnique({
    where: { id: actorId },
    include: {
      ...roleInclude,
      memberships: {
        where: { organizationId: 'default-academic', active: true },
        select: { id: true },
      },
    },
  });
  if (!actor || !actor.active || !actor.memberships.length) {
    throw new ForbiddenException('Active academic membership required');
  }
  if (!hasPermission(actor, module, action)) {
    throw new ForbiddenException('Permission denied');
  }
  return actor;
}

export function assertSafeCourseUrl(
  url: string | null | undefined,
  kind: 'image' | 'video',
) {
  if (url === undefined || url === null) return;
  const trimmed = url.trim();
  if (!trimmed) return;
  const pattern =
    kind === 'image'
      ? /^(https?:\/\/.+|\/(?:images|media)\/.+)$/i
      : /^(https?:\/\/.+|\/media\/.+)$/i;
  if (!pattern.test(trimmed)) {
    throw new BadRequestException(
      kind === 'image'
        ? 'Cover image URL must be an http(s) URL or a path under /images/ or /media/.'
        : 'Video URL must be an http(s) URL or a path under /media/.',
    );
  }
}

export async function lockAcademicCourse(
  db: Prisma.TransactionClient,
  id: string,
) {
  // Serialize lifecycle writes and block concurrent inserts referencing this
  // course until the hard-delete dependency checks and delete finish.
  const [course] = await db.$queryRaw<
    Array<{
      id: string;
      status: CourseStatus;
      deliveryMode: string;
      publishedAt: Date | null;
    }>
  >`
    SELECT "id", "status", "deliveryMode", "publishedAt"
    FROM "Course"
    WHERE "id" = ${id} AND "organizationId" = 'default-academic'
    FOR UPDATE
  `;
  if (!course) throw new NotFoundException('Course not found');
  return course;
}

export function resolveCourseStatus(
  status?: CourseStatus,
  isPublished?: boolean,
  fallback: CourseStatus = CourseStatus.DRAFT,
): CourseStatus {
  if (status) return status;
  if (typeof isPublished === 'boolean') {
    return isPublished ? CourseStatus.PUBLISHED : CourseStatus.DRAFT;
  }
  return fallback;
}

export async function publicationUpdate(
  db: Prisma.TransactionClient,
  course: Awaited<ReturnType<typeof lockAcademicCourse>>,
  status: CourseStatus,
) {
  const isPublic = status === CourseStatus.PUBLISHED;
  if (
    isPublic &&
    course.status !== CourseStatus.PUBLISHED &&
    course.deliveryMode === 'ONLINE'
  ) {
    await assertNoEmptyChaptersForPublish(db, course.id);
  }

  return {
    status,
    isPublic,
    publishedAt:
      isPublic && !course.publishedAt ? new Date() : course.publishedAt,
  };
}

async function assertNoEmptyChaptersForPublish(
  db: Prisma.TransactionClient,
  courseId: string,
) {
  const lessons = await db.lesson.findMany({
    where: { courseId },
    select: {
      title: true,
      content: true,
      videoUrl: true,
      primaryMediaId: true,
    },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const emptyTitles = lessons
    .filter((lesson) => {
      if (lesson.primaryMediaId || lesson.videoUrl?.trim()) return false;
      const plain = (lesson.content ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .trim();
      return plain.length === 0;
    })
    .map((lesson) => lesson.title);

  if (emptyTitles.length > 0) {
    const sample = emptyTitles.slice(0, 3).join(', ');
    const suffix =
      emptyTitles.length > 3 ? ` (+${emptyTitles.length - 3})` : '';
    throw new BadRequestException(
      `Không thể xuất bản: có ${emptyTitles.length} chương chưa có tài liệu hoặc nội dung (${sample}${suffix}).`,
    );
  }
}

export async function deleteUnusedAcademicCourse(
  db: Prisma.TransactionClient,
  id: string,
) {
  await lockAcademicCourse(db, id);
  const course = await db.course.findUniqueOrThrow({
    where: { id },
    include: {
      _count: {
        select: {
          enrollments: true,
          assignments: true,
          assignmentRules: true,
          enrollmentRequests: { where: { status: 'PENDING' } },
        },
      },
    },
  });

  if (
    course._count.enrollments > 0 ||
    course._count.assignments > 0 ||
    course._count.assignmentRules > 0 ||
    course._count.enrollmentRequests > 0
  ) {
    throw new ConflictException(
      'Cannot delete a course that already has learners or training assignments. Archive it instead to preserve learning records.',
    );
  }

  const [
    attachmentCount,
    attemptFileCount,
    certificateCount,
    progressCount,
    submissionCount,
    reviewCount,
    surveyCount,
    programCount,
    attendanceCount,
    usedAssessmentLinkCount,
  ] = await Promise.all([
    db.homeworkAssignmentAttachment.count({
      where: { assignment: { courseId: id } },
    }),
    db.homeworkSubmissionAttempt.count({
      where: { submission: { assignment: { courseId: id } } },
    }),
    db.certificate.count({ where: { courseId: id } }),
    db.videoProgress.count({ where: { courseId: id } }),
    db.homeworkSubmission.count({ where: { assignment: { courseId: id } } }),
    db.courseReview.count({ where: { courseId: id } }),
    db.courseSurveyResponse.count({ where: { courseId: id } }),
    db.learningProgramCourse.count({ where: { courseId: id } }),
    db.offlineAttendance.count({ where: { session: { courseId: id } } }),
    db.courseAssessmentLink.count({
      where: {
        courseId: id,
        assessment: {
          OR: [
            { attempts: { some: {} } },
            { timers: { some: { expiresAt: { gt: new Date() } } } },
          ],
        },
      },
    }),
  ]);
  if (attachmentCount || attemptFileCount)
    throw new ConflictException(
      'Delete homework files explicitly before deleting this course. Archive it instead to preserve learning records.',
    );
  if (
    certificateCount ||
    progressCount ||
    submissionCount ||
    reviewCount ||
    surveyCount ||
    programCount ||
    attendanceCount ||
    usedAssessmentLinkCount
  ) {
    throw new ConflictException(
      'Cannot delete a course with learning progress, certificates, feedback, program links, attendance, or assessment history. Archive it instead.',
    );
  }

  return db.course.delete({
    where: { id },
  });
}

export async function deleteAcademicLessonSafe(
  db: Prisma.TransactionClient,
  courseId: string,
  lessonId: string,
) {
  await lockAcademicCourse(db, courseId);
  const lesson = await db.lesson.findFirst({
    where: { id: lessonId, courseId },
    select: { id: true },
  });
  if (!lesson) {
    throw new NotFoundException('Lesson not found');
  }
  const [progressCount, submissionCount, usedAssessmentLinkCount] =
    await Promise.all([
      db.videoProgress.count({ where: { lessonId } }),
      db.homeworkSubmission.count({ where: { assignment: { lessonId } } }),
      db.courseAssessmentLink.count({
        where: {
          chapterId: lessonId,
          assessment: {
            OR: [
              { attempts: { some: {} } },
              { timers: { some: { expiresAt: { gt: new Date() } } } },
            ],
          },
        },
      }),
    ]);
  if (progressCount || submissionCount || usedAssessmentLinkCount) {
    throw new ConflictException(
      'Cannot delete a chapter/lesson that already has learner progress, homework submissions, or assessment history.',
    );
  }
  return db.lesson.delete({
    where: { id: lessonId },
  });
}
