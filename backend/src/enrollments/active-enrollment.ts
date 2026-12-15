import { NotFoundException } from '@nestjs/common';
import type { Prisma, PrismaClient } from '@prisma/client';

export const enrollmentFields = {
  id: true,
  userId: true,
  courseId: true,
  progress: true,
  status: true,
  dueAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

export function activeEnrollment(userId: string, courseId: string) {
  return {
    userId,
    courseId,
    status: 'ACTIVE',
    course: { organizationId: 'default-academic' },
  } as const;
}

export async function lockLearningEnrollment(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
) {
  const [row] = await db.$queryRaw<Array<{ id: string }>>`
    SELECT e."id" FROM "Enrollment" e
    JOIN "Course" c ON c."id" = e."courseId"
    JOIN "User" u ON u."id" = e."userId"
    JOIN "Membership" m ON m."userId" = u."id" AND m."organizationId" = c."organizationId"
    WHERE e."userId" = ${userId} AND e."courseId" = ${courseId}
      AND e."status" = 'ACTIVE' AND c."status" = 'PUBLISHED'
      AND c."organizationId" = 'default-academic' AND u.active AND m.active
    FOR UPDATE OF e FOR SHARE OF c, u, m
  `;
  if (!row) throw new NotFoundException('Enrollment not found');
  return row;
}

export async function refreshLessonProgress(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
  id: string,
) {
  const total = await db.lesson.count({ where: { courseId } });
  if (!total)
    return db.enrollment.findUniqueOrThrow({
      where: { id, ...activeEnrollment(userId, courseId) },
      select: enrollmentFields,
    });
  const complete = await db.videoProgress.count({
    where: { userId, courseId, completed: true, lesson: { courseId } },
  });
  return db.enrollment.update({
    where: { id, ...activeEnrollment(userId, courseId) },
    data: { progress: (complete / total) * 100 },
    select: enrollmentFields,
  });
}

export function updateActiveProgress(
  db: PrismaClient,
  userId: string,
  courseId: string,
) {
  return db.$transaction(async (tx) => {
    const row = await lockLearningEnrollment(tx, userId, courseId);
    return refreshLessonProgress(tx, userId, courseId, row.id);
  });
}

export function visibleLearningCourse(
  userId?: string | null,
): Prisma.CourseWhereInput {
  const published = {
    organizationId: 'default-academic',
    status: 'PUBLISHED',
  } as const;
  if (!userId) return { ...published, isPublic: true };
  return {
    ...published,
    OR: [
      { isPublic: true },
      {
        enrollments: {
          some: {
            userId,
            status: 'ACTIVE',
            user: {
              active: true,
              memberships: {
                some: { organizationId: 'default-academic', active: true },
              },
            },
          },
        },
      },
    ],
  };
}
