import type { Prisma } from '@prisma/client';

/** Absence from the map means the existing online completion rule applies. */
export async function offlineAttendanceStates(
  db: Prisma.TransactionClient,
  userIds: string[],
  courseIds: string[],
) {
  const result = new Map<string, boolean>();
  if (!userIds.length || !courseIds.length) return result;
  const courses = await db.course.findMany({
    where: {
      id: { in: courseIds },
      organizationId: 'default-academic',
      deliveryMode: 'OFFLINE',
      requireAttendanceForCompletion: true,
    },
    select: { id: true },
  });
  if (!courses.length) return result;
  for (const c of courses)
    for (const userId of userIds) result.set(`${userId}:${c.id}`, false);
  const attendance = await db.offlineAttendance.findMany({
    where: {
      userId: { in: userIds },
      session: {
        courseId: { in: courses.map((c) => c.id) },
        status: { not: 'CANCELLED' },
      },
      OR: [
        { status: 'CHECKED_OUT' },
        { status: 'CHECKED_IN', session: { requireCheckOut: false } },
      ],
    },
    select: { userId: true, session: { select: { courseId: true } } },
  });
  for (const row of attendance)
    result.set(`${row.userId}:${row.session.courseId}`, true);
  return result;
}
