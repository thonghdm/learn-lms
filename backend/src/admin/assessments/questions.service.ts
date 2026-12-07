import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { AiJsonService } from '../../ai/ai-json.service';
import { aiArray, aiField, aiObject } from '../../ai/ai-json.helpers';
import { pagination, validateTags } from '../courses/course-builder.helpers';
import { checkPassScore } from './assessment.helpers';
import {
  CreateQuestionDto,
  GenerateQuestionsDto,
  QuestionsQueryDto,
  UpdateQuestionDto,
} from './question.dto';
import {
  hasFilter,
  questionData,
  questionInclude,
  questionView,
  validateQuestion,
} from './question.helpers';

@Injectable()
export class QuestionsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly ai: AiJsonService,
  ) {}
  async list(query: QuestionsQueryDto) {
    const { page, pageSize, type, language, tagId } = query,
      search = query.search?.trim();
    const where: Prisma.QuestionWhereInput = {
      ...(search ? { prompt: { contains: search, mode: 'insensitive' } } : {}),
      ...(type && type !== 'ALL' ? { type } : {}),
      ...(hasFilter(language) ? { language } : {}),
      ...(hasFilter(tagId) ? { questionTags: { some: { tagId } } } : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.question.findMany({
        where,
        include: questionInclude,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.question.count({ where }),
    ]);
    return {
      items: items.map(questionView),
      pagination: pagination(page, pageSize, total),
    };
  }
  create(actorId: string, dto: CreateQuestionDto) {
    validateQuestion(dto);
    return this.rbac.mutate(async (db) => {
      await validateTags(db, dto.tagIds);
      return questionView(
        await db.question.create({
          data: questionData(dto, actorId),
          include: questionInclude,
        }),
      );
    });
  }
  update(id: string, dto: UpdateQuestionDto) {
    return this.rbac.mutate(async (db) => {
      const question = await db.question.findUnique({
        where: { id },
        include: questionInclude,
      });
      if (!question) throw new NotFoundException('Question not found');
      const next = { ...questionView(question), ...dto };
      validateQuestion(next);
      await validateTags(db, dto.tagIds);
      if (dto.tagIds)
        await db.questionTag.deleteMany({ where: { questionId: id } });
      return questionView(
        await db.question.update({
          where: { id },
          data: {
            type: dto.type,
            prompt: dto.prompt?.trim(),
            optionsJson: dto.options,
            correctIndicesJson: dto.correctIndices,
            explanation: dto.explanation,
            language: dto.language,
            questionTags: dto.tagIds
              ? { create: dto.tagIds.map((tagId) => ({ tagId })) }
              : undefined,
          },
          include: questionInclude,
        }),
      );
    });
  }
  remove(id: string, force: boolean) {
    return this.rbac.mutate(async (db) => {
      const links = await db.assessmentQuestion.findMany({
        where: { questionId: id },
        include: { assessment: true },
      });
      if (links.length && !force)
        throw new ConflictException('Question is linked to an assessment');
      if (links.length) {
        const totals = await db.assessmentQuestion.groupBy({
          by: ['assessmentId'],
          where: {
            assessmentId: { in: links.map((link) => link.assessmentId) },
            questionId: { not: id },
          },
          _sum: { points: true },
        });
        const points = new Map(
          totals.map((total) => [total.assessmentId, total._sum.points ?? 0]),
        );
        for (const { assessment } of links)
          checkPassScore(assessment, points.get(assessment.id) ?? 0);
      }
      await db.question.delete({ where: { id } });
      return { deleted: true };
    });
  }
  async generate(actorId: string, dto: GenerateQuestionsDto) {
    this.ai.requireConfiguration();
    await validateTags(this.db, dto.tagIds);
    const { result, usage } = await this.ai.generate(
      actorId,
      'QUESTION_GEN',
      'Generate exactly the requested count in the requested language as {questions:[{type,prompt,options:string[],correctIndices:zero-based integer[],explanation}]}. Use SINGLE_CHOICE, MULTIPLE_CHOICE or BOOLEAN. Follow the requested type when supplied.',
      dto,
      (value) =>
        aiArray(
          aiField(value, 'questions'),
          (entry) => {
            const q = aiObject(CreateQuestionDto, {
              type: dto.type ?? 'SINGLE_CHOICE',
              ...Object(entry),
              language: dto.language,
              tagIds: dto.tagIds,
            });
            if (dto.type && dto.type !== q.type) throw new Error();
            validateQuestion(q);
            return q;
          },
          dto.count,
          dto.count,
        ),
    );
    const questions = await this.rbac.mutate(async (db) => {
      await validateTags(db, dto.tagIds);
      const saved = [];
      for (const q of result)
        saved.push(
          questionView(
            await db.question.create({
              data: questionData(q, actorId),
              include: questionInclude,
            }),
          ),
        );
      return saved;
    });
    return { questions, usage };
  }
}
