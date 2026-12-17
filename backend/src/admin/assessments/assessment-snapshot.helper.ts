import { AnswerRevealRule, Prisma } from '@prisma/client';
import { Db } from '../../rbac/rbac.service';
import { lockAssessmentStructures } from './assessment.helpers';

const REVEAL_RANK: Record<AnswerRevealRule, number> = {
  ALWAYS: 0,
  AFTER_PASS: 1,
  AFTER_PERFECT: 2,
  NEVER: 3,
};

export function stricterRevealRule(
  live: AnswerRevealRule,
  snapshot: AnswerRevealRule,
): AnswerRevealRule {
  return REVEAL_RANK[live] >= REVEAL_RANK[snapshot] ? live : snapshot;
}

export async function publishAssessmentVersionInTx(
  db: Db,
  assessmentId: string,
  actorId?: string | null,
) {
  await lockAssessmentStructures(db, [assessmentId]);
  await db.$queryRaw`SELECT "id" FROM "Assessment" WHERE "id" = ${assessmentId} FOR UPDATE`;

  const assessment = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      questions: {
        orderBy: [{ order: 'asc' }, { questionId: 'asc' }],
        include: { question: true },
      },
    },
  });
  if (
    !assessment ||
    assessment.status !== 'PUBLISHED' ||
    assessment.questions.length === 0
  ) {
    return null;
  }

  const totalPoints = assessment.questions.reduce(
    (sum, aq) => sum.plus(new Prisma.Decimal(aq.points)),
    new Prisma.Decimal(0),
  );
  const passScore = new Prisma.Decimal(assessment.passScore);

  const agg = await db.assessmentVersion.aggregate({
    where: { assessmentId },
    _max: { versionNumber: true },
  });
  const nextVersionNumber = (agg._max.versionNumber ?? 0) + 1;

  const version = await db.assessmentVersion.create({
    data: {
      assessmentId,
      versionNumber: nextVersionNumber,
      title: assessment.title,
      graded: assessment.graded,
      passScore,
      totalPoints,
      answerRevealRule: assessment.answerRevealRule,
      timeLimitEnabled: assessment.timeLimitEnabled,
      timeLimitMinutes: assessment.timeLimitMinutes,
      createdById: actorId ?? assessment.createdById ?? null,
      questions: {
        create: assessment.questions.map((aq) => ({
          sourceQuestionId: aq.question.id,
          order: aq.order,
          points: new Prisma.Decimal(aq.points),
          type: aq.question.type,
          prompt: aq.question.prompt,
          optionsJson: aq.question.optionsJson as Prisma.InputJsonValue,
          correctIndicesJson: aq.question
            .correctIndicesJson as Prisma.InputJsonValue,
          explanation: aq.question.explanation ?? null,
        })),
      },
    },
    include: {
      questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
    },
  });

  await db.assessment.update({
    where: { id: assessmentId },
    data: { currentVersionId: version.id },
  });

  return version;
}
