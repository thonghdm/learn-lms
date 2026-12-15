import { pendingSubmissionIds, submissionPolicy } from '../homework/submission-policy';
﻿import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AnswerRevealRule, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { lockTransactionKey } from '../prisma/transaction-lock';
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

function expiredTimedAttempts(
  timer: { expiredCount: number; expiresAt: Date | null } | null | undefined,
  now: Date,
) {
  return (timer?.expiredCount ?? 0) + Number(Boolean(timer?.expiresAt && timer.expiresAt <= now));
}

@Injectable()
export class LearnerWorkService {
  constructor(
    private readonly db: PrismaService,
    private readonly completion: CourseCompletionService,
  ) {}

  async listAssessments(userId: string, query: LearnerAssessmentsQueryDto) {
    const [learner, orgUnits, enrollments] = await Promise.all([
      this.db.user.findUnique({
        where: { id: userId },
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
          course: { organizationId: ACADEMIC_ORGANIZATION_ID, status: 'PUBLISHED' },
        },
        select: { courseId: true },
      }),
    ]);

    const courseIds = enrollments.map((e) => e.courseId);
    const roleIds = learner?.userRoles.map((r) => r.roleId) ?? [];
    const ancestorIds = this.ancestorIds(
      learner?.orgUnitId ?? null,
      new Map(orgUnits.map((u) => [u.id, u])),
    );

    const [assignments, linkedRows, attempts, grants, timers] = await Promise.all([
      this.db.assessmentAssignment.findMany({
        where: { assessment: { status: 'PUBLISHED' } },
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
              assessment: { status: 'PUBLISHED' },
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
        select: { assessmentId: true, score: true, maxScore: true, passed: true, submittedAt: true },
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
      const matches =
        this.stringIds(assignment.userIds).includes(userId) ||
        this.stringIds(assignment.roleIds).some((id) => roleIds.includes(id)) ||
        this.stringIds(assignment.orgUnitIds).some((id) => ancestorIds.includes(id));
      if (!matches) continue;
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
    const expiredByAssessment = new Map(timers.map((timer) => [
      timer.assessmentId, expiredTimedAttempts(timer, now),
    ]));
    const mapped = [...merged.values()]
      .map(({ assessment, courseId, courseTitle, chapterTitle, sessionTitle, chapterOrder, placement, dueAt }) => {
        const list = attemptMap.get(assessment.id) ?? [];
        const usedAttempts = list.length + (expiredByAssessment.get(assessment.id) ?? 0);
        const passed = list.some((a) => a.passed);
        const bestScore = list.length
          ? Math.round(
              Math.max(
                ...list.map((a) => (a.maxScore > 0 ? (a.score / a.maxScore) * 100 : 0)),
              ) * 10,
            ) / 10
          : null;
        const isScheduled = Boolean(assessment.availableFrom && assessment.availableFrom > now);
        const overdue = Boolean(!passed && dueAt && dueAt < now);
        const status = isScheduled
          ? ('SCHEDULED' as const)
          : passed
            ? ('PASSED' as const)
            : usedAttempts > 0
              ? ('FAILED' as const)
              : overdue
                ? ('OVERDUE' as const)
                : ('NOT_STARTED' as const);
        const additionalAttemptsGranted = grantMap.get(assessment.id) ?? 0;
        const maxAttempts = assessment.allowRetake
          ? null
          : 1 + additionalAttemptsGranted;
        const remainingAttempts =
          maxAttempts !== null ? Math.max(0, maxAttempts - usedAttempts) : null;
        const canTake =
          !isScheduled &&
          !overdue &&
          (assessment.allowRetake
            ? list.length === 0 || !passed
            : usedAttempts < 1 + additionalAttemptsGranted);

        return {
          id: assessment.id,
          title: assessment.title,
          courseId,
          courseTitle,
          chapterTitle,
          sessionTitle,
          chapterOrder,
          placement,
          status,
          overdue,
          canTake,
          allowRetake: assessment.allowRetake,
          attemptCount: list.length,
          additionalAttemptsGranted,
          maxAttempts,
          remainingAttempts,
          questionCount: assessment._count.questions,
          totalPoints: assessment.questions.reduce((sum, q) => sum + q.points, 0),
          timeLimitMinutes: assessment.timeLimitEnabled ? assessment.timeLimitMinutes : null,
          availableFrom: assessment.availableFrom?.toISOString() ?? null,
          dueAt: dueAt?.toISOString() ?? null,
          bestScore,
          passScore: assessment.passScore,
          graded: assessment.graded,
        };
      })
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

    const statusFilter = query.status && query.status !== 'ALL' ? query.status : null;
    const filtered = statusFilter
      ? searched.filter((i) => i.status === statusFilter)
      : searched;

    const { items, pagination } = paginateArray(filtered, query, { defaultPageSize: 12 });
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
        const { scheduled: isScheduled, effectiveDue, maxAttempts, reason } =
          submissionPolicy(row, sub, now);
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

        const canSubmit = !reason && !pending.has(sub?.id) &&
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
        const aDue =
          a.status === 'RETURNED' ? a.resubmitDueAt : a.dueAt;
        const bDue =
          b.status === 'RETURNED' ? b.resubmitDueAt : b.dueAt;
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
        (i) => i.canSubmit && (i.status === 'RETURNED' || i.status === 'NOT_STARTED'),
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

  async getAssessmentForLearner(userId: string, assessmentId: string) {
    const context = await this.loadAccessibleAssessment(userId, assessmentId);
    return this.assessmentDetail(context);
  }

  async startAssessment(userId: string, assessmentId: string) {
    return this.db.$transaction(async (db) => {
      await lockTransactionKey(db, 'assessment-timer', userId, assessmentId);
      const context = await this.loadAccessibleAssessment(userId, assessmentId, db);
      const detail = this.assessmentDetail(context);
      if (!detail.canTake) throw new ForbiddenException('This assessment is locked');
      if (!detail.timeLimitEnabled || detail.session) return detail;
      if (!detail.timeLimitMinutes || !detail.questionCount)
        throw new ForbiddenException('Timed assessment is unavailable');

      const startedAt = new Date();
      const timeLimitEnd = startedAt.getTime() + detail.timeLimitMinutes * 60_000;
      const dueAt = context.attempts.some((attempt) => attempt.passed) ? null : context.dueAt;
      const expiresAt = new Date(Math.min(timeLimitEnd, dueAt?.getTime() ?? Infinity));
      if (expiresAt <= startedAt)
        throw new ForbiddenException('Assessment deadline has passed');
      const expiredCount = expiredTimedAttempts(context.timer, startedAt);
      const timerData = { sessionId: randomUUID(), startedAt, expiresAt, expiredCount };
      const timer = await db.assessmentTimer.upsert({
        where: { assessmentId_userId: { assessmentId, userId } },
        create: { assessmentId, userId, ...timerData },
        update: timerData,
      });
      return this.assessmentDetail({ ...context, timer });
    });
  }

  private assessmentDetail(context: Awaited<ReturnType<LearnerWorkService['loadAccessibleAssessment']>>) {
    const {
      assessment,
      dueAt,
      attempts,
      additionalAttemptsGranted,
      linkedCourse,
      timer,
    } = context;
    const now = new Date();
    const isScheduled = Boolean(assessment.availableFrom && assessment.availableFrom > now);
    const passed = attempts.some((a) => a.passed);
    const overdue = Boolean(!passed && dueAt && dueAt < now);
    const maxAttempts = assessment.allowRetake
      ? null
      : 1 + additionalAttemptsGranted;
    const activeTimer = Boolean(timer?.expiresAt && timer.expiresAt > now);
    const usedAttempts = attempts.length + expiredTimedAttempts(timer, now);
    const remainingAttempts =
      maxAttempts !== null ? Math.max(0, maxAttempts - usedAttempts) : null;
    const noRetake = remainingAttempts === 0;
    const timeLimitEnabled = assessment.timeLimitEnabled || activeTimer;
    const session = activeTimer && timer?.sessionId && timer.startedAt && timer.expiresAt
      ? { id: timer.sessionId, startedAt: timer.startedAt.toISOString(), expiresAt: timer.expiresAt.toISOString() }
      : null;

    const lockedReason = isScheduled
      ? ('SCHEDULED' as const)
      : overdue
        ? ('OVERDUE' as const)
        : noRetake
          ? ('NO_RETAKE' as const)
          : null;

    const totalPoints = assessment.questions.reduce(
      (sum, aq) => sum + aq.points,
      0,
    );

    const questions = isScheduled || (timeLimitEnabled && (lockedReason || !session))
      ? []
      : assessment.questions.map((aq) => ({
          id: aq.question.id,
          order: aq.order,
          points: aq.points,
          type: aq.question.type,
          prompt: aq.question.prompt,
          options: Array.isArray(aq.question.optionsJson)
            ? aq.question.optionsJson.map((opt) => String(opt))
            : [],
        }));

    return {
      id: assessment.id,
      title: assessment.title,
      description: assessment.description,
      graded: assessment.graded,
      passScore: assessment.passScore,
      totalPoints,
      allowRetake: assessment.allowRetake,
      additionalAttemptsGranted,
      maxAttempts,
      remainingAttempts,
      answerRevealRule: assessment.answerRevealRule,
      timeLimitEnabled,
      timeLimitMinutes: timeLimitEnabled ? assessment.timeLimitMinutes : null,
      availableFrom: assessment.availableFrom?.toISOString() ?? null,
      dueAt: dueAt?.toISOString() ?? null,
      linkedCourse,
      lockedReason,
      canTake: lockedReason === null,
      session,
      serverTime: now.toISOString(),
      questionCount: assessment.questions.length,
      questions,
      attempts: attempts.map((a) => {
        const percent =
          a.maxScore > 0 ? Math.round((a.score / a.maxScore) * 1000) / 10 : 100;
        return {
          id: a.id,
          score: a.score,
          maxScore: a.maxScore,
          percent,
          passed: a.passed,
          revealAnswers: this.shouldRevealAnswers(
            assessment.answerRevealRule,
            a.passed,
            percent,
          ),
          submittedAt: a.submittedAt.toISOString(),
        };
      }),
    };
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
        answersJson: true,
        score: true,
        maxScore: true,
        passed: true,
        submittedAt: true,
      },
    });
    if (!attempt) {
      throw new NotFoundException('Assessment attempt not found');
    }

    const answersInput =
      attempt.answersJson &&
      typeof attempt.answersJson === 'object' &&
      !Array.isArray(attempt.answersJson)
        ? (attempt.answersJson as Record<string, unknown>)
        : {};

    const gradedDetails = assessment.questions.map((aq) => {
      const q = aq.question;
      const correctIndices = this.normalizeIndices(q.correctIndicesJson);
      const selectedIndices = this.normalizeIndices(answersInput[q.id]);
      const isCorrect =
        correctIndices.length === selectedIndices.length &&
        correctIndices.every((val, idx) => val === selectedIndices[idx]);
      return {
        questionId: q.id,
        correct: isCorrect,
        selectedIndices,
        correctIndices,
        explanation: q.explanation ?? null,
        points: aq.points,
        earnedPoints: isCorrect ? aq.points : 0,
      };
    });

    const percent =
      attempt.maxScore > 0
        ? Math.round((attempt.score / attempt.maxScore) * 1000) / 10
        : 100;
    const revealAnswers = this.shouldRevealAnswers(
      assessment.answerRevealRule,
      attempt.passed,
      percent,
    );
    const maxAttempts = assessment.allowRetake
      ? null
      : 1 + additionalAttemptsGranted;
    const usedAttempts = attempts.length + expiredTimedAttempts(timer, new Date());
    const remainingAttempts =
      maxAttempts !== null ? Math.max(0, maxAttempts - usedAttempts) : null;
    const canRetake =
      assessment.allowRetake ||
      (remainingAttempts !== null && remainingAttempts > 0);

    return {
      attemptId: attempt.id,
      score: attempt.score,
      maxScore: attempt.maxScore,
      percent,
      passed: attempt.passed,
      passScore: assessment.passScore,
      graded: assessment.graded,
      allowRetake: assessment.allowRetake,
      canRetake,
      remainingAttempts,
      answerRevealRule: assessment.answerRevealRule,
      revealAnswers,
      submittedAt: attempt.submittedAt.toISOString(),
      results: this.formatResultItems(gradedDetails, revealAnswers),
    };
  }

  async submitAssessment(
    userId: string,
    assessmentId: string,
    dto: SubmitAssessmentDto,
  ) {
    const context = await this.loadAccessibleAssessment(userId, assessmentId);
    const { assessment, dueAt, attempts, additionalAttemptsGranted } = context;
    const now = new Date();
    const sessionId = dto.sessionId;
    if (sessionId && attempts.some((attempt) => attempt.id === sessionId))
      return this.getAttemptReview(userId, assessmentId, sessionId);

    if (assessment.availableFrom && assessment.availableFrom > now) {
      throw new ForbiddenException('Assessment is not open yet');
    }
    const alreadyPassed = attempts.some((a) => a.passed);
    if (!alreadyPassed && dueAt && dueAt < now) {
      throw new ForbiddenException('Assessment deadline has passed');
    }
    if (!assessment.allowRetake && attempts.length >= 1 + additionalAttemptsGranted) {
      throw new ForbiddenException('Retakes are not allowed for this assessment');
    }
    if (assessment.timeLimitEnabled && !sessionId)
      throw new ForbiddenException('Start the timed assessment before submitting');

    const answersInput = dto.answers ?? {};
    let score = 0;
    let maxScore = 0;

    const gradedDetails = assessment.questions.map((aq) => {
      const q = aq.question;
      const correctIndices = this.normalizeIndices(q.correctIndicesJson);
      const selectedIndices = this.normalizeIndices(answersInput[q.id]);
      const isCorrect =
        correctIndices.length === selectedIndices.length &&
        correctIndices.every((val, idx) => val === selectedIndices[idx]);
      const earnedPoints = isCorrect ? aq.points : 0;
      score += earnedPoints;
      maxScore += aq.points;
      return {
        questionId: q.id,
        correct: isCorrect,
        selectedIndices,
        correctIndices,
        explanation: q.explanation ?? null,
        points: aq.points,
        earnedPoints,
      };
    });

    const percent =
      maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 100;
    const passed = !assessment.graded || score >= assessment.passScore;

    let txResult: {
      attempt: { id: string; submittedAt: Date };
      allowedAttempts: number | null;
      nextAttemptCount: number;
      replay?: boolean;
    };
    try {
      txResult = await this.db.$transaction(
        async (tx) => {
          await lockTransactionKey(tx, 'assessment-timer', userId, assessmentId);
          const timer = await tx.assessmentTimer.findUnique({
            where: { assessmentId_userId: { assessmentId, userId } },
          });
          if (sessionId) {
            const existing = await tx.assessmentAttempt.findFirst({
              where: { id: sessionId, assessmentId, userId },
            });
            if (existing)
              return { attempt: existing, nextAttemptCount: 0, allowedAttempts: null, replay: true };
          }
          const checkedAt = new Date();
          const activeTimer = Boolean(timer?.expiresAt && timer.expiresAt > checkedAt);
          if (
            (assessment.timeLimitEnabled || sessionId || activeTimer) &&
            (!sessionId || timer?.sessionId !== sessionId || !activeTimer)
          ) {
            throw new ForbiddenException('Timed assessment session is unavailable or expired');
          }
          let allowedAttempts: number | null = null;
          let existingCount = 0;
          if (!assessment.allowRetake) {
            const [count, grant] = await Promise.all([
              tx.assessmentAttempt.count({
                where: { userId, assessmentId: assessment.id },
              }),
              tx.assessmentAttemptGrant.findUnique({
                where: {
                  assessmentId_userId: { assessmentId: assessment.id, userId },
                },
                select: { additionalAttemptsGranted: true },
              }),
            ]);
            existingCount = count + expiredTimedAttempts(timer, checkedAt);
            allowedAttempts = 1 + (grant?.additionalAttemptsGranted ?? 0);
            if (existingCount >= allowedAttempts) {
              throw new ForbiddenException(
                'Retakes are not allowed for this assessment',
              );
            }
          }
          const attempt = await tx.assessmentAttempt.create({
            data: {
              id: sessionId,
              assessmentId: assessment.id,
              userId,
              answersJson: answersInput,
              score,
              maxScore,
              passed,
            },
          });
          if (timer?.sessionId) {
            await tx.assessmentTimer.update({
              where: { assessmentId_userId: { assessmentId, userId } },
              data: {
                sessionId: null, startedAt: null, expiresAt: null,
                ...(activeTimer ? {} : { expiredCount: { increment: 1 } }),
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
          return {
            attempt,
            allowedAttempts,
            nextAttemptCount: existingCount + 1,
          };
        },
      );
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
    const created = txResult.attempt;
    if (txResult.replay) return this.getAttemptReview(userId, assessmentId, created.id);
    const canRetake =
      assessment.allowRetake ||
      (txResult.allowedAttempts !== null &&
        txResult.nextAttemptCount < txResult.allowedAttempts);
    const remainingAttempts =
      txResult.allowedAttempts !== null
        ? Math.max(0, txResult.allowedAttempts - txResult.nextAttemptCount)
        : null;

    const revealAnswers = this.shouldRevealAnswers(
      assessment.answerRevealRule,
      passed,
      percent,
    );

    return {
      attemptId: created.id,
      score,
      maxScore,
      percent,
      passed,
      passScore: assessment.passScore,
      graded: assessment.graded,
      allowRetake: assessment.allowRetake,
      canRetake,
      remainingAttempts,
      answerRevealRule: assessment.answerRevealRule,
      revealAnswers,
      submittedAt: created.submittedAt.toISOString(),
      results: this.formatResultItems(gradedDetails, revealAnswers),
    };
  }

  private async loadAccessibleAssessment(userId: string, assessmentId: string, db: Prisma.TransactionClient = this.db) {
    const [assessment, learner, orgUnits, enrollments, attempts, attemptGrant, timer] = await Promise.all([
      db.assessment.findFirst({
        where: { id: assessmentId, status: 'PUBLISHED' },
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
            select: { dueAt: true, orgUnitIds: true, roleIds: true, userIds: true },
          },
        },
      }),
      db.user.findUnique({
        where: { id: userId },
        select: { orgUnitId: true, userRoles: { select: { roleId: true } } },
      }),
      db.orgUnit.findMany({ select: { id: true, parentId: true } }),
      db.enrollment.findMany({
        where: {
          userId,
          status: 'ACTIVE',
          course: { organizationId: ACADEMIC_ORGANIZATION_ID, status: 'PUBLISHED' },
        },
        select: { courseId: true },
      }),
      db.assessmentAttempt.findMany({
        where: { userId, assessmentId },
        orderBy: { submittedAt: 'desc' },
        select: { id: true, score: true, maxScore: true, passed: true, submittedAt: true },
      }),
      db.assessmentAttemptGrant.findUnique({
        where: { assessmentId_userId: { assessmentId, userId } },
        select: { additionalAttemptsGranted: true },
      }),
      db.assessmentTimer.findUnique({
        where: { assessmentId_userId: { assessmentId, userId } },
      }),
    ]);

    if (!assessment) {
      throw new NotFoundException('Assessment not found');
    }

    const courseIds = new Set(enrollments.map((e) => e.courseId));
    const roleIds = learner?.userRoles.map((r) => r.roleId) ?? [];
    const ancestorIds = this.ancestorIds(
      learner?.orgUnitId ?? null,
      new Map(orgUnits.map((u) => [u.id, u])),
    );

    const linkedToEnrolledCourse = assessment.courseLinks.some((l) =>
      courseIds.has(l.courseId),
    );
    const matchedAssignments = assessment.assignments.filter(
      (a) =>
        this.stringIds(a.userIds).includes(userId) ||
        this.stringIds(a.roleIds).some((id) => roleIds.includes(id)) ||
        this.stringIds(a.orgUnitIds).some((id) => ancestorIds.includes(id)),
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
                  this.db,
                  userId,
                  link.courseId,
                );
              } else {
                await assertCoursePrerequisitesMet(
                  this.db,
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

    let dueAt: Date | null = null;
    for (const a of matchedAssignments) {
      if (a.dueAt && (!dueAt || a.dueAt < dueAt)) dueAt = a.dueAt;
    }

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

  private shouldRevealAnswers(
    rule: AnswerRevealRule,
    passed: boolean,
    percent: number,
  ): boolean {
    if (rule === 'ALWAYS') return true;
    if (rule === 'AFTER_PASS') return passed;
    if (rule === 'AFTER_PERFECT') return percent >= 100;
    return false;
  }

  private formatResultItems(
    gradedDetails: Array<{
      questionId: string;
      correct: boolean;
      selectedIndices: number[];
      correctIndices: number[];
      explanation: string | null;
      points: number;
      earnedPoints: number;
    }>,
    revealAnswers: boolean,
  ) {
    return gradedDetails.map((item) => ({
      questionId: item.questionId,
      selectedIndices: item.selectedIndices,
      points: item.points,
      ...(revealAnswers
        ? {
            correct: item.correct,
            earnedPoints: item.earnedPoints,
            correctIndices: item.correctIndices,
            explanation: item.explanation,
          }
        : {}),
    }));
  }

  private normalizeIndices(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    return Array.from(
      new Set(
        value
          .map((item) => Number(item))
          .filter((num) => Number.isInteger(num) && num >= 0),
      ),
    ).sort((a, b) => a - b);
  }

  private ancestorIds(
    orgUnitId: string | null,
    unitsById: Map<string, { id: string; parentId: string | null }>,
  ) {
    const ids: string[] = [];
    const visited = new Set<string>();
    let current = orgUnitId ? unitsById.get(orgUnitId) : undefined;
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      ids.push(current.id);
      current = current.parentId ? unitsById.get(current.parentId) : undefined;
    }
    return ids;
  }

  private stringIds(value: unknown) {
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  }
}
