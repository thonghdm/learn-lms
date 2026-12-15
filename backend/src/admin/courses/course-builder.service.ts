import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, isAdmin, RbacService } from '../../rbac/rbac.service';
import { serializeAsset } from '../media/media.service';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import { courseDisplayOrder } from '../../courses/course-display-order';
import {
  assertCourseStructureEditable,
  deleteAcademicLessonSafe,
  lockAcademicCourse,
  requireAcademicCourseActor,
} from '../../courses/academic-course-lifecycle';
import {
  academic,
  academicCourse,
  contentSnapshot,
  json,
  requireCourseSession,
} from './course-builder.helpers';
import {
  AssessmentLinksReorderDto,
  CreateChapterDto,
  UpdateAssessmentLinkDto,
  UpdateChapterDto,
} from './course-builder.dto';
@Injectable()
export class CourseBuilderService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async detail(id: string) {
    const course = await academicCourse(this.db, id);
    const [lessons, offlineSessions] = await Promise.all([
      this.db.lesson.findMany({
        where: { courseId: id },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
      }),
      course.deliveryMode === 'OFFLINE'
        ? this.db.offlineSession.findMany({
            where: { courseId: id },
            select: { id: true, title: true, status: true },
            orderBy: [
              { displayOrder: 'asc' },
              { startsAt: 'asc' },
              { createdAt: 'asc' },
              { id: 'asc' },
            ],
          })
        : [],
    ]);
    const ids = lessons
      .flatMap((l) => [
        l.primaryMediaId,
        ...(Array.isArray(l.attachmentMediaIds) ? l.attachmentMediaIds : []),
      ])
      .filter((v): v is string => typeof v === 'string');
    const assets = await this.db.mediaAsset.findMany({
      where: { id: { in: ids } },
    });
    const media = new Map(assets.map((a) => [a.id, serializeAsset(a, true)]));
    return {
      offlineSessions,
      lessons: lessons.map((l) => ({
        ...l,
        primaryMedia: l.primaryMediaId
          ? (media.get(l.primaryMediaId) ?? null)
          : null,
        attachments: (Array.isArray(l.attachmentMediaIds)
          ? l.attachmentMediaIds
          : []
        )
          .map((id) => media.get(String(id)))
          .filter(Boolean),
      })),
      unvectorizedCount: lessons.filter(
        (l) => !l.vectorizedAt || l.contentHash !== contentSnapshot(l).hash,
      ).length,
    };
  }
  learnerOrder(actorId: string, ids: string[]) {
    if (!ids.length) return { orderedIds: ids };
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db);
      const member = await db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: academic,
            userId: actorId,
          },
        },
        select: { active: true },
      });
      if (!actor.active || !member?.active || !isAdmin(actor)) {
        throw new ForbiddenException('System Admin required');
      }
      const courses = await db.course.findMany({
        where: { organizationId: academic },
        orderBy: courseDisplayOrder,
        select: { id: true, learnerDisplayOrder: true },
      });
      const requested = new Set(ids);
      if (courses.filter(({ id }) => requested.has(id)).length !== ids.length)
        throw new NotFoundException('Course not found');
      const orderedIds = [
        ...ids,
        ...courses.filter(({ id }) => !requested.has(id)).map(({ id }) => id),
      ];
      const existingOrder = new Map(
        courses.map(({ id, learnerDisplayOrder }) => [id, learnerDisplayOrder]),
      );
      for (const [order, id] of orderedIds.entries()) {
        if (existingOrder.get(id) === order) continue;
        await db.course.update({
          where: { id },
          data: { learnerDisplayOrder: order },
        });
      }
      return { orderedIds };
    });
  }
  private async media(db: Db, courseId: string, dto: UpdateChapterDto) {
    const urlIds: string[] = [];
    const regex =
      /\/media\/assets\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;
    for (const text of [dto.videoUrl, dto.content]) {
      if (!text) continue;
      for (const match of text.matchAll(regex)) {
        urlIds.push(match[1]);
      }
    }
    const ids = [
      ...new Set(
        [dto.primaryMediaId, ...(dto.attachmentMediaIds ?? []), ...urlIds].filter(
          (id): id is string => typeof id === 'string',
        ),
      ),
    ];
    if (!ids.length) return [];
    const assets = await db.mediaAsset.findMany({
      where: {
        id: { in: ids },
        category: 'MEDIA',
        OR: [{ ownerCourseId: null }, { ownerCourseId: courseId }],
      },
      select: {
        id: true,
        ownerCourseId: true,
      },
    });
    if (assets.length !== ids.length)
      throw new BadRequestException('Invalid or unauthorized media IDs');
    return assets;
  }
  create(actorId: string, id: string, dto: CreateChapterDto) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const course = await lockAcademicCourse(db, id);
      await assertCourseStructureEditable(db, course);
      await this.media(db, id, dto);
      await finalizeTemporaryMediaAssets(db, actorId, {
        ids: [dto.primaryMediaId, ...(dto.attachmentMediaIds ?? [])],
        texts: [dto.content, dto.videoUrl],
      });
      const last = await db.lesson.aggregate({
        where: { courseId: id },
        _max: { order: true },
      });
      return db.lesson.create({
        data: {
          ...dto,
          ...(dto.videoUrl !== undefined
            ? { videoUrl: dto.videoUrl?.trim() || null }
            : {}),
          glossaryJson:
            dto.glossaryJson === undefined ? undefined : json(dto.glossaryJson),
          courseId: id,
          order: dto.order ?? (last._max.order ?? -1) + 1,
          contentHash: contentSnapshot(dto).hash,
        },
      });
    });
  }
  update(
    actorId: string,
    id: string,
    chapterId: string,
    dto: UpdateChapterDto,
  ) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const course = await lockAcademicCourse(db, id);
      const chapter = await db.lesson.findFirst({
        where: { id: chapterId, courseId: id },
      });
      if (!chapter) throw new NotFoundException('Chapter not found');
      const normalizedVideoUrl =
        dto.videoUrl !== undefined ? dto.videoUrl?.trim() || null : undefined;
      const substantiveChanged =
        (dto.content !== undefined && dto.content !== chapter.content) ||
        (normalizedVideoUrl !== undefined &&
          normalizedVideoUrl !== chapter.videoUrl) ||
        (dto.primaryMediaId !== undefined &&
          dto.primaryMediaId !== chapter.primaryMediaId) ||
        (dto.attachmentMediaIds !== undefined &&
          JSON.stringify(dto.attachmentMediaIds) !==
            JSON.stringify(chapter.attachmentMediaIds)) ||
        (dto.minReadMinutes !== undefined &&
          dto.minReadMinutes !== chapter.minReadMinutes) ||
        (dto.videoCompletionPercent !== undefined &&
          dto.videoCompletionPercent !== chapter.videoCompletionPercent) ||
        (dto.videoDurationSeconds !== undefined &&
          dto.videoDurationSeconds !== chapter.videoDurationSeconds) ||
        (dto.order !== undefined && dto.order !== chapter.order) ||
        (dto.glossaryJson !== undefined &&
          JSON.stringify(dto.glossaryJson) !==
            JSON.stringify(chapter.glossaryJson));
      if (substantiveChanged) {
        await assertCourseStructureEditable(db, course);
      }
      await this.media(db, id, dto);
      await finalizeTemporaryMediaAssets(db, actorId, {
        ids: [dto.primaryMediaId, ...(dto.attachmentMediaIds ?? [])],
        texts: [dto.content, dto.videoUrl],
      });
      const hash = contentSnapshot({ ...chapter, ...dto }).hash;
      return db.lesson.update({
        where: { id: chapterId },
        data: {
          ...dto,
          ...(dto.videoUrl !== undefined
            ? { videoUrl: normalizedVideoUrl }
            : {}),
          glossaryJson:
            dto.glossaryJson === undefined ? undefined : json(dto.glossaryJson),
          contentHash: hash,
          ...(hash !== chapter.contentHash ? { vectorizedAt: null } : {}),
        },
      });
    });
  }
  remove(actorId: string, id: string, chapterId: string) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      await deleteAcademicLessonSafe(db, id, chapterId);
      return { deleted: true };
    });
  }
  reorder(actorId: string, id: string, ids: string[]) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'course', 'update');
      const course = await lockAcademicCourse(db, id);
      const chapters = await db.lesson.findMany({
        where: { courseId: id },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (
        new Set(ids).size !== ids.length ||
        chapters.length !== ids.length ||
        chapters.some((c) => !ids.includes(c.id))
      )
        throw new BadRequestException('Supply every chapter exactly once');
      if (chapters.some((c, index) => c.id !== ids[index])) {
        await assertCourseStructureEditable(db, course);
      }
      for (const [order, chapterId] of ids.entries())
        await db.lesson.update({ where: { id: chapterId }, data: { order } });
      return { orderedIds: ids };
    });
  }
  analyzeContent(id: string, userId: string) {
    return this.rbac.mutate(async (db) => {
      await academicCourse(db, id);
      const chapters = await db.lesson.findMany({ where: { courseId: id } });
      let analyzedCount = 0,
        chars = 0;
      const now = new Date();
      for (const chapter of chapters) {
        const snapshot = contentSnapshot(chapter);
        if (chapter.vectorizedAt && chapter.contentHash === snapshot.hash)
          continue;
        await db.lesson.update({
          where: { id: chapter.id },
          data: { contentHash: snapshot.hash, vectorizedAt: now },
        });
        analyzedCount++;
        chars += snapshot.text.length;
      }
      const totalTokens = Math.ceil(chars / 4),
        points = totalTokens / 10000;
      if (analyzedCount)
        await db.aiUsageLog.create({
          data: {
            courseId: id,
            userId,
            feature: 'VECTORIZE',
            model: 'local-content-snapshot-v1',
            promptTokens: totalTokens,
            totalTokens,
            points,
          },
        });
      return {
        analyzedCount,
        estimatedTokens: totalTokens,
        estimatedPoints: points,
      };
    });
  }
  async usage(id: string) {
    await academicCourse(this.db, id);
    const logs = await this.db.aiUsageLog.findMany({
      where: { courseId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    const byFeature: Record<
      string,
      { totalTokens: number; totalPoints: number }
    > = {};
    for (const log of logs) {
      const sum = (byFeature[log.feature] ??= {
        totalTokens: 0,
        totalPoints: 0,
      });
      sum.totalTokens += log.totalTokens;
      sum.totalPoints += log.points;
    }
    return {
      totalTokens: logs.reduce((n, l) => n + l.totalTokens, 0),
      totalPoints: logs.reduce((n, l) => n + l.points, 0),
      byFeature,
      logs,
    };
  }

  async assessmentLinks(id: string) {
    await academicCourse(this.db, id);
    const links = await this.db.courseAssessmentLink.findMany({
      where: { courseId: id },
      include: {
        assessment: {
          select: {
            id: true,
            title: true,
            status: true,
            availableFrom: true,
            visibility: true,
            graded: true,
            passScore: true,
            timeLimitEnabled: true,
            timeLimitMinutes: true,
            allowRetake: true,
            _count: { select: { questions: true } },
          },
        },
      },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    });
    const assessmentIds = [...new Set(links.map((link) => link.assessmentId))];
    const sums = assessmentIds.length
      ? await this.db.assessmentQuestion.groupBy({
          by: ['assessmentId'],
          where: { assessmentId: { in: assessmentIds } },
          _sum: { points: true },
        })
      : [];
    const totals = new Map(
      sums.map((sum) => [sum.assessmentId, sum._sum.points ?? 0]),
    );
    const placementOrder = {
      PRE_COURSE: 0,
      CHAPTER: 1,
      SESSION: 1,
      POST_COURSE: 2,
    } as const;
    const sorted = [...links].sort(
      (left, right) =>
        placementOrder[left.placement] - placementOrder[right.placement] ||
        left.order - right.order ||
        left.id.localeCompare(right.id),
    );
    return {
      links: sorted.map(({ assessment, ...link }) => ({
        ...link,
        assessment: {
          ...assessment,
          questionCount: assessment._count.questions,
          totalPoints: totals.get(assessment.id) ?? 0,
          _count: undefined,
        },
      })),
      counts: {
        total: links.length,
        preCourse: links.filter((link) => link.placement === 'PRE_COURSE')
          .length,
        chapter: links.filter((link) => link.placement === 'CHAPTER').length,
        session: links.filter((link) => link.placement === 'SESSION').length,
        postCourse: links.filter((link) => link.placement === 'POST_COURSE')
          .length,
      },
    };
  }

  reorderAssessmentLinks(
    actorId: string,
    id: string,
    dto: AssessmentLinksReorderDto,
  ) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'quiz', 'update');
      const course = await lockAcademicCourse(db, id);
      const chapterId =
        dto.placement === 'CHAPTER' ? (dto.chapterId ?? null) : null;
      const sessionId =
        dto.placement === 'SESSION' ? (dto.sessionId ?? null) : null;
      if (dto.placement === 'SESSION' && !sessionId)
        throw new BadRequestException(
          'sessionId is required for session placement',
        );
      if (sessionId) await requireCourseSession(db, id, sessionId);
      if (dto.placement === 'CHAPTER' && !chapterId)
        throw new BadRequestException(
          'chapterId is required for chapter placement',
        );
      if (chapterId) {
        const chapter = await db.lesson.findFirst({
          where: { id: chapterId, courseId: id },
          select: { id: true },
        });
        if (!chapter) throw new NotFoundException('Chapter not found');
      }
      const current = await db.courseAssessmentLink.findMany({
        where: { courseId: id, placement: dto.placement, chapterId, sessionId },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      const expected = new Set(current.map((link) => link.id));
      if (
        current.length !== dto.orderedLinkIds.length ||
        dto.orderedLinkIds.some((linkId) => !expected.has(linkId))
      )
        throw new BadRequestException(
          'Supply every assessment link exactly once',
        );
      if (current.some((link, index) => link.id !== dto.orderedLinkIds[index])) {
        await assertCourseStructureEditable(db, course);
      }
      for (const [order, linkId] of dto.orderedLinkIds.entries())
        await db.courseAssessmentLink.update({
          where: { id: linkId },
          data: { order },
        });
      return { orderedLinkIds: dto.orderedLinkIds };
    });
  }

  updateAssessmentLink(
    actorId: string,
    id: string,
    linkId: string,
    dto: UpdateAssessmentLinkDto,
  ) {
    return this.rbac.mutate(async (db) => {
      await requireAcademicCourseActor(db, actorId, 'quiz', 'update');
      const course = await lockAcademicCourse(db, id);
      const existing = await db.courseAssessmentLink.findFirst({
        where: { id: linkId, courseId: id },
        select: { id: true, requiredForCompletion: true },
      });
      if (!existing) throw new NotFoundException('Assessment link not found');
      if (dto.requiredForCompletion !== existing.requiredForCompletion) {
        await assertCourseStructureEditable(db, course);
      }
      return db.courseAssessmentLink.update({
        where: { id: linkId },
        data: { requiredForCompletion: dto.requiredForCompletion },
        select: { id: true, requiredForCompletion: true },
      });
    });
  }
}
