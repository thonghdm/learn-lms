import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { HomeworkAssignmentStatus } from '@prisma/client';
import { academic } from '../admin/courses/course-builder.helpers';
import {
  assertCoursePrerequisitesMet,
  assertPreCourseAssessmentsMet,
} from '../progress/course-gate.util';
import type { Db } from '../rbac/rbac.service';
import { isSubmissionPurgePending } from './homework-file-retention';
import { submissionPolicy } from './submission-policy';

export function dateValue(value: string | null | undefined) {
  if (value === undefined) return undefined;
  return value === null ? null : new Date(value);
}

export function sameDate(left: Date | null, right: Date | null) {
  return left?.getTime() === right?.getTime();
}

export function hideAssignmentContent(
  assignment: { lesson: { order: number } | null; availableFrom: Date | null },
  submitted: boolean,
  locked: (order: number) => boolean,
  nowMs = Date.now(),
) {
  return (
    locked(assignment.lesson?.order ?? -Infinity) ||
    (!submitted &&
      assignment.availableFrom !== null &&
      assignment.availableFrom.getTime() > nowMs)
  );
}

export function assertValidSchedule(
  availableFrom?: Date | null,
  dueAt?: Date | null,
) {
  if (availableFrom && dueAt && availableFrom.getTime() >= dueAt.getTime()) {
    throw new BadRequestException(
      'Opening time must be earlier than the due date',
    );
  }
}

export async function validateCourseLesson(
  db: Db,
  courseId: string,
  lessonId?: string | null,
) {
  if (
    lessonId &&
    !(await db.lesson.findFirst({
      where: { id: lessonId, courseId },
      select: { id: true },
    }))
  ) {
    throw new BadRequestException('Lesson must belong to this course');
  }
}

export async function validateCourseGraders(db: Db, graderIds?: string[]) {
  if (!graderIds?.length) return;
  const count = await db.user.count({
    where: {
      id: { in: graderIds },
      active: true,
      memberships: {
        some: { organizationId: academic, active: true },
      },
    },
  });
  if (count !== graderIds.length) {
    throw new BadRequestException('Invalid homework grader IDs');
  }
}

export async function loadLearnerCourse(
  db: Db,
  courseId: string,
  userId: string,
) {
  const course = await db.course.findFirst({
    where: {
      id: courseId,
      organizationId: academic,
      status: 'PUBLISHED',
    },
  });
  if (!course) throw new NotFoundException('Course not found');
  const [membership, enrollment] = await Promise.all([
    db.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: academic,
          userId,
        },
      },
      select: { active: true },
    }),
    db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { status: true },
    }),
  ]);
  if (!membership?.active || enrollment?.status !== 'ACTIVE') {
    throw new NotFoundException('Course not found');
  }
  return course;
}

export async function assertCanSubmitHomework(
  db: Db,
  courseId: string,
  assignmentId: string,
  userId: string,
) {
  const course = await loadLearnerCourse(db, courseId, userId);
  if (!course.homeworkEnabled) {
    throw new ConflictException('Homework submissions are paused');
  }
  const assignment = await db.homeworkAssignment.findFirst({
    where: {
      id: assignmentId,
      courseId,
      status: HomeworkAssignmentStatus.PUBLISHED,
    },
    include: { lesson: { select: { order: true } } },
  });
  if (!assignment) {
    throw new NotFoundException('Homework assignment not found');
  }
  if (assignment.lesson) {
    await assertCoursePrerequisitesMet(
      db,
      userId,
      courseId,
      assignment.lesson.order,
    );
  } else {
    await assertPreCourseAssessmentsMet(db, userId, courseId);
  }
  const submission = await db.homeworkSubmission.findUnique({
    where: { assignmentId_userId: { assignmentId, userId } },
    include: { attempts: { orderBy: { attemptNumber: 'desc' }, take: 1 } },
  });
  if (submission && (await isSubmissionPurgePending(db, submission.id))) {
    throw new ConflictException('Submission file deletion is pending');
  }
  const { scheduled, reason } = submissionPolicy(
    assignment,
    submission,
    new Date(),
  );
  if (scheduled) throw new ForbiddenException(reason!);
  if (reason) throw new ConflictException(reason);
  return { course, assignment, current: submission };
}
