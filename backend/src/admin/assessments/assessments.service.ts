import { resultUsers } from './result-scope';
import { lockTransactionKey } from '../../prisma/transaction-lock';
import { publishAssessmentVersionInTx } from './assessment-snapshot.helper';
import {
  assertAssessmentsUnprotected,
  checkPassScore,
  isAssessmentProtected,
  lockAssessmentStructures,
  requireAssessment,
  validateAssessmentConfig,
} from './assessment.helpers';
import {
  attemptQuota,
  academicAssessment,
  expiredTimedAttempts,
} from '../../learner/assessment-policy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditScope, Prisma } from '@prisma/client';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import {
  academic,
  json,
  pagination,
  requireCourseSession,
} from '../courses/course-builder.helpers';
import {
  assertCourseStructureEditable,
  lockAcademicCourse,
} from '../../courses/academic-course-lifecycle';
import {
  AssessmentsQueryDto,
  AssessmentQuestionsDto,
  CourseLinkDto,
  CreateAssessmentDto,
  GrantAssessmentAttemptsDto,
  UpdateAssessmentDto,
} from './assessment.dto';
import { AssessmentAssignmentsService } from './assessment-assignments.service';
import { hasFilter, questionInclude, questionView } from './question.helpers';

const courseLinkInclude = {
  course: { select: { id: true, title: true } },
  chapter: { select: { id: true, title: true } },
  session: { select: { id: true, title: true } },
} as const;
const assessmentOrder = [
  { createdAt: 'desc' },
  { id: 'asc' },
] satisfies Prisma.AssessmentOrderByWithRelationInput[];
@Injectable()
export class AssessmentsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly assignments: AssessmentAssignmentsService,
    private readonly audit: AuditService,
  ) {}
  async courseOptions() {
    return this.db.course.findMany({
      where: { organizationId: academic },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        title: true,
        deliveryMode: true,
        offlineSessions: {
          where: { status: { not: 'CANCELLED' } },
          orderBy: [
            { displayOrder: 'asc' },
            { startsAt: 'asc' },
            { id: 'asc' },
          ],
          select: { id: true, title: true },
        },
        lessons: {
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
          select: { id: true, title: true, order: true },
        },
      },
    });
  }
  async list(query: AssessmentsQueryDto, actorId: string) {
    const { page, pageSize, status, visibility, language } = query,
      search = query.search?.trim();
    const where: Prisma.AssessmentWhereInput = {
      ...academicAssessment,
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(visibility && visibility !== 'ALL' ? { visibility } : {}),
      ...(hasFilter(language) ? { language } : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.assessment.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: assessmentOrder,
        include: {
          _count: { select: { questions: true } },
          courseLinks: {
            where: { course: { organizationId: academic } },
            include: courseLinkInclude,
            orderBy: [{ order: 'asc' }, { id: 'asc' }],
          },
        },
      }),
      this.db.assessment.count({ where }),
    ]);
    const assessmentIds = items.map((a) => a.id);
    const [sums, assignmentCounts] = await Promise.all([
      assessmentIds.length
        ? this.db.assessmentQuestion.groupBy({
            by: ['assessmentId'],
            where: { assessmentId: { in: assessmentIds } },
            _sum: { points: true },
          })
        : Promise.resolve([]),
      this.assignments.countByAssessment(assessmentIds, actorId),
    ]);
    const totals = new Map(sums.map((s) => [s.assessmentId, s._sum.points]));
    return {
      items: items.map(({ _count, courseLinks, ...a }) => ({
        ...a,
        questionCount: _count.questions,
        totalPoints: totals.get(a.id) ?? 0,
        linkedCourseCount: new Set(courseLinks.map((l) => l.courseId)).size,
        courseLinks,
        assignmentCount: assignmentCounts.get(a.id) ?? 0,
      })),
      pagination: pagination(page, pageSize, total),
    };
  }
  async detail(id: string, actorId: string) {
    const assessment = await this.db.assessment.findFirst({
      where: { id, ...academicAssessment },
      include: {
        questions: {
          orderBy: [{ order: 'asc' }, { questionId: 'asc' }],
          include: { question: { include: questionInclude } },
        },
        courseLinks: {
          where: { course: { organizationId: academic } },
          include: courseLinkInclude,
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    const { questions, courseLinks, ...fields } = assessment;
    let assignments: Awaited<ReturnType<AssessmentAssignmentsService['list']>> =
      [];
    try {
      assignments = await this.assignments.list(id, actorId);
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
    }
    const protectedFromMaterialEdit = await isAssessmentProtected(this.db, [
      id,
    ]);
    return {
      ...fields,
      protectedFromMaterialEdit,
      questions: questions.map((q) => ({
        ...q,
        question: questionView(q.question),
      })),
      courseLinks,
      assignments,
      questionCount: questions.length,
      totalPoints: questions.reduce((total, q) => total + q.points, 0),
      linkedCourseCount: new Set(courseLinks.map((l) => l.courseId)).size,
      assignmentCount: assignments.length,
    };
  }
  create(actorId: string, dto: CreateAssessmentDto) {
    validateAssessmentConfig(
      {
        status: dto.status ?? 'DRAFT',
        graded: dto.graded ?? true,
        passScore: dto.passScore ?? 60,
        timeLimitEnabled: dto.timeLimitEnabled ?? false,
        timeLimitMinutes: dto.timeLimitMinutes ?? null,
      },
      0,
      0,
    );
    return this.rbac.mutate((db) =>
      db.assessment.create({
        data: {
          ...dto,
          title: dto.title.trim(),
          availableFrom: dto.availableFrom ? new Date(dto.availableFrom) : null,
          createdById: actorId,
        },
      }),
    );
  }
  update(id: string, dto: UpdateAssessmentDto) {
    return this.rbac.mutate(async (db) => {
      await lockAssessmentStructures(db, [id]);
      const current = await requireAssessment(db, id);
      const materialChanged =
        (dto.passScore !== undefined && dto.passScore !== current.passScore) ||
        (dto.graded !== undefined && dto.graded !== current.graded) ||
        (dto.timeLimitEnabled !== undefined &&
          dto.timeLimitEnabled !== current.timeLimitEnabled) ||
        (dto.timeLimitMinutes !== undefined &&
          (dto.timeLimitMinutes ?? null) !==
            (current.timeLimitMinutes ?? null));
      const versionFieldChanged =
        materialChanged ||
        (dto.answerRevealRule !== undefined &&
          dto.answerRevealRule !== current.answerRevealRule) ||
        (dto.title !== undefined && dto.title.trim() !== current.title);
      const total = await db.assessmentQuestion.aggregate({
        where: { assessmentId: id },
        _count: { _all: true },
        _sum: { points: true },
      });
      validateAssessmentConfig(
        { ...current, ...dto },
        total._count._all,
        total._sum.points ?? 0,
      );
      const updated = await db.assessment.update({
        where: { id },
        data: {
          ...dto,
          title: dto.title?.trim(),
          ...(dto.availableFrom !== undefined
            ? {
                availableFrom: dto.availableFrom
                  ? new Date(dto.availableFrom)
                  : null,
              }
            : {}),
        },
      });
      if (
        updated.status === 'PUBLISHED' &&
        (current.status !== 'PUBLISHED' ||
          !updated.currentVersionId ||
          versionFieldChanged)
      ) {
        const version = await publishAssessmentVersionInTx(db, id);
        if (version) {
          return { ...updated, currentVersionId: version.id };
        }
      }
      return updated;
    });
  }
  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      await requireAssessment(db, id);
      await assertAssessmentsUnprotected(
        db,
        [id],
        'Assessment has attempts or active sessions',
      );
      await db.assessment.delete({ where: { id } });
      return { deleted: true };
    });
  }
  replaceQuestions(id: string, { items }: AssessmentQuestionsDto) {
    return this.rbac.mutate(async (db) => {
      await lockAssessmentStructures(db, [id]);
      const assessment = await requireAssessment(db, id);
      const existing = await db.assessmentQuestion.findMany({
        where: { assessmentId: id },
        orderBy: [{ order: 'asc' }, { questionId: 'asc' }],
        select: { questionId: true, points: true, order: true },
      });
      const changed =
        existing.length !== items.length ||
        items.some(
          (item, index) =>
            item.questionId !== existing[index]?.questionId ||
            item.points !== existing[index]?.points ||
            item.order !== existing[index]?.order,
        );
      const totalPoints = items.reduce((total, item) => total + item.points, 0);
      validateAssessmentConfig(assessment, items.length, totalPoints);
      if (
        (await db.question.count({
          where: { id: { in: items.map((item) => item.questionId) } },
        })) !== items.length
      )
        throw new BadRequestException('Invalid question IDs');
      await db.assessmentQuestion.deleteMany({ where: { assessmentId: id } });
      if (items.length)
        await db.assessmentQuestion.createMany({
          data: items.map((item) => ({ ...item, assessmentId: id })),
        });
      await db.assessment.update({
        where: { id },
        data: { updatedAt: new Date() },
      });
      if (
        assessment.status === 'PUBLISHED' &&
        (changed || !assessment.currentVersionId)
      ) {
        await publishAssessmentVersionInTx(db, id);
      }
      return { items, totalPoints };
    });
  }
  addCourseLink(id: string, dto: CourseLinkDto) {
    return this.rbac.mutate(async (db) => {
      await requireAssessment(db, id);
      const course = await lockAcademicCourse(db, dto.courseId);
      await assertCourseStructureEditable(db, course);
      if (dto.placement === 'SESSION') {
        if (!dto.sessionId)
          throw new BadRequestException(
            'sessionId is required for session placement',
          );
        await requireCourseSession(db, dto.courseId, dto.sessionId);
      } else if (dto.sessionId) {
        throw new BadRequestException(
          'sessionId is only valid for session placement',
        );
      }
      if (dto.placement === 'CHAPTER') {
        if (course.deliveryMode === 'OFFLINE')
          throw new BadRequestException(
            'Choose an offline session instead of a chapter',
          );
        if (!dto.chapterId)
          throw new BadRequestException(
            'chapterId is required for chapter placement',
          );
        if (
          !(await db.lesson.findFirst({
            where: { id: dto.chapterId, courseId: dto.courseId },
          }))
        )
          throw new NotFoundException('Chapter not found');
      } else if (dto.chapterId)
        throw new BadRequestException(
          'chapterId is only valid for chapter placement',
        );
      const where = {
        assessmentId: id,
        courseId: dto.courseId,
        placement: dto.placement,
        chapterId: dto.chapterId ?? null,
        sessionId: dto.sessionId ?? null,
      };
      if (await db.courseAssessmentLink.findFirst({ where }))
        throw new ConflictException(
          'Assessment already linked at this placement',
        );
      const last = await db.courseAssessmentLink.aggregate({
        where: {
          courseId: dto.courseId,
          placement: dto.placement,
          chapterId: dto.chapterId ?? null,
          sessionId: dto.sessionId ?? null,
        },
        _max: { order: true },
      });
      return db.courseAssessmentLink.create({
        data: { ...where, order: (last._max.order ?? -1) + 1 },
        include: courseLinkInclude,
      });
    });
  }
  removeCourseLink(id: string, linkId: string) {
    return this.rbac.mutate(async (db) => {
      const link = await db.courseAssessmentLink.findFirst({
        where: {
          id: linkId,
          assessmentId: id,
          course: { organizationId: academic },
        },
        select: { id: true, courseId: true },
      });
      if (!link) throw new NotFoundException('Course link not found');
      const course = await lockAcademicCourse(db, link.courseId);
      await assertCourseStructureEditable(db, course);
      await db.courseAssessmentLink.delete({ where: { id: link.id } });
      return { deleted: true };
    });
  }

  private async resultAssessment(db: Prisma.TransactionClient, id: string) {
    const assessment = await db.assessment.findFirst({
      where: { id, ...academicAssessment },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }

  async listLearnerAttempts(id: string, actorId: string, search?: string) {
    const assessment = await this.resultAssessment(this.db, id);
    const userScope = await resultUsers(this.db, actorId, 'view');
    const targets = await this.db.user.findMany({
      where: userScope,
      select: { id: true },
    });
    const where = { assessmentId: id, userId: { in: targets.map(t => t.id) } };
    const now = new Date();
    const [attempts, grants, timers] = await Promise.all([
      this.db.assessmentAttempt.findMany({
        where,
        orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          userId: true,
          score: true,
          maxScore: true,
          passed: true,
          submittedAt: true,
        },
      }),
      this.db.assessmentAttemptGrant.findMany({
        where,
        select: {
          userId: true,
          additionalAttemptsGranted: true,
          lastReason: true,
          lastGrantedAt: true,
        },
      }),
      this.db.assessmentTimer.findMany({
        where,
        select: { userId: true, expiredCount: true, expiresAt: true },
      }),
    ]);
    const expired = new Map(
      timers.map((t) => [t.userId, expiredTimedAttempts(t, now)]),
    );
    const userIds = Array.from(
      new Set([
        ...attempts.map((a) => a.userId),
        ...grants.map((g) => g.userId),
        ...timers.filter((t) => expired.get(t.userId)).map((t) => t.userId),
      ]),
    );
    const users = userIds.length
      ? await this.db.user.findMany({
          where: { ...userScope, id: { in: userIds } },
          select: {
            id: true,
            username: true,
            email: true,
            firstName: true,
            lastName: true,
          },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    const grantMap = new Map(grants.map((g) => [g.userId, g]));
    const attemptsByUser = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = attemptsByUser.get(attempt.userId) ?? [];
      list.push(attempt);
      attemptsByUser.set(attempt.userId, list);
    }

    const q = search?.trim().toLowerCase() ?? '';
    const rows = userIds
      .filter((id) => userMap.has(id))
      .map((userId) => {
        const user = userMap.get(userId);
        const list = attemptsByUser.get(userId) ?? [];
        const grant = grantMap.get(userId);
        const additionalAttemptsGranted = grant?.additionalAttemptsGranted ?? 0;
        const used = list.length + (expired.get(userId) ?? 0);
        const passed = list.some((a) => a.passed);
        const { maxAttempts, remainingAttempts } = attemptQuota(
          assessment.allowRetake, used, additionalAttemptsGranted,
        );
        const exhausted = !passed && remainingAttempts === 0;
        const bestAttempt = list.reduce<(typeof list)[number] | null>(
          (best, cur) => {
            const curPct = cur.maxScore > 0 ? cur.score / cur.maxScore : 1;
            const bestPct =
              best && best.maxScore > 0 ? best.score / best.maxScore : -1;
            return !best || curPct > bestPct ? cur : best;
          },
          null,
        );
        const bestPercent = bestAttempt
          ? bestAttempt.maxScore > 0
            ? Math.round((bestAttempt.score / bestAttempt.maxScore) * 1000) / 10
            : 100
          : null;

        return {
          userId,
          username: user?.username ?? userId,
          email: user?.email ?? '',
          firstName: user?.firstName ?? null,
          lastName: user?.lastName ?? null,
          attemptCount: list.length,
          passed,
          bestScore: bestAttempt?.score ?? null,
          bestPercent,
          lastSubmittedAt: list[0]?.submittedAt.toISOString() ?? null,
          additionalAttemptsGranted,
          maxAttempts,
          remainingAttempts,
          exhausted,
          lastReason: grant?.lastReason ?? null,
          lastGrantedAt: grant?.lastGrantedAt?.toISOString() ?? null,
          attempts: list.map((a) => ({
            id: a.id,
            score: a.score,
            maxScore: a.maxScore,
            percent:
              a.maxScore > 0
                ? Math.round((a.score / a.maxScore) * 1000) / 10
                : 100,
            passed: a.passed,
            submittedAt: a.submittedAt.toISOString(),
          })),
        };
      })
      .filter((row) => {
        if (!q) return true;
        const fullName = `${row.firstName ?? ''} ${row.lastName ?? ''}`.trim();
        return (
          row.username.toLowerCase().includes(q) ||
          row.email.toLowerCase().includes(q) ||
          fullName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.exhausted !== b.exhausted) return a.exhausted ? -1 : 1;
        return (b.lastSubmittedAt ?? '').localeCompare(a.lastSubmittedAt ?? '');
      });

    return {
      assessment: {
        id: assessment.id,
        title: assessment.title,
        allowRetake: assessment.allowRetake,
        passScore: assessment.passScore,
        graded: assessment.graded,
      },
      items: rows,
    };
  }

  async grantAdditionalAttempts(
    id: string,
    actorId: string,
    actorEmail: string | null,
    dto: GrantAssessmentAttemptsDto,
  ) {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException('Reason is required');
    }

    return this.db.$transaction(async (tx) => {
      await lockTransactionKey(tx, 'assessment-timer', dto.userId, id);
      const assessment = await this.resultAssessment(tx, id);
      const target = async () =>
        tx.user.findFirst({
          where: {
            id: dto.userId,
            ...(await resultUsers(tx, actorId, 'update')),
          },
          select: { id: true, username: true, email: true },
        });
      const user = await target();
      if (!user) throw new NotFoundException('User not found');

      const now = new Date();
      const grant = await tx.assessmentAttemptGrant.upsert({
        where: {
          assessmentId_userId: { assessmentId: id, userId: dto.userId },
        },
        create: {
          assessmentId: id,
          userId: dto.userId,
          additionalAttemptsGranted: dto.additionalAttempts,
          lastReason: reason,
          lastGrantedById: actorId,
          lastGrantedAt: now,
        },
        update: {
          additionalAttemptsGranted: { increment: dto.additionalAttempts },
          lastReason: reason,
          lastGrantedById: actorId,
          lastGrantedAt: now,
        },
      });

      const attemptCount = await tx.assessmentAttempt.count({
        where: { assessmentId: id, userId: dto.userId },
      });

      await this.audit.recordInTransaction(tx, {
        actorId,
        actorEmail,
        action: 'ASSESSMENT.ADDITIONAL_ATTEMPTS_GRANTED',
        resourceType: 'AssessmentAttemptGrant',
        resourceId: grant.id,
        resourceName: assessment.title,
        auditScope: AuditScope.ACADEMIC,
        organizationId: 'default-academic',
        metadataJson: json({
          assessmentId: id,
          targetUserId: user.id,
          targetUsername: user.username,
          additionalAttemptsAdded: dto.additionalAttempts,
          totalAdditionalAttemptsGranted: grant.additionalAttemptsGranted,
          existingAttemptCount: attemptCount,
          reason,
        }),
      });

      const timer = await tx.assessmentTimer.findUnique({
        where: { assessmentId_userId: { assessmentId: id, userId: user.id } },
      });
      if (!(await target())) throw new NotFoundException('User not found');
      const used = attemptCount + expiredTimedAttempts(timer, new Date());
      const { maxAttempts, remainingAttempts } = attemptQuota(
        assessment.allowRetake, used, grant.additionalAttemptsGranted,
      );

      return {
        id: grant.id,
        assessmentId: id,
        userId: user.id,
        additionalAttemptsGranted: grant.additionalAttemptsGranted,
        attemptCount,
        maxAttempts,
        remainingAttempts,
        lastReason: grant.lastReason,
        lastGrantedAt: grant.lastGrantedAt?.toISOString() ?? null,
      };
    });
  }
}
