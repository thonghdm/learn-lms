import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  assertExtendDeadlineAllowed,
  assertFutureResubmitDeadline,
  assertGrantAttemptsAllowed,
  assertReopenSubmissionAllowed,
  assertReviewableSubmissionState,
  computeReviewResubmitDueAt,
} from './homework-review-policy';

describe('homework-review-policy', () => {
  it('requires SUBMITTED state for review', () => {
    expect(() => assertReviewableSubmissionState('SUBMITTED')).not.toThrow();
    expect(() => assertReviewableSubmissionState('RETURNED')).toThrow(
      ConflictException,
    );
  });

  it('computes resubmitDueAt only for RETURNED with dueAt', () => {
    const now = new Date('2026-12-19T10:00:00.000Z');
    const dueEarly = new Date('2026-12-20T10:00:00.000Z');
    const dueLate = new Date('2026-12-30T10:00:00.000Z');

    expect(computeReviewResubmitDueAt('APPROVED', dueLate, 7, now)).toBeNull();
    expect(computeReviewResubmitDueAt('RETURNED', null, 7, now)).toBeNull();
    expect(
      computeReviewResubmitDueAt('RETURNED', dueEarly, 7, now)?.toISOString(),
    ).toBe('2026-12-26T10:00:00.000Z');
    expect(
      computeReviewResubmitDueAt('RETURNED', dueLate, 7, now)?.toISOString(),
    ).toBe('2026-12-30T10:00:00.000Z');
  });

  it('enforces RETURNED and finite maxAttempts for grantAttempts', () => {
    expect(() => assertGrantAttemptsAllowed('RETURNED', 3)).not.toThrow();
    expect(() => assertGrantAttemptsAllowed('SUBMITTED', 3)).toThrow(
      ConflictException,
    );
    expect(() => assertGrantAttemptsAllowed('RETURNED', null)).toThrow(
      ConflictException,
    );
  });

  it('enforces future resubmit deadline', () => {
    const now = Date.parse('2026-12-19T10:00:00.000Z');
    expect(() =>
      assertFutureResubmitDeadline('2026-12-19T09:59:59.000Z', now),
    ).toThrow(BadRequestException);
    expect(
      assertFutureResubmitDeadline(
        '2026-12-20T10:00:00.000Z',
        now,
      ).toISOString(),
    ).toBe('2026-12-20T10:00:00.000Z');
  });

  it('enforces reopen status and attempt-limit rules', () => {
    expect(() =>
      assertReopenSubmissionAllowed({
        currentStatus: 'SUBMITTED',
        currentAttemptNumber: 1,
        additionalAttemptsGranted: 0,
        assignment: { maxAttempts: 2 },
      }),
    ).toThrow(ConflictException);

    expect(() =>
      assertReopenSubmissionAllowed({
        currentStatus: 'APPROVED',
        currentAttemptNumber: 2,
        additionalAttemptsGranted: 0,
        assignment: { maxAttempts: 2 },
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      assertReopenSubmissionAllowed(
        {
          currentStatus: 'APPROVED',
          currentAttemptNumber: 1,
          additionalAttemptsGranted: 0,
          assignment: { maxAttempts: 2 },
        },
        1,
      ),
    ).toThrow(BadRequestException);

    expect(() =>
      assertReopenSubmissionAllowed(
        {
          currentStatus: 'FAILED',
          currentAttemptNumber: 2,
          additionalAttemptsGranted: 0,
          assignment: { maxAttempts: 2 },
        },
        1,
      ),
    ).not.toThrow();
  });

  it('enforces RETURNED and strictly later deadline for extendSubmissionDeadline', () => {
    const current = new Date('2026-12-20T10:00:00.000Z');
    const earlier = new Date('2026-12-19T10:00:00.000Z');
    const later = new Date('2026-12-21T10:00:00.000Z');

    expect(() =>
      assertExtendDeadlineAllowed('APPROVED', current, later),
    ).toThrow(ConflictException);
    expect(() =>
      assertExtendDeadlineAllowed('RETURNED', current, earlier),
    ).toThrow(BadRequestException);
    expect(() =>
      assertExtendDeadlineAllowed('RETURNED', current, later),
    ).not.toThrow();
  });
});
