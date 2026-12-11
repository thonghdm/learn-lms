import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { activeAcademicUser } from '../team-center/team-scope.service';
import { lockPersonalitySettings } from './personality-catalog.service';
import { SavePersonalityAnswerDto } from './personality.dto';
import { scorePersonality } from './scoring';

const member = { ...activeAcademicUser } satisfies Prisma.UserWhereInput;

export async function requirePersonalityMember(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const user = await db.user.findFirst({
    where: { ...member, id: userId },
    select: { createdAt: true, orgUnitId: true },
  });
  if (!user) throw new ForbiddenException();
  return user;
}

function shuffled(ids: string[]) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

@Injectable()
export class PersonalityAttemptService {
  constructor(private readonly db: PrismaService) {}

  async start(userId: string) {
    const id = await this.db.$transaction(async (tx) => {
      await requirePersonalityMember(tx, userId);
      await lockPersonalitySettings(tx);
      const current = await tx.personalityAttempt.findFirst({
        where: { userId, status: 'IN_PROGRESS' },
        select: { id: true },
      });
      if (current) return current.id;
      const settings = await tx.personalitySettings.findUniqueOrThrow({
        where: { id: 'default-academic' },
        include: {
          defaultVersion: { include: { items: { select: { id: true } } } },
        },
      });
      const version = settings.defaultVersion;
      if (
        !settings.enabled ||
        version?.status !== 'PUBLISHED' ||
        version.items.length !== 28
      ) {
        throw new ConflictException('assessmentUnavailable');
      }
      const latest = await tx.personalityAttempt.findFirst({
        where: { userId, status: 'COMPLETED' },
        orderBy: { completedAt: 'desc' },
        select: { completedAt: true },
      });
      if (
        latest?.completedAt &&
        (!settings.allowRetake ||
          Date.now() <
            latest.completedAt.getTime() +
              (settings.retakeAfterDays ?? 0) * 86_400_000)
      ) {
        throw new ConflictException('retakeUnavailable');
      }
      const attempt = await tx.personalityAttempt.create({
        data: {
          userId,
          versionId: version.id,
          questionOrder: shuffled(version.items.map(({ id }) => id)),
        },
        select: { id: true },
      });
      return attempt.id;
    });
    return this.read(userId, id);
  }

  async read(userId: string, id: string) {
    await requirePersonalityMember(this.db, userId);
    const attempt = await this.db.personalityAttempt.findFirst({
      where: { id, userId, status: 'IN_PROGRESS' },
      select: {
        id: true,
        questionOrder: true,
        version: {
          select: { name: true, items: { select: { id: true, prompt: true } } },
        },
        answers: { select: { itemId: true, score: true, revision: true } },
      },
    });
    if (!attempt) throw new NotFoundException();
    const prompts = new Map(
      attempt.version.items.map(({ id, prompt }) => [id, prompt]),
    );
    return {
      id: attempt.id,
      name: attempt.version.name,
      items: attempt.questionOrder.map((id) => ({
        id,
        prompt: prompts.get(id),
      })),
      answers: attempt.answers,
    };
  }

  private async lockedAttempt(
    tx: Prisma.TransactionClient,
    userId: string,
    id: string,
  ) {
    await requirePersonalityMember(tx, userId);
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "PersonalityAttempt" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE
    `;
    if (!rows.length) throw new NotFoundException();
    return tx.personalityAttempt.findUniqueOrThrow({ where: { id } });
  }

  save(
    userId: string,
    id: string,
    itemId: string,
    dto: SavePersonalityAnswerDto,
  ) {
    return this.db.$transaction(async (tx) => {
      const attempt = await this.lockedAttempt(tx, userId, id);
      if (attempt.status !== 'IN_PROGRESS')
        throw new ConflictException('attemptClosed');
      if (!attempt.questionOrder.includes(itemId))
        throw new NotFoundException();
      const where = { attemptId_itemId: { attemptId: id, itemId } };
      const current = await tx.personalityAnswer.findUnique({
        where,
        select: { itemId: true, score: true, revision: true },
      });
      if (current?.score === dto.score) return current;
      if ((current?.revision ?? 0) !== dto.revision)
        throw new ConflictException('answerChanged');
      return tx.personalityAnswer.upsert({
        where,
        create: {
          attemptId: id,
          itemId,
          versionId: attempt.versionId,
          score: dto.score,
        },
        update: { score: dto.score, revision: { increment: 1 } },
        select: { itemId: true, score: true, revision: true },
      });
    });
  }

  submit(userId: string, id: string) {
    return this.db.$transaction(async (tx) => {
      const attempt = await this.lockedAttempt(tx, userId, id);
      if (attempt.status === 'COMPLETED') {
        return tx.personalityResult.findUniqueOrThrow({
          where: { attemptId: id },
          select: { id: true },
        });
      }
      if (attempt.status !== 'IN_PROGRESS')
        throw new ConflictException('attemptClosed');
      const [answers, version] = await Promise.all([
        tx.personalityAnswer.findMany({ where: { attemptId: id } }),
        tx.personalityVersion.findUniqueOrThrow({
          where: { id: attempt.versionId },
          include: { items: true },
        }),
      ]);
      if (answers.length !== 28)
        throw new UnprocessableEntityException('incompleteAssessment');
      const items = version.items.map(({ id, dimension, trait }) => {
        if (!dimension || !trait)
          throw new Error('Missing published scoring snapshot');
        return { id, dimension, trait };
      });
      const { personalityType, scores } = scorePersonality(
        items,
        new Map(answers.map(({ itemId, score }) => [itemId, score])),
        version.scoringVersion,
      );
      await tx.personalityAttempt.update({
        where: { id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      return tx.personalityResult.create({
        data: {
          attemptId: id,
          personalityType,
          eiScore: scores.EI,
          snScore: scores.SN,
          tfScore: scores.TF,
          jpScore: scores.JP,
        },
        select: { id: true },
      });
    });
  }

  async result(userId: string, id: string) {
    await requirePersonalityMember(this.db, userId);
    const result = await this.db.personalityResult.findFirst({
      where: { id, attempt: { userId, status: 'COMPLETED' } },
      include: {
        attempt: {
          select: {
            completedAt: true,
            version: { select: { name: true, number: true } },
          },
        },
      },
    });
    if (!result) throw new NotFoundException();
    return result;
  }

  async history(userId: string, page: number, pageSize: number) {
    await requirePersonalityMember(this.db, userId);
    const where = { attempt: { userId, status: 'COMPLETED' as const } };
    const [items, total] = await this.db.$transaction([
      this.db.personalityResult.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ attempt: { completedAt: 'desc' } }, { id: 'desc' }],
        select: {
          id: true,
          personalityType: true,
          attempt: { select: { completedAt: true } },
        },
      }),
      this.db.personalityResult.count({ where }),
    ]);
    return { items, pagination: { page, pageSize, total } };
  }
}
