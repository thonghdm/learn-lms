import { EnrollmentRequestStatus, type Prisma } from '@prisma/client';
import { lockTransactionKey } from '../prisma/transaction-lock';

type RequestTarget = { courseId: string } | { programId: string };

export async function lockEnrollmentRequestTarget(
  db: Prisma.TransactionClient,
  userId: string,
  target: RequestTarget,
) {
  const [kind, id] =
    'courseId' in target
      ? ['course', target.courseId]
      : ['program', target.programId];
  await lockTransactionKey(db, 'enrollment-request', kind, id, userId);
}

export async function ensurePendingEnrollmentRequest(
  db: Prisma.TransactionClient,
  userId: string,
  target: RequestTarget,
) {
  // The caller holds the target lock so the existence check and insert are atomic.
  const where = { userId, ...target, status: EnrollmentRequestStatus.PENDING };
  const pending = await db.enrollmentRequest.findFirst({
    where,
    select: { id: true },
  });
  if (!pending) await db.enrollmentRequest.create({ data: where });
}
