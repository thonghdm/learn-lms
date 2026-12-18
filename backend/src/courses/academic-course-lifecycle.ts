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
      isPublic: boolean;
      deliveryMode: string;
      requireAttendanceForCompletion: boolean;
      publishedAt: Date | null;
    }>
  >`
    SELECT "id", "status", "isPublic", "deliveryMode", "requireAttendanceForCompletion", "publishedAt"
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
  requestedIsPublic?: boolean,
) {
  if (status !== CourseStatus.PUBLISHED) {
    if (requestedIsPublic === true) {
      throw new BadRequestException({
        code: 'COURSE_PUBLIC_REQUIRES_PUBLISHED',
        message:
          'Only published courses can be publicly visible in the catalog.',
      });
    }
    return {
      status,
      isPublic: false,
      publishedAt: course.publishedAt,
    };
  }

  if (course.status !== CourseStatus.PUBLISHED) {
    await assertCourseReadyForPublish(db, course.id, course.deliveryMode);
  }

  const isPublic =
    course.status !== CourseStatus.PUBLISHED
      ? requestedIsPublic === true
      : requestedIsPublic !== undefined
        ? requestedIsPublic
        : course.isPublic;

  return {
    status: CourseStatus.PUBLISHED,
    isPublic,
    publishedAt: course.publishedAt ?? new Date(),
  };
}

export function assertOnlineChapterContentReady(
  lessons: Array<{
    title: string;
    content?: string | null;
    videoUrl?: string | null;
    primaryMediaId?: string | null;
  }>,
) {
  if (lessons.length === 0) {
    throw new BadRequestException({
      code: 'COURSE_PUBLISH_NO_CHAPTERS',
      message: 'Cannot publish an ONLINE course without at least one chapter.',
    });
  }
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
    throw new BadRequestException({
      code: 'COURSE_PUBLISH_EMPTY_CHAPTERS',
      message: `Cannot publish: ${emptyTitles.length} chapter(s) are missing learning content or media (${sample}${suffix}).`,
      emptyChapters: emptyTitles,
    });
  }
}

export async function assertCourseReadyForPublish(
  db: Prisma.TransactionClient,
  courseId: string,
  deliveryMode: string,
) {
  if (deliveryMode !== 'ONLINE') return;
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
  assertOnlineChapterContentReady(lessons);
}

type LifecycleDb = Pick<
  Prisma.TransactionClient,
  | 'enrollment'
  | 'trainingAssignment'
  | 'videoProgress'
  | 'homeworkSubmission'
  | 'certificate'
  | 'courseReview'
  | 'courseSurveyResponse'
  | 'offlineAttendance'
  | 'trainingCycle'
  | 'courseAssessmentLink'
>;

async function courseLearnerUserIds(db: LifecycleDb, courseId: string) {
  const [enrollments, assignments] = await Promise.all([
    db.enrollment.findMany({
      where: { courseId },
      select: { userId: true },
    }),
    db.trainingAssignment.findMany({
      where: { courseId },
      select: { userId: true },
    }),
  ]);
  return [
    ...new Set([
      ...enrollments.map((e) => e.userId),
      ...assignments.map((a) => a.userId),
    ]),
  ];
}

function courseAssessmentActivityWhere(
  learnerIds: string[],
  now: Date,
): Prisma.AssessmentWhereInput {
  return {
    OR: [
      { attempts: { some: { userId: { in: learnerIds } } } },
      {
        timers: {
          some: {
            userId: { in: learnerIds },
            OR: [
              { expiresAt: { gt: now } },
              { expiredCount: { gt: 0 } },
              { startedAt: { not: null } },
            ],
          },
        },
      },
    ],
  };
}

export async function getCourseStructureProtection(
  db: LifecycleDb,
  course: { id: string; status: CourseStatus; publishedAt: Date | null },
): Promise<{ protected: boolean }> {
  const enrollmentCount = await db.enrollment.count({
    where: { courseId: course.id },
  });
  if (
    (course.publishedAt !== null || course.status === CourseStatus.PUBLISHED) &&
    enrollmentCount > 0
  ) {
    return { protected: true };
  }

  const learnerIds = await courseLearnerUserIds(db, course.id);
  const now = new Date();
  const [
    progressCount,
    submissionCount,
    certificateCount,
    reviewCount,
    surveyCount,
    attendanceCount,
    cycleCount,
    assessmentActivityCount,
  ] = await Promise.all([
    db.videoProgress.count({ where: { courseId: course.id } }),
    db.homeworkSubmission.count({
      where: { assignment: { courseId: course.id } },
    }),
    db.certificate.count({ where: { courseId: course.id } }),
    db.courseReview.count({ where: { courseId: course.id } }),
    db.courseSurveyResponse.count({ where: { courseId: course.id } }),
    db.offlineAttendance.count({ where: { session: { courseId: course.id } } }),
    db.trainingCycle.count({ where: { assignment: { courseId: course.id } } }),
    learnerIds.length > 0
      ? db.courseAssessmentLink.count({
          where: {
            courseId: course.id,
            assessment: courseAssessmentActivityWhere(learnerIds, now),
          },
        })
      : 0,
  ]);

  const hasActivity =
    progressCount > 0 ||
    submissionCount > 0 ||
    certificateCount > 0 ||
    reviewCount > 0 ||
    surveyCount > 0 ||
    attendanceCount > 0 ||
    cycleCount > 0 ||
    assessmentActivityCount > 0;

  return { protected: hasActivity };
}

export async function assertCourseStructureEditable(
  db: LifecycleDb,
  course: { id: string; status: CourseStatus; publishedAt: Date | null },
) {
  const result = await getCourseStructureProtection(db, course);
  if (result.protected) {
    throw new ConflictException({
      code: 'COURSE_STRUCTURE_PROTECTED',
      message:
        'Cannot modify the learning structure of a course that already has learner history. Duplicate the course to prepare revised content.',
    });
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
          enrollmentRequests: true,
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
      'Cannot delete a course that already has learners, enrollment requests, or training assignments. Archive it instead to preserve learning records.',
    );
  }

  const learnerIds = await courseLearnerUserIds(db, id);
  const now = new Date();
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
    offlineSessionActivityCount,
    trainingCycleCount,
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
    db.offlineSession.count({
      where: {
        courseId: id,
        OR: [
          { status: { in: ['CHECK_IN_OPEN', 'CHECK_OUT_OPEN', 'CLOSED'] } },
          { proctorSignedAt: { not: null } },
        ],
      },
    }),
    db.trainingCycle.count({ where: { assignment: { courseId: id } } }),
    learnerIds.length > 0
      ? db.courseAssessmentLink.count({
          where: {
            courseId: id,
            assessment: courseAssessmentActivityWhere(learnerIds, now),
          },
        })
      : 0,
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
    offlineSessionActivityCount ||
    trainingCycleCount ||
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
  const course = await lockAcademicCourse(db, courseId);
  await assertCourseStructureEditable(db, course);
  const lesson = await db.lesson.findFirst({
    where: { id: lessonId, courseId },
    select: { id: true },
  });
  if (!lesson) {
    throw new NotFoundException('Lesson not found');
  }
  const learnerIds = await courseLearnerUserIds(db, courseId);
  const now = new Date();
  const [
    progressCount,
    submissionCount,
    attachmentCount,
    attemptCount,
    usedAssessmentLinkCount,
  ] = await Promise.all([
    db.videoProgress.count({ where: { lessonId } }),
    db.homeworkSubmission.count({ where: { assignment: { lessonId } } }),
    db.homeworkAssignmentAttachment.count({
      where: { assignment: { lessonId } },
    }),
    db.homeworkSubmissionAttempt.count({
      where: { submission: { assignment: { lessonId } } },
    }),
    learnerIds.length > 0
      ? db.courseAssessmentLink.count({
          where: {
            chapterId: lessonId,
            assessment: courseAssessmentActivityWhere(learnerIds, now),
          },
        })
      : 0,
  ]);
  if (
    progressCount ||
    submissionCount ||
    attachmentCount ||
    attemptCount ||
    usedAssessmentLinkCount
  ) {
    throw new ConflictException(
      'Cannot delete a chapter/lesson that already has learner progress, homework submissions, or assessment history.',
    );
  }
  return db.lesson.delete({
    where: { id: lessonId },
  });
}
