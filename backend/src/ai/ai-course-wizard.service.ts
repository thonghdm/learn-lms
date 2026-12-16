import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { createLegacyDefaultHomeworkAssignment } from '../homework/homework-default';
import { RbacService } from '../rbac/rbac.service';
import {
  assertOnlineChapterContentReady,
  assertSafeCourseUrl,
  requireAcademicCourseActor,
} from '../courses/academic-course-lifecycle';
import { MediaFilesService } from '../admin/media/media-files.service';
import { finalizeTemporaryMediaAssets } from '../admin/media/media-finalization.helper';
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
      where: {
        id: { in: dto.mediaAssetIds ?? [] },
        category: 'MEDIA',
        ownerCourseId: null,
      },
    });
    if (assets.length !== (dto.mediaAssetIds?.length ?? 0))
      throw new NotFoundException('Media asset not found');
    for (const asset of assets) {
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
    const title = dto.title.trim();
    if (!title || title.length > 200) {
      throw new BadRequestException('Course title must be 1..200 characters');
    }
    assertSafeCourseUrl(dto.imageUrl, 'image');
    const rawCode = dto.code?.trim().toUpperCase();
    const code = rawCode ? rawCode : null;
    const status = dto.status ?? 'DRAFT';
    if (status !== 'PUBLISHED' && dto.isPublic === true) {
      throw new BadRequestException({
        code: 'COURSE_PUBLIC_REQUIRES_PUBLISHED',
        message:
          'Only published courses can be publicly visible in the catalog.',
      });
    }
    if (status === 'PUBLISHED') {
      assertOnlineChapterContentReady(dto.chapters);
    }
    const isPublic = status === 'PUBLISHED' ? dto.isPublic === true : false;
    const mediaIds = new Set<string>();
    const scanMedia = (text: string | null | undefined) => {
      if (!text) return;
      const regex =
        /\/media\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
      for (const match of text.matchAll(regex)) {
        mediaIds.add(match[1]);
      }
    };
    scanMedia(dto.imageUrl);
    for (const ch of dto.chapters) scanMedia(ch.content);

    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'create');
      if (status === 'PUBLISHED') {
        await requireAcademicCourseActor(db, actorId, 'course', 'update');
      }
      if (mediaIds.size > 0) {
        const validCount = await db.mediaAsset.count({
          where: {
            id: { in: [...mediaIds] },
            category: 'MEDIA',
            ownerCourseId: null,
          },
        });
        if (validCount !== mediaIds.size) {
          throw new BadRequestException('Invalid or unauthorized media IDs');
        }
        await finalizeTemporaryMediaAssets(db, actorId, {
          ids: [...mediaIds],
        });
      }
      await validateTags(db, dto.tagIds);
      const targetInstructorId = dto.instructorId || actorId;
      const instructor = await db.user.findUnique({
        where: { id: targetInstructorId },
        select: {
          id: true,
          active: true,
          memberships: {
            where: { organizationId: 'default-academic', active: true },
            select: { id: true },
          },
        },
      });
      if (!instructor || !instructor.active || !instructor.memberships.length) {
        throw new BadRequestException('Invalid instructorId');
      }
      if (code) {
        const dup = await db.course.findUnique({
          where: { code },
          select: { id: true },
        });
        if (dup) {
          throw new ConflictException(
            `Course code "${code}" is already in use.`,
          );
        }
      }
      const ids = dto.usageLogIds ?? [];
      if (
        (await db.aiUsageLog.count({
          where: { id: { in: ids }, userId: actorId, courseId: null },
        })) !== ids.length
      )
        throw new BadRequestException('Invalid or already linked usageLogIds');
      const course = await db.course.create({
        data: {
          title,
          code,
          description: dto.description.trim(),
          imageUrl: dto.imageUrl?.trim() || null,
          price: dto.price ?? 0,
          authorId: targetInstructorId,
          organizationId: 'default-academic',
          creationMethod: 'AI',
          deliveryMode: 'ONLINE',
          primaryLanguage: dto.primaryLanguage ?? 'vi',
          enrollmentMode: dto.enrollmentMode ?? 'PUBLIC',
          requireAttendanceForCompletion: false,
          status,
          isPublic,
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
              title: c.title.trim(),
              description: c.description?.trim() ?? '',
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
        isPublic,
        chapterCount: dto.chapters.length,
        questionCount: dto.quizQuestions?.length ?? 0,
      };
    });
  }
}
