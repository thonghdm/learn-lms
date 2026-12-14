import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { requirePersonalityMember } from './personality-attempt.service';
import { lockPersonalitySettings } from './personality-catalog.service';
import { erasePersonalityAttempts } from './personality-erasure';

const day = 86_400_000;

@Injectable()
export class PersonalityPreferencesService {
  constructor(private readonly db: PrismaService) {}

  overview(userId: string, invitation = false) {
    return this.db.$transaction(async (tx) => {
      const user = await requirePersonalityMember(tx, userId);
      if (invitation) await lockPersonalitySettings(tx);
      const [settings, preference, inProgress, latest] = await Promise.all([
        tx.personalitySettings.findUniqueOrThrow({
          where: { id: 'default-academic' },
          include: {
            defaultVersion: {
              select: {
                status: true,
                minimumMinutes: true,
                maximumMinutes: true,
              },
            },
          },
        }),
        tx.personalityPreference.findUnique({ where: { userId } }),
        tx.personalityAttempt.findFirst({
          where: { userId, status: 'IN_PROGRESS' },
          select: { id: true },
        }),
        tx.personalityAttempt.findFirst({
          where: { userId, status: 'COMPLETED' },
          orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
          select: {
            completedAt: true,
            result: { select: { id: true, personalityType: true } },
          },
        }),
      ]);
      const available =
        settings.enabled && settings.defaultVersion?.status === 'PUBLISHED';
      const state = inProgress
        ? 'IN_PROGRESS'
        : latest
          ? 'COMPLETED'
          : (preference?.decision ?? 'NOT_STARTED');
      const canStart =
        available &&
        (!latest?.completedAt ||
          (settings.allowRetake &&
            Date.now() >=
              latest.completedAt.getTime() +
                (settings.retakeAfterDays ?? 0) * day));
      const firstInvitation = !preference?.invitedAt && state === 'NOT_STARTED';
      const deferredInvitation =
        state === 'DEFERRED' &&
        preference?.decidedAt &&
        settings.remindAfterDays !== null &&
        Date.now() >=
          preference.decidedAt.getTime() + settings.remindAfterDays * day &&
        (!preference.invitedAt || preference.invitedAt <= preference.decidedAt);
      const invite = Boolean(
        invitation &&
        available &&
        settings.inviteOnLogin &&
        user.createdAt >= settings.rolloutAt &&
        (firstInvitation || deferredInvitation) &&
        (await this.inTarget(tx, user.orgUnitId, settings.targetOrgUnitIds)),
      );
      return {
        state,
        canStart,
        invite,
        available,
        currentAttemptId: inProgress?.id ?? null,
        latest,
        shareAggregates: preference?.shareAggregates ?? false,
        duration: available
          ? {
              minimumMinutes: settings.defaultVersion?.minimumMinutes,
              maximumMinutes: settings.defaultVersion?.maximumMinutes,
            }
          : null,
      };
    });
  }

  async markInvitationShown(userId: string) {
    await requirePersonalityMember(this.db, userId);
    const now = new Date();
    await this.db.personalityPreference.upsert({
      where: { userId },
      create: { userId, invitedAt: now },
      update: { invitedAt: now },
    });
  }

  private async inTarget(
    tx: Prisma.TransactionClient,
    orgUnitId: string | null,
    target: string[],
  ) {
    if (!target.length) return true;
    if (!orgUnitId) return false;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE ancestors AS (
        SELECT id, "parentId" FROM "OrgUnit" WHERE id = ${orgUnitId} AND active
        UNION
        SELECT o.id, o."parentId" FROM "OrgUnit" o
        JOIN ancestors a ON o.id = a."parentId" WHERE o.active
      )
      SELECT id FROM ancestors
    `;
    return rows.some(({ id }) => target.includes(id));
  }

  async decision(userId: string, decision: 'DEFERRED' | 'DECLINED') {
    await requirePersonalityMember(this.db, userId);
    const data = { decision, decidedAt: new Date() };
    await this.db.personalityPreference.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  }

  async share(userId: string, shareAggregates: boolean) {
    await requirePersonalityMember(this.db, userId);
    await this.db.personalityPreference.upsert({
      where: { userId },
      create: { userId, shareAggregates },
      update: { shareAggregates },
    });
  }

  erase(userId: string) {
    return this.db.$transaction(async (tx) => {
      await requirePersonalityMember(tx, userId);
      await erasePersonalityAttempts(tx, userId);
      const data = {
        shareAggregates: false,
        decision: 'DECLINED' as const,
        decidedAt: new Date(),
      };
      await tx.personalityPreference.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    });
  }
}
