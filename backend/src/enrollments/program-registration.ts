import { NotFoundException } from '@nestjs/common';
import { CourseEnrollmentMode, type Prisma } from '@prisma/client';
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
    FOR SHARE OF c
  `;
  return { ...program, courses };
}

export async function applyProgramCourseRegistration(
  db: Prisma.TransactionClient,
  userId: string,
  courses: ProgramCourse[],
  grantPublicCourses?: (courseIds: string[]) => Promise<unknown>,
) {
  const selfEnrollIds = courses
    .filter(
      ({ enrollmentMode }) => enrollmentMode === CourseEnrollmentMode.PUBLIC,
    )
    .map(({ courseId }) => courseId);
  if (selfEnrollIds.length && grantPublicCourses) {
    await grantPublicCourses(selfEnrollIds);
  } else if (selfEnrollIds.length) {
    await db.enrollment.createMany({
      data: selfEnrollIds.map((courseId) => ({ userId, courseId })),
      skipDuplicates: true,
    });
  }
  for (const { courseId, enrollmentMode } of courses) {
    if (enrollmentMode !== CourseEnrollmentMode.APPROVAL_REQUIRED) continue;
    await lockEnrollmentRequestTarget(db, userId, { courseId });
    const enrollment = await db.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
      select: { id: true },
    });
    if (!enrollment)
      await ensurePendingEnrollmentRequest(db, userId, { courseId });
  }
}
