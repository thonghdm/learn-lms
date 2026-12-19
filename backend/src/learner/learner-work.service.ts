import { activeAcademicUser } from '../team-center/team-scope.service';
import { publishAssessmentVersionInTx } from '../admin/assessments/assessment-snapshot.helper';
import {
  accessibleAssessmentIds,
  academicAssessment,
  assessmentEligibility,
  expiredTimedAttempts,
  validateExamAnswers,
} from './assessment-policy';
import {
  buildOrgUnitAncestorIds,
  isAssessmentSessionActive,
  isAssessmentTargetMatch,
  projectAssessmentDetail,
  projectAssessmentListEntry,
  projectLegacyAttemptReview,
  resolveAssessmentDueAt,
} from './assessment-visibility-policy';
import {
  projectAttemptReview,
  scoreAssessmentAttempt,
} from './assessment-grading';
import {
  pendingSubmissionIds,
  submissionPolicy,
} from '../homework/submission-policy';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  lockTransactionKey,
  lockTransactionKeyShared,
} from '../prisma/transaction-lock';
import { paginateArray } from '../common/pagination';
import { CourseCompletionService } from '../progress/course-completion.service';
import {
  getCourseLocks,
  assertCoursePrerequisitesMet,
  assertPostCoursePrerequisitesMet,
} from '../progress/course-gate.util';
import type {
  LearnerAssessmentsQueryDto,
  LearnerHomeworkQueryDto,
  SubmitAssessmentDto,
} from './learner-work.dto';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

@Injectable()
export class LearnerWorkService {
  constructor(
    private readonly db: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  async listAssessments(userId: string, query: LearnerAssessmentsQueryDto) {
    const [learner, orgUnits, enrollments] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId, ...activeAcademicUser },
        select: {
          orgUnitId: true,
          userRoles: { select: { roleId: true } },
        },
      }),
      this.db.orgUnit.findMany({ select: { id: true, parentId: true } }),
      this.db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            status: 'PUBLISHED',
          },
        },
        select: { courseId: true },
      }),
    ]);

    if (!learner)
      throw new ForbiddenException('Active academic membership required');
    const courseIds = enrollments.map((e) => e.courseId);
    const roleIds = learner?.userRoles.map((r) => r.roleId) ?? [];
    const ancestorIds = buildOrgUnitAncestorIds(
      learner?.orgUnitId ?? null,
      new Map(orgUnits.map((u) => [u.id, u])),
    );

    const [assignments, linkedRows, attempts, grants, timers] =
      await Promise.all([
        this.db.assessmentAssignment.findMany({
          where: { assessment: { ...academicAssessment, status: 'PUBLISHED' } },
          select: {
            dueAt: true,
            orgUnitIds: true,
            roleIds: true,
            userIds: true,
            assessment: {
              select: {
                id: true,
                title: true,
                availableFrom: true,
                passScore: true,
                graded: true,
                allowRetake: true,
                timeLimitEnabled: true,
                timeLimitMinutes: true,
                _count: { select: { questions: true } },
                questions: { select: { points: true } },
                courseLinks: {
                  where: {
                    course: {
                      organizationId: ACADEMIC_ORGANIZATION_ID,
                      status: 'PUBLISHED',
                    },
                  },
                  select: {
                    courseId: true,
                    placement: true,
                    course: { select: { title: true } },
                    chapter: { select: { id: true, title: true, order: true } },
                    session: { select: { title: true } },
                  },
                },
              },
            },
          },
        }),
        courseIds.length > 0
          ? this.db.courseAssessmentLink.findMany({
              where: {
                courseId: { in: courseIds },
                assessment: { ...academicAssessment, status: 'PUBLISHED' },
              },
              select: {
                courseId: true,
                placement: true,
                course: { select: { title: true } },
                chapter: { select: { id: true, title: true, order: true } },
                session: { select: { title: true } },
                assessment: {
                  select: {
                    id: true,
                    title: true,
                    availableFrom: true,
                    passScore: true,
                    graded: true,
                    visibility: true,
                    allowRetake: true,
                    timeLimitEnabled: true,
                    timeLimitMinutes: true,
                    _count: { select: { questions: true } },
                    questions: { select: { points: true } },
                  },
                },
              },
            })
          : Promise.resolve([]),
        this.db.assessmentAttempt.findMany({
          where: { userId },
          select: {
            assessmentId: true,
            score: true,
            maxScore: true,
            passed: true,
            submittedAt: true,
          },
          orderBy: { submittedAt: 'desc' },
        }),
        this.db.assessmentAttemptGrant.findMany({
          where: { userId },
          select: { assessmentId: true, additionalAttemptsGranted: true },
        }),
        this.db.assessmentTimer.findMany({
          where: { userId },
          select: { assessmentId: true, expiresAt: true, expiredCount: true },
        }),
      ]);

    const accessible = accessibleAssessmentIds(
      linkedRows,
      await getCourseLocks(this.db, userId, courseIds),
    );
    const grantMap = new Map(
      grants.map((g) => [g.assessmentId, g.additionalAttemptsGranted]),
    );

    const attemptMap = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = attemptMap.get(attempt.assessmentId) ?? [];
      list.push(attempt);
      attemptMap.set(attempt.assessmentId, list);
    }

    type AssessmentEntry = {
      assessment: {
        id: string;
        title: string;
        availableFrom: Date | null;
        passScore: number;
        graded: boolean;
        allowRetake: boolean;
        timeLimitEnabled: boolean;
        timeLimitMinutes: number | null;
        _count: { questions: number };
        questions: { points: number }[];
      };
      courseId: string | null;
      courseTitle: string | null;
      chapterTitle: string | null;
      sessionTitle: string | null;
      chapterOrder: number | null;
      placement: string | null;
      dueAt: Date | null;
    };

    const merged = new Map<string, AssessmentEntry>();
    const add = (entry: AssessmentEntry) => {
      const existing = merged.get(entry.assessment.id);
      if (!existing) {
        merged.set(entry.assessment.id, entry);
        return;
      }
      const nextDueAt =
        entry.dueAt && (!existing.dueAt || entry.dueAt < existing.dueAt)
          ? entry.dueAt
          : existing.dueAt;
      merged.set(entry.assessment.id, {
        assessment: entry.assessment,
        courseId: existing.courseId ?? entry.courseId,
        courseTitle: existing.courseTitle ?? entry.courseTitle,
        chapterTitle: existing.chapterTitle ?? entry.chapterTitle,
        sessionTitle: existing.sessionTitle ?? entry.sessionTitle,
        chapterOrder: existing.chapterOrder ?? entry.chapterOrder,
        placement: existing.placement ?? entry.placement,
        dueAt: nextDueAt,
      });
    };

    for (const row of linkedRows) {
      add({
        assessment: row.assessment,
        courseId: row.courseId,
        courseTitle: row.course.title,
        chapterTitle: row.chapter?.title ?? null,
        sessionTitle: row.session?.title ?? null,
        chapterOrder: row.chapter?.order ?? null,
        placement: row.placement,
        dueAt: null,
      });
    }

    for (const assignment of assignments) {
      if (!isAssessmentTargetMatch(assignment, userId, roleIds, ancestorIds)) {
        continue;
      }
      accessible.add(assignment.assessment.id);
      const enrolledLinks = assignment.assessment.courseLinks.filter((l) =>
        courseIds.includes(l.courseId),
      );
      if (enrolledLinks.length > 0) {
        for (const link of enrolledLinks) {
          add({
            assessment: assignment.assessment,
            courseId: link.courseId,
            courseTitle: link.course.title,
            chapterTitle: link.chapter?.title ?? null,
            sessionTitle: link.session?.title ?? null,
            chapterOrder: link.chapter?.order ?? null,
            placement: link.placement,
            dueAt: assignment.dueAt,
          });
        }
      } else {
        add({
          assessment: assignment.assessment,
          courseId: null,
          courseTitle: null,
          chapterTitle: null,
          sessionTitle: null,
          chapterOrder: null,
          placement: null,
          dueAt: assignment.dueAt,
        });
      }
    }

    const now = new Date();
    const expiredByAssessment = new Map(
      timers.map((timer) => [
        timer.assessmentId,
        expiredTimedAttempts(timer, now),
      ]),
    );
    const mapped = [...merged.values()]
      .map((entry) =>
        projectAssessmentListEntry(
          entry,
          attemptMap.get(entry.assessment.id) ?? [],
          expiredByAssessment.get(entry.assessment.id) ?? 0,
          grantMap.get(entry.assessment.id) ?? 0,
          accessible.has(entry.assessment.id),
          now,
        ),
      )
      .sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        if (!a.dueAt && !b.dueAt) return a.title.localeCompare(b.title);
        if (!a.dueAt) return 1;
        if (!b.dueAt) return -1;
        return a.dueAt.localeCompare(b.dueAt);
      });

    const q = (query.q ?? '').trim().toLowerCase();
    const searched = q
      ? mapped.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            (item.courseTitle?.toLowerCase().includes(q) ?? false),
        )
      : mapped;

    const counts = {
      ALL: searched.length,
      NOT_STARTED: searched.filter((i) => i.status === 'NOT_STARTED').length,
      SCHEDULED: searched.filter((i) => i.status === 'SCHEDULED').length,
      PASSED: searched.filter((i) => i.status === 'PASSED').length,
      FAILED: searched.filter((i) => i.status === 'FAILED').length,
      OVERDUE: searched.filter((i) => i.status === 'OVERDUE').length,
    };

    const statusFilter =
      query.status && query.status !== 'ALL' ? query.status : null;
    const filtered = statusFilter
      ? searched.filter((i) => i.status === statusFilter)
      : searched;

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });
    return { items, pagination, counts };
  }

  async listHomework(userId: string, query: LearnerHomeworkQueryDto) {
    const enrollments = await this.db.enrollment.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        user: {
          active: true,
          memberships: {
            some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
          },
        },
        course: {
          organizationId: ACADEMIC_ORGANIZATION_ID,
          status: 'PUBLISHED',
          homeworkEnabled: true,
        },
      },
      select: { courseId: true },
    });
    const courseIds = enrollments.map((e) => e.courseId);

    const assignments =
      courseIds.length > 0
        ? await this.db.homeworkAssignment.findMany({
            where: {
              courseId: { in: courseIds },
              status: 'PUBLISHED',
            },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
            select: {
              id: true,
              courseId: true,
              title: true,
              availableFrom: true,
              dueAt: true,
              requiredForCompletion: true,
              maxAttempts: true,
              allowResubmitBeforeReview: true,
              course: { select: { title: true } },
              lesson: { select: { id: true, title: true, order: true } },
              session: { select: { title: true } },
              submissions: {
                where: { userId },
                select: {
                  id: true,
                  currentStatus: true,
                  currentAttemptNumber: true,
                  additionalAttemptsGranted: true,
                  attempts: {
                    orderBy: { attemptNumber: 'desc' },
                    take: 1,
                    select: {
                      attemptNumber: true,
                      resubmitDueAt: true,
                      reviewNote: true,
                    },
                  },
                },
              },
            },
          })
        : [];

    const pending = await pendingSubmissionIds(this.db, assignments);
    const locked = await getCourseLocks(this.db, userId, courseIds);
    const now = new Date();
    const mapped = assignments
      .map((row) => {
        const sub = row.submissions[0];
        const latest = sub?.attempts[0];
        const attemptCount = sub?.currentAttemptNumber ?? 0;
        const {
          scheduled: isScheduled,
          effectiveDue,
          maxAttempts,
          reason,
        } = submissionPolicy(row, sub, now);
        const overdue = Boolean(
          effectiveDue &&
          effectiveDue < now &&
          sub?.currentStatus !== 'APPROVED' &&
          sub?.currentStatus !== 'SUBMITTED',
        );

        let status:
          | 'NOT_STARTED'
          | 'SUBMITTED'
          | 'RETURNED'
          | 'APPROVED'
          | 'FAILED'
          | 'SCHEDULED'
          | 'OVERDUE';
        if (isScheduled) status = 'SCHEDULED';
        else if (sub?.currentStatus === 'APPROVED') status = 'APPROVED';
        else if (sub?.currentStatus === 'SUBMITTED') status = 'SUBMITTED';
        else if (sub?.currentStatus === 'RETURNED') status = 'RETURNED';
        else if (sub?.currentStatus === 'FAILED') status = 'FAILED';
        else if (overdue) status = 'OVERDUE';
        else status = 'NOT_STARTED';

        const canSubmit =
          !reason &&
          !pending.has(sub?.id) &&
          !locked(row.courseId, row.lesson?.order ?? -Infinity);

        return {
          assignmentId: row.id,
          courseId: row.courseId,
          courseTitle: row.course.title,
          lessonId: row.lesson?.id ?? null,
          lessonTitle: row.lesson?.title ?? null,
          sessionTitle: row.session?.title ?? null,
          lessonOrder: row.lesson?.order ?? null,
          title: row.title,
          status,
          overdue,
          canSubmit,
          requiredForCompletion: row.requiredForCompletion,
          attemptCount,
          maxAttempts,
          availableFrom: row.availableFrom?.toISOString() ?? null,
          dueAt: row.dueAt?.toISOString() ?? null,
          resubmitDueAt: latest?.resubmitDueAt?.toISOString() ?? null,
          reviewNote: latest?.reviewNote ?? null,
        };
      })
      .sort((a, b) => {
        const rank = (s: string) =>
          s === 'RETURNED'
            ? 0
            : s === 'NOT_STARTED'
              ? 1
              : s === 'OVERDUE'
                ? 2
                : s === 'SUBMITTED'
                  ? 3
                  : s === 'SCHEDULED'
                    ? 4
                    : 5;
        if (rank(a.status) !== rank(b.status))
          return rank(a.status) - rank(b.status);
        const aDue = a.status === 'RETURNED' ? a.resubmitDueAt : a.dueAt;
        const bDue = b.status === 'RETURNED' ? b.resubmitDueAt : b.dueAt;
        if (!aDue && !bDue) return a.title.localeCompare(b.title);
        if (!aDue) return 1;
        if (!bDue) return -1;
        return aDue.localeCompare(bDue);
      });

    const q = (query.q ?? '').trim().toLowerCase();
    const searched = q
      ? mapped.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            item.courseTitle.toLowerCase().includes(q) ||
            (item.lessonTitle?.toLowerCase().includes(q) ?? false) ||
            (item.sessionTitle?.toLowerCase().includes(q) ?? false),
        )
      : mapped;

    const counts = {
      ALL: searched.length,
      NOT_STARTED: searched.filter((i) => i.status === 'NOT_STARTED').length,
      RETURNED: searched.filter((i) => i.status === 'RETURNED').length,
      SUBMITTED: searched.filter((i) => i.status === 'SUBMITTED').length,
      APPROVED: searched.filter((i) => i.status === 'APPROVED').length,
      FAILED: searched.filter((i) => i.status === 'FAILED').length,
      SCHEDULED: searched.filter((i) => i.status === 'SCHEDULED').length,
      OVERDUE: searched.filter((i) => i.status === 'OVERDUE').length,
      actionNeeded: searched.filter(
        (i) =>
          i.canSubmit &&
          (i.status === 'RETURNED' || i.status === 'NOT_STARTED'),
      ).length,
    };

    const statusFilter =
      query.status && query.status !== 'ALL' ? query.status : null;
    const filtered = statusFilter
      ? searched.filter((i) => i.status === statusFilter)
      : searched;

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });
    return { items, pagination, counts };
  }

  private async ensureAssessmentVersion(assessmentId: string) {
    await this.db.$transaction((tx) =>
      publishAssessmentVersionInTx(tx, assessmentId),
    );
  }

  async getAssessmentForLearner(userId: string, assessmentId: string) {
    let context = await this.loadAccessibleAssessment(userId, assessmentId);
    if (
      !context.assessment.currentVersionId &&
      context.assessment.questions.length
    ) {
      await this.ensureAssessmentVersion(assessmentId);
      context = await this.loadAccessibleAssessment(userId, assessmentId);
    }
    return projectAssessmentDetail(context);
  }

  async startAssessment(userId: string, assessmentId: string) {
    const pre = await this.db.assessment.findFirst({
      where: { id: assessmentId, status: 'PUBLISHED' },
      select: { currentVersionId: true },
    });
    if (pre && !pre.currentVersionId) {
      await this.ensureAssessmentVersion(assessmentId);
    }
    return this.db.$transaction(async (db) => {
      await lockTransactionKeyShared(db, 'assessment-structure', assessmentId);
      await lockTransactionKey(db, 'assessment-timer', userId, assessmentId);
      const context = await this.loadAccessibleAssessment(
        userId,
        assessmentId,
        db,
      );
      const now = new Date();
      if (
        isAssessmentSessionActive(context.timer, context.dueAt, now).isActive
      ) {
        if (!context.timer?.version) {
          throw new ForbiddenException(
            'Assessment session snapshot is missing',
          );
        }
        return projectAssessmentDetail(context, now);
      }

      const version = context.assessment.currentVersion;
      if (!version || !version.questions.length) {
        throw new ForbiddenException('Assessment is unavailable');
      }
      validateExamAnswers(
        version.questions.map((q) => ({
          points: Number(q.points),
          question: {
            id: q.sourceQuestionId ?? q.id,
            type: q.type,
            optionsJson: q.optionsJson,
            correctIndicesJson: q.correctIndicesJson,
          },
        })),
        {},
      );
      const detail = projectAssessmentDetail(context, now);
      if (!detail.canTake)
        throw new ForbiddenException('This assessment is locked');

      const startedAt = now;
      const expiredCount = expiredTimedAttempts(context.timer, startedAt);
      let timerData: {
        sessionId: string;
        mode: 'TIMED' | 'UNTIMED';
        versionId: string;
        startedAt: Date;
        expiresAt: Date | null;
        expiredCount: number;
      };
      if (version.timeLimitEnabled) {
        if (!version.timeLimitMinutes)
          throw new ForbiddenException('Timed assessment is unavailable');
        const timeLimitEnd =
          startedAt.getTime() + version.timeLimitMinutes * 60_000;
        const expiresAt = new Date(
          Math.min(timeLimitEnd, context.dueAt?.getTime() ?? Infinity),
        );
        if (expiresAt <= startedAt)
          throw new ForbiddenException('Assessment deadline has passed');
        timerData = {
          sessionId: randomUUID(),
          mode: 'TIMED',
          versionId: version.id,
          startedAt,
          expiresAt,
          expiredCount,
        };
      } else {
        timerData = {
          sessionId: randomUUID(),
          mode: 'UNTIMED',
          versionId: version.id,
          startedAt,
          expiresAt: null,
          expiredCount,
        };
      }
      const timer = await db.assessmentTimer.upsert({
        where: { assessmentId_userId: { assessmentId, userId } },
        create: { assessmentId, userId, ...timerData },
        update: timerData,
        include: {
          version: {
            include: {
              questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
            },
          },
        },
      });
      return projectAssessmentDetail({ ...context, timer });
    });
  }

  async getAttemptReview(
    userId: string,
    assessmentId: string,
    attemptId: string,
  ) {
    const context = await this.loadAccessibleAssessment(userId, assessmentId);
    const { assessment, attempts, additionalAttemptsGranted, timer } = context;

    const attempt = await this.db.assessmentAttempt.findFirst({
      where: { id: attemptId, assessmentId, userId },
      select: {
        id: true,
        versionId: true,
        answersJson: true,
        score: true,
        maxScore: true,
        scoreExact: true,
        maxScoreExact: true,
        passed: true,
        submittedAt: true,
        version: {
          include: {
            questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
          },
        },
      },
    });
    if (!attempt) {
      throw new NotFoundException('Assessment attempt not found');
    }

    const scoreDec = attempt.scoreExact ?? new Prisma.Decimal(attempt.score);
    const maxScoreDec =
      attempt.maxScoreExact ?? new Prisma.Decimal(attempt.maxScore);
    const scoreNum = Number(scoreDec);
    const maxScoreNum = Number(maxScoreDec);
    const percent =
      maxScoreNum > 0 ? Math.round((scoreNum / maxScoreNum) * 1000) / 10 : 100;
    const now = new Date();
    const { remainingAttempts, canTake: canRetake } = assessmentEligibility(
      assessment,
      context.dueAt,
      attempts.length + expiredTimedAttempts(timer, now),
      additionalAttemptsGranted,
      now,
    );

    if (!attempt.versionId || !attempt.version) {
      return projectLegacyAttemptReview({
        attemptId: attempt.id,
        score: scoreNum,
        maxScore: maxScoreNum,
        percent,
        passed: attempt.passed,
        submittedAt: attempt.submittedAt,
        assessment,
        canRetake,
        remainingAttempts,
      });
    }

    const answersInput =
      attempt.answersJson &&
      typeof attempt.answersJson === 'object' &&
      !Array.isArray(attempt.answersJson)
        ? (attempt.answersJson as Record<string, unknown>)
        : {};

    const version = attempt.version;
    const { gradedDetails } = scoreAssessmentAttempt(
      version.questions,
      answersInput,
      version.graded,
      version.passScore,
    );

    return projectAttemptReview({
      attemptId: attempt.id,
      versionId: version.id,
      score: scoreNum,
      maxScore: maxScoreNum,
      scoreDecimal: scoreDec,
      maxScoreDecimal: maxScoreDec,
      percent,
      passed: attempt.passed,
      submittedAt: attempt.submittedAt,
      assessmentAnswerRevealRule: assessment.answerRevealRule,
      allowRetake: assessment.allowRetake,
      version,
      canRetake,
      remainingAttempts,
      gradedDetails,
    });
  }

  async submitAssessment(
    userId: string,
    assessmentId: string,
    dto: SubmitAssessmentDto,
  ) {
    try {
      const result = await this.db.$transaction(async (tx) => {
        await lockTransactionKeyShared(
          tx,
          'assessment-structure',
          assessmentId,
        );
        await lockTransactionKey(tx, 'assessment-timer', userId, assessmentId);
        return this.gradeAssessment(tx, userId, assessmentId, dto);
      });
      if ('replay' in result)
        return this.getAttemptReview(userId, assessmentId, result.replay);
      return result;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'Concurrent assessment submission detected, please retry',
        );
      }
      throw error;
    }
  }

  private async gradeAssessment(
    tx: Prisma.TransactionClient,
    userId: string,
    assessmentId: string,
    dto: SubmitAssessmentDto,
  ) {
    const { assessment, dueAt, attempts, additionalAttemptsGranted, timer } =
      await this.loadAccessibleAssessment(userId, assessmentId, tx);
    const { sessionId, answers: answersInput } = dto;
    if (sessionId && attempts.some((attempt) => attempt.id === sessionId))
      return { replay: sessionId };

    const now = new Date();
    const { isActive } = isAssessmentSessionActive(timer, dueAt, now);
    if (
      !sessionId ||
      timer?.sessionId !== sessionId ||
      !isActive ||
      !timer.version
    )
      throw new ForbiddenException(
        'Assessment session is unavailable or expired',
      );
    const version = timer.version;
    const used = attempts.length + expiredTimedAttempts(timer, now);
    const policy = assessmentEligibility(
      assessment,
      dueAt,
      used,
      additionalAttemptsGranted,
      now,
    );
    if (policy.isScheduled)
      throw new ForbiddenException('Assessment is not open yet');
    if (policy.overdue)
      throw new ForbiddenException('Assessment deadline has passed');
    if (!policy.canTake)
      throw new ForbiddenException(
        'Retakes are not allowed for this assessment',
      );
    validateExamAnswers(
      version.questions.map((q) => ({
        points: Number(q.points),
        question: {
          id: q.sourceQuestionId ?? q.id,
          type: q.type,
          optionsJson: q.optionsJson,
          correctIndicesJson: q.correctIndicesJson,
        },
      })),
      answersInput,
    );
    const {
      scoreDecimal,
      maxScoreDecimal,
      score,
      maxScore,
      percent,
      passed,
      gradedDetails,
    } = scoreAssessmentAttempt(
      version.questions,
      answersInput,
      version.graded,
      version.passScore,
    );

    const attempt = await tx.assessmentAttempt.create({
      data: {
        id: sessionId,
        assessmentId: assessment.id,
        versionId: version.id,
        userId,
        answersJson: answersInput,
        score,
        maxScore,
        scoreExact: scoreDecimal,
        maxScoreExact: maxScoreDecimal,
        passed,
      },
    });
    if (timer?.sessionId) {
      await tx.assessmentTimer.update({
        where: { assessmentId_userId: { assessmentId, userId } },
        data: {
          sessionId: null,
          versionId: null,
          startedAt: null,
          expiresAt: null,
        },
      });
    }
    if (passed && assessment.courseLinks.length) {
      const linkedCourseIds = [
        ...new Set(assessment.courseLinks.map((l) => l.courseId)),
      ];
      const enrollments = await tx.enrollment.findMany({
        where: {
          userId,
          courseId: { in: linkedCourseIds },
          status: 'ACTIVE',
        },
        orderBy: { id: 'asc' },
        select: { id: true },
      });
      for (const enrollment of enrollments) {
        await this.completion.reconcileEnrollment(tx, enrollment.id);
      }
    }
    const { remainingAttempts, canTake: canRetake } = assessmentEligibility(
      assessment,
      dueAt,
      used + 1,
      additionalAttemptsGranted,
      now,
    );
    return projectAttemptReview({
      attemptId: attempt.id,
      versionId: version.id,
      score,
      maxScore,
      scoreDecimal,
      maxScoreDecimal,
      percent,
      passed,
      submittedAt: attempt.submittedAt,
      assessmentAnswerRevealRule: assessment.answerRevealRule,
      allowRetake: assessment.allowRetake,
      version,
      canRetake,
      remainingAttempts,
      gradedDetails,
    });
  }

  private async loadAccessibleAssessment(
    userId: string,
    assessmentId: string,
    db: Prisma.TransactionClient = this.db,
  ) {
    const [
      assessment,
      learner,
      orgUnits,
      enrollments,
      attempts,
      attemptGrant,
      timer,
    ] = await Promise.all([
      db.assessment.findFirst({
        where: { ...academicAssessment, id: assessmentId, status: 'PUBLISHED' },
        select: {
          id: true,
          title: true,
          description: true,
          visibility: true,
          availableFrom: true,
          graded: true,
          passScore: true,
          allowRetake: true,
          answerRevealRule: true,
          timeLimitEnabled: true,
          timeLimitMinutes: true,
          currentVersionId: true,
          currentVersion: {
            include: {
              questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
            },
          },
          questions: {
            orderBy: { order: 'asc' },
            select: {
              order: true,
              points: true,
              question: {
                select: {
                  id: true,
                  type: true,
                  prompt: true,
                  optionsJson: true,
                  correctIndicesJson: true,
                  explanation: true,
                },
              },
            },
          },
          courseLinks: {
            orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
            select: {
              courseId: true,
              placement: true,
              requiredForCompletion: true,
              course: { select: { title: true } },
              chapter: { select: { id: true, title: true, order: true } },
              session: { select: { title: true } },
            },
          },
          assignments: {
            select: {
              dueAt: true,
              orgUnitIds: true,
              roleIds: true,
              userIds: true,
            },
          },
        },
      }),
      db.user.findUnique({
        where: { id: userId, ...activeAcademicUser },
        select: { orgUnitId: true, userRoles: { select: { roleId: true } } },
      }),
      db.orgUnit.findMany({ select: { id: true, parentId: true } }),
      db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: {
            organizationId: ACADEMIC_ORGANIZATION_ID,
            status: 'PUBLISHED',
          },
        },
        select: { courseId: true },
      }),
      db.assessmentAttempt.findMany({
        where: { userId, assessmentId },
        orderBy: { submittedAt: 'desc' },
        select: {
          id: true,
          versionId: true,
          score: true,
          maxScore: true,
          scoreExact: true,
          maxScoreExact: true,
          passed: true,
          submittedAt: true,
          version: {
            select: { answerRevealRule: true },
          },
        },
      }),
      db.assessmentAttemptGrant.findUnique({
        where: { assessmentId_userId: { assessmentId, userId } },
        select: { additionalAttemptsGranted: true },
      }),
      db.assessmentTimer.findUnique({
        where: { assessmentId_userId: { assessmentId, userId } },
        include: {
          version: {
            include: {
              questions: { orderBy: [{ order: 'asc' }, { id: 'asc' }] },
            },
          },
        },
      }),
    ]);

    if (!learner)
      throw new ForbiddenException('Active academic membership required');
    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    const courseIds = new Set(enrollments.map((e) => e.courseId));
    const roleIds = learner?.userRoles.map((r) => r.roleId) ?? [];
    const ancestorIds = buildOrgUnitAncestorIds(
      learner?.orgUnitId ?? null,
      new Map(orgUnits.map((u) => [u.id, u])),
    );

    const linkedToEnrolledCourse = assessment.courseLinks.some((l) =>
      courseIds.has(l.courseId),
    );
    const matchedAssignments = assessment.assignments.filter((a) =>
      isAssessmentTargetMatch(a, userId, roleIds, ancestorIds),
    );

    const allowed =
      assessment.visibility === 'PUBLIC' ||
      linkedToEnrolledCourse ||
      matchedAssignments.length > 0;
    if (!allowed) {
      throw new ForbiddenException('You do not have access to this assessment');
    }

    // If accessed strictly through course link(s) on enrolled course(s), enforce prerequisite gates.
    // Policy for multi-course assessments: OR semantics — unlocked if prerequisites are satisfied
    // in at least one enrolled course (attempts apply across all linked courses on reconcile).
    if (
      assessment.visibility !== 'PUBLIC' &&
      matchedAssignments.length === 0 &&
      linkedToEnrolledCourse
    ) {
      const enrolledLinks = assessment.courseLinks.filter((l) =>
        courseIds.has(l.courseId),
      );
      const hasUngatedPlacement = enrolledLinks.some(
        (l) => l.placement === 'PRE_COURSE' || l.placement === 'SESSION',
      );
      if (!hasUngatedPlacement) {
        const gatedLinks = enrolledLinks.filter(
          (l) =>
            (l.placement === 'CHAPTER' && l.chapter) ||
            l.placement === 'POST_COURSE',
        );
        if (gatedLinks.length) {
          let unlockedAny = false;
          let lastError: unknown = null;
          for (const link of gatedLinks) {
            try {
              if (link.placement === 'POST_COURSE') {
                await assertPostCoursePrerequisitesMet(
                  db,
                  userId,
                  link.courseId,
                );
              } else {
                await assertCoursePrerequisitesMet(
                  db,
                  userId,
                  link.courseId,
                  link.chapter!.order,
                );
              }
              unlockedAny = true;
              break;
            } catch (err) {
              lastError = err;
            }
          }
          if (!unlockedAny && lastError) throw lastError;
        }
      }
    }

    const dueAt = resolveAssessmentDueAt(matchedAssignments);

    const firstEnrolledLink = assessment.courseLinks.find((l) =>
      courseIds.has(l.courseId),
    );
    const linkedCourse = firstEnrolledLink
      ? {
          courseId: firstEnrolledLink.courseId,
          courseTitle: firstEnrolledLink.course.title,
          placement: firstEnrolledLink.placement,
          chapterId: firstEnrolledLink.chapter?.id ?? null,
          chapterTitle: firstEnrolledLink.chapter?.title ?? null,
          sessionTitle: firstEnrolledLink.session?.title ?? null,
          chapterOrder: firstEnrolledLink.chapter?.order ?? null,
          requiredForCompletion: firstEnrolledLink.requiredForCompletion,
        }
      : null;

    return {
      assessment,
      dueAt,
      attempts,
      additionalAttemptsGranted: attemptGrant?.additionalAttemptsGranted ?? 0,
      linkedCourse,
      timer,
    };
  }
}
