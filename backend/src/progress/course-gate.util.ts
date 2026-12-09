import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type DbLike = Prisma.TransactionClient | PrismaService;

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
  if (requiredLinks.length) {
    const requiredIds = [...new Set(requiredLinks.map((l) => l.assessmentId))];
    const passed = await db.assessmentAttempt.findMany({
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
  if (!prevRequiredHomework.length) return;

  const hwIds = prevRequiredHomework.map((hw) => hw.id);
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
