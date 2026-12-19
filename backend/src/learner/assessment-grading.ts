import { AnswerRevealRule, Prisma } from '@prisma/client';
import { stricterRevealRule } from '../admin/assessments/assessment-snapshot.helper';
import { shouldRevealAnswers } from './assessment-visibility-policy';

export interface GradableVersionQuestion {
  id: string;
  sourceQuestionId: string | null;
  points: Prisma.Decimal | number | string;
  correctIndicesJson: unknown;
  explanation: string | null;
}

export interface GradedQuestionDetail {
  questionId: string;
  correct: boolean;
  selectedIndices: number[];
  correctIndices: number[];
  explanation: string | null;
  points: number;
  earnedPoints: number;
}

export interface ScoredAssessmentAttempt {
  scoreDecimal: Prisma.Decimal;
  maxScoreDecimal: Prisma.Decimal;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  gradedDetails: GradedQuestionDetail[];
}

export function normalizeAnswerIndices(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => Number(item))
        .filter((num) => Number.isInteger(num) && num >= 0),
    ),
  ).sort((a, b) => a - b);
}

export function scoreAssessmentAttempt(
  questions: GradableVersionQuestion[],
  answersInput: Record<string, unknown>,
  graded: boolean,
  passScore: Prisma.Decimal | number | string,
): ScoredAssessmentAttempt {
  let scoreDecimal = new Prisma.Decimal(0);
  let maxScoreDecimal = new Prisma.Decimal(0);

  const gradedDetails = questions.map((q) => {
    const qKey = q.sourceQuestionId ?? q.id;
    const correctIndices = normalizeAnswerIndices(q.correctIndicesJson);
    const selectedIndices = normalizeAnswerIndices(answersInput[qKey]);
    const isCorrect =
      correctIndices.length === selectedIndices.length &&
      correctIndices.every((val, idx) => val === selectedIndices[idx]);
    const pts = new Prisma.Decimal(q.points);
    const earned = isCorrect ? pts : new Prisma.Decimal(0);
    scoreDecimal = scoreDecimal.plus(earned);
    maxScoreDecimal = maxScoreDecimal.plus(pts);
    return {
      questionId: qKey,
      correct: isCorrect,
      selectedIndices,
      correctIndices,
      explanation: q.explanation ?? null,
      points: Number(pts),
      earnedPoints: Number(earned),
    };
  });

  const score = Number(scoreDecimal);
  const maxScore = Number(maxScoreDecimal);
  const percent =
    maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 100;
  const passed = !graded || scoreDecimal.greaterThanOrEqualTo(passScore);

  return {
    scoreDecimal,
    maxScoreDecimal,
    score,
    maxScore,
    percent,
    passed,
    gradedDetails,
  };
}

export function formatResultItems(
  gradedDetails: GradedQuestionDetail[],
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

export function projectAttemptReview(params: {
  attemptId: string;
  versionId: string;
  score: number;
  maxScore: number;
  scoreDecimal: Prisma.Decimal;
  maxScoreDecimal: Prisma.Decimal;
  percent: number;
  passed: boolean;
  submittedAt: Date;
  assessmentAnswerRevealRule: AnswerRevealRule;
  allowRetake: boolean;
  version: {
    passScore: Prisma.Decimal | number | string;
    graded: boolean;
    answerRevealRule: AnswerRevealRule;
  };
  canRetake: boolean;
  remainingAttempts: number | null;
  gradedDetails: GradedQuestionDetail[];
}) {
  const effectiveRevealRule = stricterRevealRule(
    params.assessmentAnswerRevealRule,
    params.version.answerRevealRule,
  );
  const revealAnswers = shouldRevealAnswers(
    effectiveRevealRule,
    params.passed,
    params.scoreDecimal,
    params.maxScoreDecimal,
  );

  return {
    attemptId: params.attemptId,
    versionId: params.versionId,
    legacyDetailsUnavailable: false,
    score: params.score,
    maxScore: params.maxScore,
    percent: params.percent,
    passed: params.passed,
    passScore: Number(params.version.passScore),
    graded: params.version.graded,
    allowRetake: params.allowRetake,
    canRetake: params.canRetake,
    remainingAttempts: params.remainingAttempts,
    answerRevealRule: effectiveRevealRule,
    revealAnswers,
    submittedAt: params.submittedAt.toISOString(),
    results: formatResultItems(params.gradedDetails, revealAnswers),
  };
}
