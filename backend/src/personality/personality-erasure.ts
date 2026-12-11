import { Prisma } from '@prisma/client';
import { lockPersonalitySettings } from './personality-catalog.service';

export async function erasePersonalityAttempts(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await lockPersonalitySettings(tx);
  await tx.$queryRaw`SELECT id FROM "PersonalityAttempt" WHERE "userId" = ${userId} FOR UPDATE`;
  await tx.personalityAnswer.deleteMany({ where: { attempt: { userId } } });
  await tx.personalityResult.deleteMany({ where: { attempt: { userId } } });
  await tx.personalityAttempt.deleteMany({ where: { userId } });
}

export async function erasePersonalityAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  await erasePersonalityAttempts(tx, userId);
  await tx.personalityPreference.deleteMany({ where: { userId } });
}
