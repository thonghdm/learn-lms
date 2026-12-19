import { Prisma } from '@prisma/client';
import {
  formatResultItems,
  normalizeAnswerIndices,
  projectAttemptReview,
  scoreAssessmentAttempt,
} from './assessment-grading';

describe('assessment-grading', () => {
  it('normalizes indices by filtering invalid values, deduplicating, and sorting', () => {
    expect(normalizeAnswerIndices([2, 0, 2, -1, 1.5, '1', null])).toEqual([
      0, 1, 2,
    ]);
    expect(normalizeAnswerIndices('not-array')).toEqual([]);
  });

  it('scores exact Decimal points and evaluates pass threshold', () => {
    const questions = [
      {
        id: 'vq1',
        sourceQuestionId: 'q1',
        points: new Prisma.Decimal('3.3333'),
        correctIndicesJson: [0],
        explanation: 'First',
      },
      {
        id: 'vq2',
        sourceQuestionId: 'q2',
        points: new Prisma.Decimal('6.6667'),
        correctIndicesJson: [1, 2],
        explanation: 'Second',
      },
    ];

    const full = scoreAssessmentAttempt(
      questions,
      { q1: [0], q2: [2, 1] },
      true,
      new Prisma.Decimal('10'),
    );
    expect(full.scoreDecimal.toString()).toBe('10');
    expect(full.maxScoreDecimal.toString()).toBe('10');
    expect(full.passed).toBe(true);
    expect(full.percent).toBe(100);

    const partial = scoreAssessmentAttempt(
      questions,
      { q1: [0], q2: [1] },
      true,
      new Prisma.Decimal('5'),
    );
    expect(partial.scoreDecimal.toString()).toBe('3.3333');
    expect(partial.passed).toBe(false);
  });

  it('hides answer details when revealAnswers is false and reveals when true', () => {
    const details = [
      {
        questionId: 'q1',
        correct: true,
        selectedIndices: [0],
        correctIndices: [0],
        explanation: 'Exp',
        points: 5,
        earnedPoints: 5,
      },
    ];

    expect(formatResultItems(details, false)).toEqual([
      { questionId: 'q1', selectedIndices: [0], points: 5 },
    ]);
    expect(formatResultItems(details, true)).toEqual([
      {
        questionId: 'q1',
        selectedIndices: [0],
        points: 5,
        correct: true,
        earnedPoints: 5,
        correctIndices: [0],
        explanation: 'Exp',
      },
    ]);
  });

  it('projects attempt review with stricter reveal rule', () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const review = projectAttemptReview({
      attemptId: 'att1',
      versionId: 'v1',
      score: 8,
      maxScore: 10,
      scoreDecimal: new Prisma.Decimal(8),
      maxScoreDecimal: new Prisma.Decimal(10),
      percent: 80,
      passed: true,
      submittedAt: now,
      assessmentAnswerRevealRule: 'ALWAYS',
      allowRetake: true,
      version: {
        passScore: new Prisma.Decimal(5),
        graded: true,
        answerRevealRule: 'AFTER_PERFECT',
      },
      canRetake: true,
      remainingAttempts: null,
      gradedDetails: [
        {
          questionId: 'q1',
          correct: true,
          selectedIndices: [0],
          correctIndices: [0],
          explanation: 'Exp',
          points: 8,
          earnedPoints: 8,
        },
      ],
    });

    expect(review.answerRevealRule).toBe('AFTER_PERFECT');
    expect(review.revealAnswers).toBe(false);
    expect(review.results[0]).not.toHaveProperty('correctIndices');
  });
});
