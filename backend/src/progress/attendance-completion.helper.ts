import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

type DbLike = Prisma.TransactionClient | PrismaService;

export function qualifyingAttendanceWhere(
  userId: string,
  courseIds: string[],
): Prisma.OfflineAttendanceWhereInput {
  return {
    userId,
    status: { in: ['CHECKED_IN', 'CHECKED_OUT'] },
    session: {
      courseId: { in: courseIds },
      status: { not: 'CANCELLED' },
    },
    OR: [
      {
        session: { requireCheckOut: true },
        status: 'CHECKED_OUT',
      },
      {
        session: { requireCheckOut: false },
        status: { in: ['CHECKED_IN', 'CHECKED_OUT'] },
      },
    ],
    AND: [
      {
        OR: [
          { session: { requireLearnerSignature: false } },
          { learnerSignatureKey: { not: null } },
        ],
      },
    ],
  };
}

export async function fetchQualifyingAttendanceCourseIds(
  db: DbLike,
  userId: string,
  courseIds: string[],
): Promise<Set<string>> {
  if (!courseIds.length) return new Set();
  const rows = await db.offlineAttendance.findMany({
    where: qualifyingAttendanceWhere(userId, courseIds),
    select: {
      session: { select: { courseId: true } },
    },
  });
  return new Set(rows.map((r) => r.session.courseId));
}
