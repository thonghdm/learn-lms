import { BadRequestException } from '@nestjs/common';
import { Prisma, QuestionType } from '@prisma/client';
import { CreateQuestionDto } from './question.dto';

export const normalizePrompt = (text: string) =>
  text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
export const hasFilter = (value?: string) => Boolean(value && value !== 'ALL');
export function validateQuestion(
  q: Pick<CreateQuestionDto, 'type' | 'options' | 'correctIndices'>,
) {
  if (
    q.options.some((o) => !o.trim()) ||
    new Set(q.options.map(normalizePrompt)).size !== q.options.length
  )
    throw new BadRequestException('Options must be non-empty and distinct');
  const needed = q.type === QuestionType.MULTIPLE_CHOICE ? 2 : 1;
  if (
    q.correctIndices.length < needed ||
    (needed === 1 && q.correctIndices.length !== 1) ||
    q.correctIndices.some((i) => i >= q.options.length)
  )
    throw new BadRequestException(
      'Correct answers do not match the question type or options',
    );
  if (q.type === QuestionType.BOOLEAN && q.options.length !== 2)
    throw new BadRequestException('Boolean questions require two options');
}
export const questionInclude = {
  questionTags: { include: { tag: true } },
  _count: { select: { assessmentQuestions: true } },
} as const;
export function questionView(
  q: Prisma.QuestionGetPayload<{ include: typeof questionInclude }>,
) {
  const { questionTags, _count, optionsJson, correctIndicesJson, ...rest } = q;
  return {
    ...rest,
    options: optionsJson as string[],
    correctIndices: correctIndicesJson as number[],
    tags: questionTags.map((t) => t.tag),
    assessmentCount: _count.assessmentQuestions,
  };
}
export function questionData(
  q: CreateQuestionDto,
  actorId: string,
): Prisma.QuestionCreateInput {
  return {
    type: q.type,
    prompt: q.prompt.trim(),
    optionsJson: q.options.map((o) => o.trim()),
    correctIndicesJson: q.correctIndices,
    explanation: q.explanation?.trim() || null,
    language: q.language,
    createdById: actorId,
    questionTags: { create: (q.tagIds ?? []).map((tagId) => ({ tagId })) },
  };
}
