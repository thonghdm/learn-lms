import { Prisma } from '@prisma/client';
import {
  buildOrgUnitAncestorIds,
  isAssessmentSessionActive,
  isAssessmentTargetMatch,
  projectAssessmentDetail,
  projectAssessmentListEntry,
  projectLegacyAttemptReview,
  resolveAssessmentDueAt,
  shouldRevealAnswers,
} from './assessment-visibility-policy';

describe('assessment-visibility-policy', () => {
  it('builds ancestor chain and guards against cycles', () => {
    const units = new Map([
      ['root', { id: 'root', parentId: null }],
      ['child', { id: 'child', parentId: 'root' }],
      ['loopA', { id: 'loopA', parentId: 'loopB' }],
      ['loopB', { id: 'loopB', parentId: 'loopA' }],
    ]);

    expect(buildOrgUnitAncestorIds('child', units)).toEqual(['child', 'root']);
    expect(buildOrgUnitAncestorIds('loopA', units)).toEqual(['loopA', 'loopB']);
    expect(buildOrgUnitAncestorIds(null, units)).toEqual([]);
  });

  it('matches targets by user, role, or orgUnit ancestor', () => {
    expect(
      isAssessmentTargetMatch(
        { userIds: ['u1'], roleIds: [], orgUnitIds: [] },
        'u1',
        [],
        [],
      ),
    ).toBe(true);
    expect(
      isAssessmentTargetMatch(
        { userIds: [], roleIds: ['r2'], orgUnitIds: [] },
        'u1',
        ['r1', 'r2'],
        [],
      ),
    ).toBe(true);
    expect(
      isAssessmentTargetMatch(
        { userIds: [], roleIds: [], orgUnitIds: ['root'] },
        'u1',
        [],
        ['child', 'root'],
      ),
    ).toBe(true);
    expect(
      isAssessmentTargetMatch(
        { userIds: ['u2'], roleIds: ['r9'], orgUnitIds: ['other'] },
        'u1',
        ['r1'],
        ['child', 'root'],
      ),
    ).toBe(false);
  });

  it('resolves earliest dueAt across matched assignments', () => {
    const d1 = new Date('2026-12-20T10:00:00.000Z');
    const d2 = new Date('2026-12-19T10:00:00.000Z');
    expect(
      resolveAssessmentDueAt([{ dueAt: null }, { dueAt: d1 }, { dueAt: d2 }]),
    ).toEqual(d2);
    expect(resolveAssessmentDueAt([{ dueAt: null }])).toBeNull();
  });

  it('checks active TIMED and UNTIMED sessions accurately', () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const future = new Date('2026-12-19T10:30:00.000Z');
    const past = new Date('2026-12-19T09:59:00.000Z');

    expect(
      isAssessmentSessionActive(
        { mode: 'TIMED', sessionId: 's1', startedAt: past, expiresAt: future },
        null,
        now,
      ).activeTimed,
    ).toBe(true);

    expect(
      isAssessmentSessionActive(
        { mode: 'TIMED', sessionId: 's1', startedAt: past, expiresAt: past },
        null,
        now,
      ).isActive,
    ).toBe(false);

    expect(
      isAssessmentSessionActive(
        { mode: 'UNTIMED', sessionId: 's2', startedAt: past, expiresAt: null },
        future,
        now,
      ).activeUntimed,
    ).toBe(true);

    expect(
      isAssessmentSessionActive(
        { mode: 'UNTIMED', sessionId: 's2', startedAt: past, expiresAt: null },
        past,
        now,
      ).isActive,
    ).toBe(false);
  });

  it('enforces exact Decimal equality for AFTER_PERFECT', () => {
    expect(shouldRevealAnswers('ALWAYS', false, 0, 10)).toBe(true);
    expect(shouldRevealAnswers('NEVER', true, 10, 10)).toBe(false);
    expect(shouldRevealAnswers('AFTER_PASS', true, 6, 10)).toBe(true);
    expect(shouldRevealAnswers('AFTER_PASS', false, 9, 10)).toBe(false);
    expect(
      shouldRevealAnswers(
        'AFTER_PERFECT',
        true,
        new Prisma.Decimal('9.9999'),
        new Prisma.Decimal('10.0000'),
      ),
    ).toBe(false);
    expect(
      shouldRevealAnswers(
        'AFTER_PERFECT',
        true,
        new Prisma.Decimal('10.0000'),
        new Prisma.Decimal('10'),
      ),
    ).toBe(true);
    expect(shouldRevealAnswers('AFTER_PERFECT', true, 0, 0)).toBe(false);
  });

  it('hides timed questions before session starts and marks legacy attempts unavailable', () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const detail = projectAssessmentDetail(
      {
        assessment: {
          id: 'a1',
          title: 'Assess',
          description: null,
          availableFrom: null,
          graded: true,
          passScore: 5,
          allowRetake: true,
          answerRevealRule: 'AFTER_PASS',
          timeLimitEnabled: true,
          timeLimitMinutes: 30,
          currentVersion: {
            id: 'v1',
            title: 'Assess v1',
            graded: true,
            passScore: new Prisma.Decimal(5),
            totalPoints: new Prisma.Decimal(10),
            answerRevealRule: 'AFTER_PERFECT',
            timeLimitEnabled: true,
            timeLimitMinutes: 30,
            questions: [
              {
                id: 'vq1',
                sourceQuestionId: 'q1',
                order: 1,
                points: new Prisma.Decimal(10),
                type: 'SINGLE_CHOICE',
                prompt: 'Q1',
                optionsJson: ['A', 'B'],
                correctIndicesJson: [0],
                explanation: null,
              },
            ],
          },
          questions: [],
        },
        dueAt: null,
        attempts: [
          {
            id: 'att-legacy',
            versionId: null,
            score: 10,
            maxScore: 10,
            scoreExact: null,
            maxScoreExact: null,
            passed: true,
            submittedAt: now,
            version: null,
          },
        ],
        additionalAttemptsGranted: 0,
        linkedCourse: null,
        timer: null,
      },
      now,
    );

    expect(detail.questions).toEqual([]);
    expect(detail.questionCount).toBe(1);
    expect(detail.answerRevealRule).toBe('AFTER_PERFECT');
    expect(detail.attempts[0].legacyDetailsUnavailable).toBe(true);
    expect(detail.attempts[0].revealAnswers).toBe(false);
  });

  it('projects list entry status and legacy attempt review', () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const item = projectAssessmentListEntry(
      {
        assessment: {
          id: 'a1',
          title: 'Quiz',
          availableFrom: null,
          passScore: 5,
          graded: true,
          allowRetake: false,
          timeLimitEnabled: false,
          timeLimitMinutes: null,
          _count: { questions: 1 },
          questions: [{ points: 10 }],
        },
        courseId: 'c1',
        courseTitle: 'Course 1',
        chapterTitle: null,
        sessionTitle: null,
        chapterOrder: null,
        placement: 'POST_COURSE',
        dueAt: null,
      },
      [{ score: 8, maxScore: 10, passed: true }],
      0,
      0,
      true,
      now,
    );
    expect(item.status).toBe('PASSED');
    expect(item.bestScore).toBe(80);
    expect(item.canTake).toBe(false);

    const legacy = projectLegacyAttemptReview({
      attemptId: 'att1',
      score: 8,
      maxScore: 10,
      percent: 80,
      passed: true,
      submittedAt: now,
      assessment: {
        passScore: 5,
        graded: true,
        allowRetake: true,
        answerRevealRule: 'ALWAYS',
      },
      canRetake: true,
      remainingAttempts: null,
    });
    expect(legacy.legacyDetailsUnavailable).toBe(true);
    expect(legacy.revealAnswers).toBe(false);
    expect(legacy.results).toEqual([]);
  });
});
