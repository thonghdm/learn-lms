import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  CourseEnrollmentMode,
  EnrollmentSourceType,
  type Prisma,
} from '@prisma/client';
import {
  NON_ADMIN_MANUAL_CANCELLED,
  recordEnrollmentSourcesBatch,
} from './enrollment-sources';
import {
  ensurePendingEnrollmentRequest,
  lockEnrollmentRequestTarget,
} from './pending-enrollment-request';

type ProgramCourse = { courseId: string; enrollmentMode: CourseEnrollmentMode };

export async function loadPublishedProgramForRegistration(
  db: Prisma.TransactionClient,
  programId: string,
) {
  // Keep the selected policies stable until registrations and requests commit.
  const [program] = await db.$queryRaw<
    Array<{ id: string; enrollmentMode: CourseEnrollmentMode }>
  >`
    SELECT "id", "enrollmentMode"
    FROM "LearningProgram"
    WHERE "id" = ${programId} AND "status" = 'PUBLISHED'
    FOR SHARE
  `;
  if (!program) throw new NotFoundException('Learning program not found');
  const courses = await db.$queryRaw<ProgramCourse[]>`
    SELECT c."id" AS "courseId", c."enrollmentMode"
    FROM "LearningProgramCourse" link
    JOIN "Course" c ON c."id" = link."courseId"
    WHERE link."programId" = ${programId}
      AND c."organizationId" = 'default-academic' AND c."status" = 'PUBLISHED' AND c."isPublic"
    ORDER BY c."id"
    FOR SHARE OF c, link
  `;
  if (!courses.length)
    throw new ConflictException('No eligible courses in program');
  return { ...program, courses };
}

export async function applyProgramCourseRegistration(
  db: Prisma.TransactionClient,
  userId: string,
  courses: ProgramCourse[],
  grantPublicCourses?: (courseIds: string[]) => Promise<unknown>,
) {
  for (const { courseId, enrollmentMode } of courses) {
    if (enrollmentMode !== CourseEnrollmentMode.ASSIGNED_ONLY)
      await lockEnrollmentRequestTarget(db, userId, { courseId });
  }
  const selfEnrollIds = courses
    .filter(
      ({ enrollmentMode }) => enrollmentMode === CourseEnrollmentMode.PUBLIC,
    )
    .map(({ courseId }) => courseId);
  if (selfEnrollIds.length && grantPublicCourses) {
    await grantPublicCourses(selfEnrollIds);
  } else if (selfEnrollIds.length) {
    await db.enrollment.updateMany({
      where: {
        userId,
        courseId: { in: selfEnrollIds },
        ...NON_ADMIN_MANUAL_CANCELLED,
      },
      data: {
        status: 'ACTIVE',
        cancellationReason: null,
        cancelledAt: null,
        cancelledById: null,
      },
    });
    await db.enrollment.createMany({
      data: selfEnrollIds.map((courseId) => ({ userId, courseId })),
      skipDuplicates: true,
    });
    await recordEnrollmentSourcesBatch(db, {
      userIds: [userId],
      courseIds: selfEnrollIds,
      sourceType: EnrollmentSourceType.SELF_ENROLLMENT,
      sourceKey: 'SELF_ENROLLMENT',
      grantedById: userId,
    });
  }
  for (const { courseId, enrollmentMode } of courses) {
    if (enrollmentMode !== CourseEnrollmentMode.APPROVAL_REQUIRED) continue;
    const enrollment = await db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId }, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!enrollment)
      await ensurePendingEnrollmentRequest(db, userId, { courseId });
  }
}
