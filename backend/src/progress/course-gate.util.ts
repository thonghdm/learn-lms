import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type DbLike = Prisma.TransactionClient | PrismaService;

async function assertRequiredAssessmentsPassed(
  db: DbLike,
  userId: string,
  requiredIds: string[],
): Promise<void> {
  if (!requiredIds.length) return;
  const uniqueIds = [...new Set(requiredIds)];
  const passed = await db.assessmentAttempt.findMany({
    where: {
      userId,
      assessmentId: { in: uniqueIds },
      passed: true,
    },
    select: { assessmentId: true },
  });
  const passedSet = new Set(passed.map((p) => p.assessmentId));
  if (uniqueIds.some((id) => !passedSet.has(id))) {
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      message: 'Required prerequisite assessment must be passed first',
      code: 'PREREQUISITE_ASSESSMENT_REQUIRED',
    });
  }
}

async function assertRequiredHomeworkSubmitted(
  db: DbLike,
  userId: string,
  hwIds: string[],
): Promise<void> {
  if (!hwIds.length) return;
  const submissions = await db.homeworkSubmission.findMany({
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

/**
 * Verifies that all required PRE_COURSE assessments in `courseId` are PASSED.
 * Used for course-level homework (`lessonId === null`).
 */
export async function assertPreCourseAssessmentsMet(
  db: DbLike,
  userId: string,
  courseId: string,
): Promise<void> {
  const requiredLinks = await db.courseAssessmentLink.findMany({
    where: {
      courseId,
      placement: 'PRE_COURSE',
      requiredForCompletion: true,
      assessment: { status: 'PUBLISHED' },
    },
    select: { assessmentId: true },
  });
  await assertRequiredAssessmentsPassed(
    db,
    userId,
    requiredLinks.map((l) => l.assessmentId),
  );
}

/**
 * Verifies that all prerequisite gates before `lessonOrder` in `courseId` are met:
 * - All required PRE_COURSE assessments are PASSED
 * - All required CHAPTER assessments in earlier lessons (`order < lessonOrder`) are PASSED
 * - All required CHAPTER homework in earlier lessons (`order < lessonOrder`, when homeworkEnabled) are SUBMITTED or APPROVED
 */
export async function assertCoursePrerequisitesMet(
  db: DbLike,
  userId: string,
  courseId: string,
  lessonOrder: number,
): Promise<void> {
  const requiredLinks = await db.courseAssessmentLink.findMany({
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
  await assertRequiredAssessmentsPassed(
    db,
    userId,
    requiredLinks.map((l) => l.assessmentId),
  );

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { homeworkEnabled: true },
  });
  if (!course?.homeworkEnabled) return;

  const prevRequiredHomework = await db.homeworkAssignment.findMany({
    where: {
      courseId,
      status: 'PUBLISHED',
      requiredForCompletion: true,
      lesson: { order: { lt: lessonOrder } },
    },
    select: { id: true },
  });
  await assertRequiredHomeworkSubmitted(
    db,
    userId,
    prevRequiredHomework.map((hw) => hw.id),
  );
}

/**
 * Verifies that all prerequisite gates for a POST_COURSE assessment are met
 * (consistent with A2: gates on required assessments & homework, not lesson completion):
 * - All required PRE_COURSE, CHAPTER and SESSION assessments are PASSED
 * - Required chapter and session homework is SUBMITTED or APPROVED when enabled
 */
export async function assertPostCoursePrerequisitesMet(
  db: DbLike,
  userId: string,
  courseId: string,
): Promise<void> {
  const requiredLinks = await db.courseAssessmentLink.findMany({
    where: {
      courseId,
      requiredForCompletion: true,
      assessment: { status: 'PUBLISHED' },
      placement: { in: ['PRE_COURSE', 'CHAPTER', 'SESSION'] },
    },
    select: { assessmentId: true },
  });
  await assertRequiredAssessmentsPassed(
    db,
    userId,
    requiredLinks.map((l) => l.assessmentId),
  );

  const course = await db.course.findUnique({
    where: { id: courseId },
    select: { homeworkEnabled: true },
  });
  if (!course?.homeworkEnabled) return;

  const requiredChapterHomework = await db.homeworkAssignment.findMany({
    where: {
      courseId,
      status: 'PUBLISHED',
      requiredForCompletion: true,
      OR: [{ lessonId: { not: null } }, { sessionId: { not: null } }],
    },
    select: { id: true },
  });
  await assertRequiredHomeworkSubmitted(
    db,
    userId,
    requiredChapterHomework.map((hw) => hw.id),
  );
}

/**
 * Computes which lesson orders in `courseId` are locked for `userId` due to unmet
 * prerequisite assessments (PRE_COURSE or earlier CHAPTER) or earlier CHAPTER homework.
 * Equivalent to `assertCoursePrerequisitesMet` for every lesson in O(1) queries.
 */
export async function getCourseLessonLockChecker(
  db: DbLike,
  userId: string,
  courseId: string,
): Promise<(lessonOrder: number) => boolean> {
  const locked = await getCourseLocks(db, userId, [courseId]);
  return (order) => locked(courseId, order);
}

export async function getCourseLocks(
  db: DbLike,
  userId: string,
  courseIds: string[],
) {
  if (!courseIds.length)
    return (_id: string, _order: number, _post?: boolean) => false;
  const [courses, requiredLinks, requiredHomework] = await Promise.all([
    db.course.findMany({
      where: { id: { in: courseIds } },
      select: { id: true, homeworkEnabled: true },
    }),
    db.courseAssessmentLink.findMany({
      where: {
        courseId: { in: courseIds },
        requiredForCompletion: true,
        assessment: { status: 'PUBLISHED' },
        placement: { in: ['PRE_COURSE', 'CHAPTER', 'SESSION'] },
      },
      select: {
        courseId: true,
        assessmentId: true,
        placement: true,
        chapter: { select: { order: true } },
      },
    }),
    db.homeworkAssignment.findMany({
      where: {
        courseId: { in: courseIds },
        status: 'PUBLISHED',
        requiredForCompletion: true,
        OR: [{ lessonId: { not: null } }, { sessionId: { not: null } }],
      },
      select: {
        courseId: true,
        id: true,
        lesson: { select: { order: true } },
      },
    }),
  ]);

  const assessmentIds = [...new Set(requiredLinks.map((l) => l.assessmentId))];
  const enabled = new Set(
    courses.filter((c) => c.homeworkEnabled).map((c) => c.id),
  );
  const hwIds = enabled.size ? requiredHomework.map((hw) => hw.id) : [];

  const [passedAttempts, doneSubmissions] = await Promise.all([
    assessmentIds.length
      ? db.assessmentAttempt.findMany({
          where: {
            userId,
            assessmentId: { in: assessmentIds },
            passed: true,
          },
          select: { assessmentId: true },
        })
      : Promise.resolve([]),
    hwIds.length
      ? db.homeworkSubmission.findMany({
          where: {
            userId,
            assignmentId: { in: hwIds },
            currentStatus: { in: ['SUBMITTED', 'APPROVED'] },
          },
          select: { assignmentId: true },
        })
      : Promise.resolve([]),
  ]);

  const passedSet = new Set(passedAttempts.map((a) => a.assessmentId));
  const doneHwSet = new Set(doneSubmissions.map((s) => s.assignmentId));

  const postBlocked = new Set<string>();
  const blocked = new Set<string>();
  const first = new Map<string, number>();
  function blockAfter(id: string, order: number) {
    first.set(id, Math.min(first.get(id) ?? Infinity, order));
  }
  for (const link of requiredLinks) {
    if (passedSet.has(link.assessmentId)) continue;
    postBlocked.add(link.courseId);
    if (link.placement === 'PRE_COURSE') blocked.add(link.courseId);
    else if (link.placement === 'CHAPTER' && link.chapter)
      blockAfter(link.courseId, link.chapter.order);
  }
  for (const hw of requiredHomework) {
    if (!enabled.has(hw.courseId) || doneHwSet.has(hw.id)) continue;
    postBlocked.add(hw.courseId);
    if (hw.lesson) blockAfter(hw.courseId, hw.lesson.order);
  }
  return (id: string, order: number, post = false) =>
    post
      ? postBlocked.has(id)
      : blocked.has(id) || order > (first.get(id) ?? Infinity);
}
