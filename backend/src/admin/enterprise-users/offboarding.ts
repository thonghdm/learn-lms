import { Prisma } from '@prisma/client';

type DbClient = Prisma.TransactionClient;

export async function offboardUserInTx(
  db: DbClient,
  userId: string,
  now: Date,
  actorId?: string | null,
): Promise<void> {
  const futureSeats = await db.offlineAttendance.findMany({
    where: {
      userId,
      status: 'REGISTERED',
      checkedInAt: null,
      checkedOutAt: null,
      learnerSignatureKey: null,
      session: {
        status: 'SCHEDULED',
        startsAt: { gt: now },
      },
    },
    select: { id: true },
  });

  if (futureSeats.length > 0) {
    await db.offlineAttendance.updateMany({
      where: {
        id: { in: futureSeats.map((s) => s.id) },
        status: 'REGISTERED',
        checkedInAt: null,
        checkedOutAt: null,
        learnerSignatureKey: null,
      },
      data: {
        status: 'CANCELLED',
        note: 'USER_OFFBOARDED',
        ...(actorId ? { updatedById: actorId } : {}),
      },
    });
  }

  await db.enrollmentRequest.updateMany({
    where: { userId, status: 'PENDING' },
    data: {
      status: 'REJECTED',
      reviewedAt: now,
      reviewNote: 'USER_OFFBOARDED',
      ...(actorId ? { reviewedById: actorId } : {}),
    },
  });

  await db.orgUnitTransfer.updateMany({
    where: { userId, status: 'SCHEDULED' },
    data: {
      status: 'CANCELLED',
      note: 'USER_OFFBOARDED',
    },
  });

  await db.notification.updateMany({
    where: { userId, emailStatus: 'pending' },
    data: { emailStatus: 'cancelled' },
  });
}
