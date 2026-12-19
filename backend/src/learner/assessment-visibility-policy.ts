import { AnswerRevealRule, Prisma } from '@prisma/client';
import { readStringIds } from '../common/string-ids';
import { stricterRevealRule } from '../admin/assessments/assessment-snapshot.helper';
import {
  assessmentEligibility,
  expiredTimedAttempts,
} from './assessment-policy';

export interface OrgUnitNode {
  id: string;
  parentId: string | null;
}

export interface AssessmentTargetAssignment {
  dueAt: Date | null;
  orgUnitIds: unknown;
  roleIds: unknown;
  userIds: unknown;
}

export interface AssessmentVersionQuestionLike {
  id: string;
  sourceQuestionId: string | null;
  order: number;
  points: Prisma.Decimal | number | string;
  type: string;
  prompt: string;
  optionsJson: unknown;
  correctIndicesJson: unknown;
  explanation: string | null;
}

export interface AssessmentVersionLike {
  id: string;
  title: string;
  graded: boolean;
  passScore: Prisma.Decimal | number | string;
  totalPoints: Prisma.Decimal | number | string;
  answerRevealRule: AnswerRevealRule;
  timeLimitEnabled: boolean;
  timeLimitMinutes: number | null;
  questions: AssessmentVersionQuestionLike[];
}

export interface AssessmentTimerLike {
  sessionId: string | null;
  mode: 'TIMED' | 'UNTIMED' | string;
  versionId: string | null;
  startedAt: Date | null;
  expiresAt: Date | null;
  expiredCount: number;
  version: AssessmentVersionLike | null;
}

export interface AssessmentListEntry {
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
}

export interface AssessmentListAttemptSummary {
  score: number;
  maxScore: number;
  passed: boolean;
}

export interface AssessmentDetailContext {
  assessment: {
    id: string;
    title: string;
    description: string | null;
    availableFrom: Date | null;
    graded: boolean;
    passScore: number;
    allowRetake: boolean;
    answerRevealRule: AnswerRevealRule;
    timeLimitEnabled: boolean;
    timeLimitMinutes: number | null;
    currentVersion: AssessmentVersionLike | null;
    questions: Array<{
      order: number;
      points: number;
      question: {
        id: string;
        type: string;
        prompt: string;
        optionsJson: unknown;
      };
    }>;
  };
  dueAt: Date | null;
  attempts: Array<{
    id: string;
    versionId: string | null;
    score: number;
    maxScore: number;
    scoreExact: Prisma.Decimal | null;
    maxScoreExact: Prisma.Decimal | null;
    passed: boolean;
    submittedAt: Date;
    version: { answerRevealRule: AnswerRevealRule } | null;
  }>;
  additionalAttemptsGranted: number;
  linkedCourse: {
    courseId: string;
    courseTitle: string;
    placement: string;
    chapterId: string | null;
    chapterTitle: string | null;
    sessionTitle: string | null;
    chapterOrder: number | null;
    requiredForCompletion: boolean;
  } | null;
  timer: AssessmentTimerLike | null;
}

export function buildOrgUnitAncestorIds(
  orgUnitId: string | null,
  unitsById: Map<string, OrgUnitNode>,
): string[] {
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

export function isAssessmentTargetMatch(
  assignment: Pick<
    AssessmentTargetAssignment,
    'userIds' | 'roleIds' | 'orgUnitIds'
  >,
  userId: string,
  roleIds: string[],
  ancestorIds: string[],
): boolean {
  return (
    readStringIds(assignment.userIds).includes(userId) ||
    readStringIds(assignment.roleIds).some((id) => roleIds.includes(id)) ||
    readStringIds(assignment.orgUnitIds).some((id) => ancestorIds.includes(id))
  );
}

export function resolveAssessmentDueAt(
  matchedAssignments: Pick<AssessmentTargetAssignment, 'dueAt'>[],
): Date | null {
  let dueAt: Date | null = null;
  for (const assignment of matchedAssignments) {
    if (assignment.dueAt && (!dueAt || assignment.dueAt < dueAt)) {
      dueAt = assignment.dueAt;
    }
  }
  return dueAt;
}

export function isAssessmentSessionActive(
  timer:
    | Pick<
        AssessmentTimerLike,
        'mode' | 'sessionId' | 'startedAt' | 'expiresAt'
      >
    | null
    | undefined,
  dueAt: Date | null,
  now: Date,
): { activeTimed: boolean; activeUntimed: boolean; isActive: boolean } {
  const activeTimed = Boolean(
    timer?.mode === 'TIMED' &&
    timer.sessionId &&
    timer.startedAt &&
    timer.expiresAt &&
    timer.expiresAt > now,
  );
  const activeUntimed = Boolean(
    timer?.mode === 'UNTIMED' &&
    timer.sessionId &&
    timer.startedAt &&
    (!dueAt || dueAt > now),
  );
  return {
    activeTimed,
    activeUntimed,
    isActive: activeTimed || activeUntimed,
  };
}

export function shouldRevealAnswers(
  rule: AnswerRevealRule,
  passed: boolean,
  score: number | Prisma.Decimal,
  maxScore: number | Prisma.Decimal,
): boolean {
  if (rule === 'ALWAYS') return true;
  if (rule === 'AFTER_PASS') return passed;
  if (rule === 'AFTER_PERFECT') {
    const maxDec = new Prisma.Decimal(maxScore);
    return maxDec.gt(0) && new Prisma.Decimal(score).equals(maxDec);
  }
  return false;
}

export function projectAssessmentListEntry(
  entry: AssessmentListEntry,
  attempts: AssessmentListAttemptSummary[],
  expiredCount: number,
  additionalAttemptsGranted: number,
  isAccessible: boolean,
  now: Date,
) {
  const {
    assessment,
    courseId,
    courseTitle,
    chapterTitle,
    sessionTitle,
    chapterOrder,
    placement,
    dueAt,
  } = entry;
  const usedAttempts = attempts.length + expiredCount;
  const passed = attempts.some((a) => a.passed);
  const bestScore = attempts.length
    ? Math.round(
        Math.max(
          ...attempts.map((a) =>
            a.maxScore > 0 ? (a.score / a.maxScore) * 100 : 0,
          ),
        ) * 10,
      ) / 10
    : null;
  const {
    isScheduled,
    overdue,
    maxAttempts,
    remainingAttempts,
    canTake: eligible,
  } = assessmentEligibility(
    assessment,
    dueAt,
    usedAttempts,
    additionalAttemptsGranted,
    now,
  );
  const status = isScheduled
    ? ('SCHEDULED' as const)
    : passed
      ? ('PASSED' as const)
      : usedAttempts > 0
        ? ('FAILED' as const)
        : overdue
          ? ('OVERDUE' as const)
          : ('NOT_STARTED' as const);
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
    canTake: eligible && isAccessible,
    allowRetake: assessment.allowRetake,
    attemptCount: attempts.length,
    additionalAttemptsGranted,
    maxAttempts,
    remainingAttempts,
    questionCount: assessment._count.questions,
    totalPoints: assessment.questions.reduce((sum, q) => sum + q.points, 0),
    timeLimitMinutes: assessment.timeLimitEnabled
      ? assessment.timeLimitMinutes
      : null,
    availableFrom: assessment.availableFrom?.toISOString() ?? null,
    dueAt: dueAt?.toISOString() ?? null,
    bestScore,
    passScore: assessment.passScore,
    graded: assessment.graded,
  };
}

export function projectAssessmentDetail(
  context: AssessmentDetailContext,
  now = new Date(),
) {
  const {
    assessment,
    dueAt,
    attempts,
    additionalAttemptsGranted,
    linkedCourse,
    timer,
  } = context;
  const { activeTimed, activeUntimed } = isAssessmentSessionActive(
    timer,
    dueAt,
    now,
  );
  const activeSession =
    (activeTimed || activeUntimed) && timer?.version ? timer : null;
  const usedAttempts = attempts.length + expiredTimedAttempts(timer, now);
  const { isScheduled, overdue, maxAttempts, remainingAttempts } =
    assessmentEligibility(
      assessment,
      dueAt,
      usedAttempts,
      additionalAttemptsGranted,
      now,
    );
  const noRetake = remainingAttempts === 0;
  const spec = activeSession?.version ?? assessment.currentVersion;
  const timeLimitEnabled = spec
    ? spec.timeLimitEnabled
    : assessment.timeLimitEnabled || activeTimed;
  const timeLimitMinutes = spec
    ? spec.timeLimitMinutes
    : assessment.timeLimitMinutes;
  const session =
    activeSession && activeSession.sessionId && activeSession.startedAt
      ? {
          id: activeSession.sessionId,
          mode: activeSession.mode,
          versionId: activeSession.versionId,
          startedAt: activeSession.startedAt.toISOString(),
          expiresAt: activeSession.expiresAt
            ? activeSession.expiresAt.toISOString()
            : null,
        }
      : null;

  const lockedReason = isScheduled
    ? ('SCHEDULED' as const)
    : overdue
      ? ('OVERDUE' as const)
      : noRetake
        ? ('NO_RETAKE' as const)
        : null;

  const totalPoints = spec
    ? Number(spec.totalPoints)
    : assessment.questions.reduce((sum, aq) => sum + aq.points, 0);

  const specQuestions = spec
    ? spec.questions.map((q) => ({
        id: q.sourceQuestionId ?? q.id,
        order: q.order,
        points: Number(q.points),
        type: q.type,
        prompt: q.prompt,
        options: Array.isArray(q.optionsJson)
          ? q.optionsJson.map((opt) => String(opt))
          : [],
      }))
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

  const questions =
    isScheduled || (timeLimitEnabled && (lockedReason || !session))
      ? []
      : specQuestions;

  const effectivePassScore = spec
    ? Number(spec.passScore)
    : assessment.passScore;
  const effectiveGraded = spec ? spec.graded : assessment.graded;
  const effectiveTitle = spec ? spec.title : assessment.title;
  const effectiveRevealRule = spec
    ? stricterRevealRule(assessment.answerRevealRule, spec.answerRevealRule)
    : assessment.answerRevealRule;

  return {
    id: assessment.id,
    title: effectiveTitle,
    description: assessment.description,
    graded: effectiveGraded,
    passScore: effectivePassScore,
    totalPoints,
    allowRetake: assessment.allowRetake,
    additionalAttemptsGranted,
    maxAttempts,
    remainingAttempts,
    answerRevealRule: effectiveRevealRule,
    timeLimitEnabled,
    timeLimitMinutes: timeLimitEnabled ? timeLimitMinutes : null,
    availableFrom: assessment.availableFrom?.toISOString() ?? null,
    dueAt: dueAt?.toISOString() ?? null,
    linkedCourse,
    lockedReason,
    canTake: lockedReason === null,
    session,
    serverTime: now.toISOString(),
    questionCount: specQuestions.length,
    questions,
    attempts: attempts.map((a) => {
      const scoreDec = a.scoreExact ?? new Prisma.Decimal(a.score);
      const maxScoreDec = a.maxScoreExact ?? new Prisma.Decimal(a.maxScore);
      const scoreNum = Number(scoreDec);
      const maxScoreNum = Number(maxScoreDec);
      const percent =
        maxScoreNum > 0
          ? Math.round((scoreNum / maxScoreNum) * 1000) / 10
          : 100;
      const legacyDetailsUnavailable = !a.versionId || !a.version;
      const revealRule = a.version
        ? stricterRevealRule(
            assessment.answerRevealRule,
            a.version.answerRevealRule,
          )
        : assessment.answerRevealRule;
      return {
        id: a.id,
        versionId: a.versionId,
        legacyDetailsUnavailable,
        score: scoreNum,
        maxScore: maxScoreNum,
        percent,
        passed: a.passed,
        revealAnswers: legacyDetailsUnavailable
          ? false
          : shouldRevealAnswers(revealRule, a.passed, scoreDec, maxScoreDec),
        submittedAt: a.submittedAt.toISOString(),
      };
    }),
  };
}

export function projectLegacyAttemptReview(params: {
  attemptId: string;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  submittedAt: Date;
  assessment: {
    passScore: number;
    graded: boolean;
    allowRetake: boolean;
    answerRevealRule: AnswerRevealRule;
  };
  canRetake: boolean;
  remainingAttempts: number | null;
}) {
  return {
    attemptId: params.attemptId,
    versionId: null,
    legacyDetailsUnavailable: true,
    score: params.score,
    maxScore: params.maxScore,
    percent: params.percent,
    passed: params.passed,
    passScore: params.assessment.passScore,
    graded: params.assessment.graded,
    allowRetake: params.assessment.allowRetake,
    canRetake: params.canRetake,
    remainingAttempts: params.remainingAttempts,
    answerRevealRule: params.assessment.answerRevealRule,
    revealAnswers: false,
    submittedAt: params.submittedAt.toISOString(),
    results: [],
  };
}
