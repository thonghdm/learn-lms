import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { hasPermission, RbacService } from '../../rbac/rbac.service';
import { AiJsonService } from '../../ai/ai-json.service';
import { aiArray, aiField, aiObject } from '../../ai/ai-json.helpers';
import { pagination, validateTags } from '../courses/course-builder.helpers';
import {
  lockAssessmentStructures,
  validateAssessmentConfig,
} from './assessment.helpers';
import { publishAssessmentVersionInTx } from './assessment-snapshot.helper';
import {
  CreateQuestionDto,
  GenerateQuestionsDto,
  QuestionsQueryDto,
  UpdateQuestionDto,
} from './question.dto';
import {
  hasFilter,
  normalizePrompt,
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
  aiStatus() {
    return this.ai.status();
  }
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
      const materialChanged =
        (dto.type !== undefined && dto.type !== question.type) ||
        (dto.prompt !== undefined && dto.prompt.trim() !== question.prompt) ||
        (dto.options !== undefined &&
          JSON.stringify(dto.options.map((o) => o.trim())) !==
            JSON.stringify(question.optionsJson)) ||
        (dto.correctIndices !== undefined &&
          JSON.stringify(dto.correctIndices) !==
            JSON.stringify(question.correctIndicesJson)) ||
        (dto.explanation !== undefined &&
          (dto.explanation?.trim() || null) !== (question.explanation ?? null));
      const linkedPublishedIds = materialChanged
        ? (
            await db.assessmentQuestion.findMany({
              where: {
                questionId: id,
                assessment: { status: 'PUBLISHED' },
              },
              select: { assessmentId: true },
            })
          ).map((link) => link.assessmentId)
        : [];
      if (linkedPublishedIds.length) {
        await lockAssessmentStructures(db, linkedPublishedIds);
      }
      await validateTags(db, dto.tagIds);
      if (dto.tagIds)
        await db.questionTag.deleteMany({ where: { questionId: id } });
      const updated = await db.question.update({
        where: { id },
        data: {
          type: dto.type,
          prompt: dto.prompt?.trim(),
          optionsJson: dto.options?.map((o) => o.trim()),
          correctIndicesJson: dto.correctIndices,
          explanation:
            dto.explanation === undefined
              ? undefined
              : dto.explanation?.trim() || null,
          language: dto.language,
          questionTags: dto.tagIds
            ? { create: dto.tagIds.map((tagId) => ({ tagId })) }
            : undefined,
        },
        include: questionInclude,
      });
      for (const assessmentId of [...new Set(linkedPublishedIds)]) {
        await publishAssessmentVersionInTx(db, assessmentId);
      }
      return questionView(updated);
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
        await lockAssessmentStructures(
          db,
          links.map((link) => link.assessmentId),
        );
        const totals = await db.assessmentQuestion.groupBy({
          by: ['assessmentId'],
          where: {
            assessmentId: { in: links.map((link) => link.assessmentId) },
            questionId: { not: id },
          },
          _count: { _all: true },
          _sum: { points: true },
        });
        const remaining = new Map(
          totals.map((total) => [
            total.assessmentId,
            {
              count: total._count._all,
              points: total._sum.points ?? 0,
            },
          ]),
        );
        for (const { assessment } of links) {
          const stats = remaining.get(assessment.id) ?? {
            count: 0,
            points: 0,
          };
          validateAssessmentConfig(assessment, stats.count, stats.points);
        }
      }
      await db.question.delete({ where: { id } });
      for (const { assessment } of links) {
        if (assessment.status === 'PUBLISHED') {
          await publishAssessmentVersionInTx(db, assessment.id);
        }
      }
      return { deleted: true };
    });
  }
  async generate(actorId: string, dto: GenerateQuestionsDto) {
    this.ai.requireConfiguration();
    await validateTags(this.db, dto.tagIds);
    const seenPrompts = new Set<string>();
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
            const normalized = normalizePrompt(q.prompt);
            if (seenPrompts.has(normalized))
              throw new Error('Duplicate generated question');
            seenPrompts.add(normalized);
            return q;
          },
          dto.count,
          dto.count,
        ),
    );
    const questions = await this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      if (!hasPermission(actor, 'quiz', 'create'))
        throw new ForbiddenException('Permission denied');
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
