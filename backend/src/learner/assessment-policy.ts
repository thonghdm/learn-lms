import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const academicAssessment = {
  courseLinks: {
    none: { course: { organizationId: { not: 'default-academic' } } },
  },
};

export function expiredTimedAttempts(
  timer: { expiredCount: number; expiresAt: Date | null } | null | undefined,
  now: Date,
) {
  return (
    (timer?.expiredCount ?? 0) +
    Number(Boolean(timer?.expiresAt && timer.expiresAt <= now))
  );
}

export function attemptQuota(
  allowRetake: boolean,
  usedAttempts: number,
  additionalAttemptsGranted: number,
) {
  const maxAttempts = allowRetake
    ? null
    : 1 + additionalAttemptsGranted;
  const remainingAttempts =
    maxAttempts === null ? null : Math.max(0, maxAttempts - usedAttempts);
  return { maxAttempts, remainingAttempts };
}

export function assessmentEligibility(
  assessment: { availableFrom: Date | null; allowRetake: boolean },
  dueAt: Date | null,
  usedAttempts: number,
  additionalAttemptsGranted: number,
  now: Date,
) {
  const { maxAttempts, remainingAttempts } = attemptQuota(
    assessment.allowRetake, usedAttempts, additionalAttemptsGranted,
  );
  const isScheduled = Boolean(
    assessment.availableFrom && assessment.availableFrom > now,
  );
  const overdue = Boolean(dueAt && dueAt < now);
  const canTake = !isScheduled && !overdue && remainingAttempts !== 0;
  return { maxAttempts, remainingAttempts, isScheduled, overdue, canTake };
}

type ExamQuestion = {
  id: string;
  type: string;
  optionsJson: unknown;
  correctIndicesJson: unknown;
};

function validSelection(question: ExamQuestion, indices: unknown) {
  const options = question.optionsJson;
  return (
    Array.isArray(options) &&
    Array.isArray(indices) &&
    indices.length <=
      (question.type === 'MULTIPLE_CHOICE' ? options.length : 1) &&
    indices.every((i) => Number.isInteger(i) && i >= 0 && i < options.length) &&
    new Set(indices).size === indices.length
  );
}

export function validateExamAnswers(
  questions: { question: ExamQuestion; points: number }[],
  answers: Record<string, number[]>,
) {
  const byId = new Map(
    questions.map(({ question }) => [question.id, question]),
  );
  if (
    !questions.length ||
    byId.size !== questions.length ||
    questions.some(
      ({ question, points }) =>
        !Number.isFinite(points) ||
        points < 0 ||
        !Array.isArray(question.optionsJson) ||
        question.optionsJson.length < 2 ||
        !question.optionsJson.every((option) => typeof option === 'string') ||
        !Array.isArray(question.correctIndicesJson) ||
        !question.correctIndicesJson.length ||
        !validSelection(question, question.correctIndicesJson),
    )
  )
    throw new ForbiddenException('Invalid assessment configuration');
  for (const [id, indices] of Object.entries(answers)) {
    const question = byId.get(id);
    if (!question || !validSelection(question, indices))
      throw new BadRequestException('Invalid assessment answer');
  }
}

export function accessibleAssessmentIds(
  links: {
    courseId: string;
    placement: string;
    chapter: { order: number } | null;
    assessment: { id: string; visibility: string };
  }[],
  locked: (id: string, order: number, post?: boolean) => boolean,
) {
  const accessible = new Set<string>();
  for (const link of links) {
    const blocked =
      link.placement === 'POST_COURSE'
        ? locked(link.courseId, Infinity, true)
        : link.placement === 'CHAPTER' &&
          link.chapter &&
          locked(link.courseId, link.chapter.order);
    if (!blocked || link.assessment.visibility === 'PUBLIC')
      accessible.add(link.assessment.id);
  }
  return accessible;
}
