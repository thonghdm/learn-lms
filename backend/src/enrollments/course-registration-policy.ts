import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CourseEnrollmentMode, type Prisma } from '@prisma/client';

export async function requireAcademicLearner(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const members = await db.$queryRaw<Array<{ id: string }>>`
    SELECT m."id" FROM "Membership" m
    JOIN "User" u ON u."id" = m."userId"
    WHERE m."organizationId" = 'default-academic' AND m."userId" = ${userId}
      AND m."active" AND u."active"
    FOR SHARE OF m, u
  `;
  if (!members.length)
    throw new ForbiddenException('Active academic membership required');
}

export async function loadPublishedCourseRegistrationMode(
  db: Prisma.TransactionClient,
  courseId: string,
) {
  const [course] = await db.$queryRaw<
    Array<{ enrollmentMode: CourseEnrollmentMode }>
  >`
    SELECT "enrollmentMode" FROM "Course"
    WHERE "id" = ${courseId} AND "organizationId" = 'default-academic'
      AND "status" = 'PUBLISHED' AND "isPublic"
    FOR SHARE
  `;
  if (!course) throw new NotFoundException('Course not found');
  return course.enrollmentMode;
}

export function assertCourseRegistrationAllowed(mode: CourseEnrollmentMode) {
  if (mode === CourseEnrollmentMode.ASSIGNED_ONLY)
    throw new ForbiddenException(
      'This course is assigned-only and cannot be self-enrolled',
    );
}
