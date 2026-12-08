import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { RbacService } from '../rbac/rbac.service';
import { MediaFilesService } from '../admin/media/media-files.service';
import { AiJsonService } from './ai-json.service';
import { aiArray, aiField, aiObject } from './ai-json.helpers';
import {
  contentSnapshot,
  json,
  validateTags,
} from '../admin/courses/course-builder.helpers';
import {
  OutlineChapterDto,
  WizardChapterDto,
  WizardContentDto,
  WizardFinalizeDto,
  WizardOutlineDto,
  WizardQuestionDto,
  WizardQuizDto,
} from '../admin/courses/ai-wizard.dto';
@Injectable()
export class AiCourseWizardService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly files: MediaFilesService,
    private readonly ai: AiJsonService,
  ) {}
  status() {
    return this.ai.status();
  }
  async outline(actorId: string, dto: WizardOutlineDto) {
    this.ai.requireConfiguration();
    let sourceText = dto.sourceText ?? '';
    const assets = await this.db.mediaAsset.findMany({
      where: { id: { in: dto.mediaAssetIds ?? [] } },
    });
    if (assets.length !== (dto.mediaAssetIds?.length ?? 0))
      throw new NotFoundException('Media asset not found');
    for (const asset of assets) {
      if (
        asset.ownerCourseId &&
        !(await this.db.course.findFirst({
          where: {
            id: asset.ownerCourseId,
            organizationId: 'default-academic',
          },
        }))
      )
        throw new NotFoundException('Media asset not found');
      if (
        !['text/plain', 'text/csv', 'application/csv'].includes(
          asset.mimeType.split(';')[0].toLowerCase(),
        )
      )
        continue;
      if (sourceText.length >= 200000) break;
      sourceText = (
        sourceText +
        '\n' +
        (await this.files.readUtf8Text(asset, 200000 - sourceText.length))
      ).slice(0, 200000);
    }
    const { result, usage } = await this.ai.generate(
      actorId,
      'COURSE_WIZARD',
      'Generate a course outline: {title:string,description:string,chapters:[{title:string,summary:string,estimatedMinutes:integer}]}. Use the requested language, difficulty and chapterCount (default 5). Maximum 12 chapters.',
      { ...dto, sourceText },
      (value) => {
        const title = aiField(value, 'title'),
          description = aiField(value, 'description');
        if (
          typeof title !== 'string' ||
          !title.trim() ||
          title.length > 300 ||
          typeof description !== 'string'
        )
          throw new Error();
        const chapters = aiArray(
          aiField(value, 'chapters'),
          (v) => aiObject(OutlineChapterDto, v),
          1,
          12,
        );
        if (dto.chapterCount && chapters.length !== dto.chapterCount)
          throw new Error();
        return {
          title,
          description,
          chapters: chapters.map((c) => ({
            ...c,
            summary: c.summary ?? '',
            estimatedMinutes: c.estimatedMinutes ?? 0,
          })),
        };
      },
    );
    return { outline: result, usage };
  }
  async content(actorId: string, dto: WizardContentDto) {
    const { result, usage } = await this.ai.generate(
      actorId,
      'COURSE_WIZARD',
      'Generate {chapters:[{title,description,content,minReadMinutes,glossaryJson:[{term,definition}]}]}. Produce one chapter per outline entry in order. Content is educational text in the requested language and detailLevel.',
      dto,
      (value) => {
        const chapters = aiArray(
          aiField(value, 'chapters'),
          (v) => aiObject(WizardChapterDto, v),
          dto.outline.length,
          dto.outline.length,
        );
        return chapters.map((c) => ({
          ...c,
          description: c.description ?? '',
          minReadMinutes: c.minReadMinutes ?? 0,
          glossaryJson: c.glossaryJson ?? [],
        }));
      },
    );
    return { chapters: result, usage };
  }
  async quiz(actorId: string, dto: WizardQuizDto) {
    const count = dto.questionCount ?? 5;
    const { result, usage } = await this.ai.generate(
      actorId,
      'QUESTION_GEN',
      `Generate exactly ${count} questions: {questions:[{question,options:string[],correctIndex:zero-based integer,explanation:string}]}. Use the requested language and provided chapters.`,
      dto,
      (value) =>
        aiArray(
          aiField(value, 'questions'),
          (v) => {
            const q = aiObject(WizardQuestionDto, v);
            this.validateQuiz([q]);
            return { ...q, explanation: q.explanation ?? '' };
          },
          count,
          count,
        ),
    );
    return { questions: result, usage };
  }
  private validateQuiz(questions: WizardQuestionDto[]) {
    if (
      questions.some(
        (q) =>
          q.correctIndex >= q.options.length ||
          q.options.some((o) => !o.trim()) ||
          new Set(q.options).size !== q.options.length,
      )
    )
      throw new BadRequestException('Invalid quiz answer/options');
  }
  finalize(actorId: string, dto: WizardFinalizeDto) {
    this.validateQuiz(dto.quizQuestions ?? []);
    return this.rbac.mutate(async (db) => {
      await validateTags(db, dto.tagIds);
      if (
        !(await db.user.findUnique({
          where: { id: dto.instructorId || actorId },
        }))
      )
        throw new BadRequestException('Invalid instructorId');
      const ids = dto.usageLogIds ?? [];
      if (
        (await db.aiUsageLog.count({
          where: { id: { in: ids }, userId: actorId, courseId: null },
        })) !== ids.length
      )
        throw new BadRequestException('Invalid or already linked usageLogIds');
      const status = dto.status ?? 'DRAFT';
      const course = await db.course.create({
        data: {
          title: dto.title,
          code: dto.code || null,
          description: dto.description,
          imageUrl: dto.imageUrl,
          price: dto.price ?? 0,
          authorId: dto.instructorId || actorId,
          organizationId: 'default-academic',
          creationMethod: 'AI',
          deliveryMode: 'ONLINE',
          primaryLanguage: dto.primaryLanguage ?? 'vi',
          enrollmentMode: dto.enrollmentMode ?? 'PUBLIC',
          status,
          isPublic: status === 'PUBLISHED',
          publishedAt: status === 'PUBLISHED' ? new Date() : null,
          quizJson: dto.quizQuestions?.length
            ? JSON.stringify({
                passPercent: 60,
                questions: dto.quizQuestions.map(({ question, ...q }) => ({
                  ...q,
                  type: 'choice',
                  prompt: question,
                })),
              })
            : '',
          courseTags: {
            create: (dto.tagIds ?? []).map((tagId) => ({ tagId })),
          },
          lessons: {
            create: dto.chapters.map((c, order) => ({
              title: c.title,
              description: c.description,
              content: c.content,
              minReadMinutes: c.minReadMinutes ?? 0,
              glossaryJson: json(c.glossaryJson ?? []),
              order,
              contentHash: contentSnapshot(c).hash,
            })),
          },
        },
      });
      await createLegacyDefaultHomeworkAssignment(db, course);
      await db.aiUsageLog.updateMany({
        where: { id: { in: ids }, userId: actorId, courseId: null },
        data: { courseId: course.id },
      });
      return {
        id: course.id,
        title: course.title,
        status,
        chapterCount: dto.chapters.length,
        questionCount: dto.quizQuestions?.length ?? 0,
      };
    });
  }
}
