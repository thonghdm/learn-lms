import type { Prisma } from '@prisma/client';

export async function lockTransactionKey(
  db: Prisma.TransactionClient,
  scope: string,
  ...ids: string[]
) {
  const key = JSON.stringify([scope, ...ids]);
  await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

export async function lockTransactionKeyShared(
  db: Prisma.TransactionClient,
  scope: string,
  ...ids: string[]
) {
  const key = JSON.stringify([scope, ...ids]);
  await db.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`;
}
