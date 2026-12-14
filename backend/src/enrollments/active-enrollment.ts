import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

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

export async function updateActiveProgress(
  db: Prisma.TransactionClient,
  userId: string,
  courseId: string,
  progress: number,
) {
  if (!Number.isFinite(progress) || progress < 0 || progress > 100)
    throw new BadRequestException('Invalid progress');
  const [updated] = await db.enrollment.updateManyAndReturn({
    where: activeEnrollment(userId, courseId),
    data: { progress },
    select: enrollmentFields,
  });
  if (!updated) throw new NotFoundException('Enrollment not found');
  return updated;
}
