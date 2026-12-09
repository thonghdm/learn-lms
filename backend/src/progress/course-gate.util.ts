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
 * - All required PRE_COURSE and CHAPTER assessments are PASSED
 * - All required CHAPTER homework (when homeworkEnabled) are SUBMITTED or APPROVED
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
      placement: { in: ['PRE_COURSE', 'CHAPTER'] },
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
      lessonId: { not: null },
    },
    select: { id: true },
  });
  await assertRequiredHomeworkSubmitted(
    db,
    userId,
    requiredChapterHomework.map((hw) => hw.id),
  );
}
