import { BadRequestException, ConflictException } from '@nestjs/common';

export function assertReviewableSubmissionState(currentStatus: string): void {
  if (currentStatus !== 'SUBMITTED') {
    throw new ConflictException(
      'Only the current submitted attempt can be reviewed',
    );
  }
}

export function computeReviewResubmitDueAt(
  status: string,
  assignmentDueAt: Date | null,
  resubmitDays: number,
  now: Date,
): Date | null {
  if (status !== 'RETURNED' || !assignmentDueAt) {
    return null;
  }
  return new Date(
    Math.max(
      assignmentDueAt.getTime(),
      now.getTime() + resubmitDays * 24 * 60 * 60 * 1000,
    ),
  );
}

export function assertGrantAttemptsAllowed(
  currentStatus: string,
  maxAttempts: number | null,
): void {
  if (currentStatus !== 'RETURNED' || maxAttempts === null) {
    throw new ConflictException(
      'A returned submission with a finite attempt limit is required',
    );
  }
}

export function assertFutureResubmitDeadline(
  resubmitDueAtInput: string | Date,
  nowMs = Date.now(),
): Date {
  const resubmitDueAt =
    resubmitDueAtInput instanceof Date
      ? resubmitDueAtInput
      : new Date(resubmitDueAtInput);
  if (resubmitDueAt.getTime() <= nowMs) {
    throw new BadRequestException('Choose a future resubmission deadline');
  }
  return resubmitDueAt;
}

export function assertReopenSubmissionAllowed(
  submission: {
    currentStatus: string;
    currentAttemptNumber: number;
    additionalAttemptsGranted: number;
    assignment: { maxAttempts: number | null };
  },
  additionalAttempts?: number,
): void {
  if (
    submission.currentStatus !== 'APPROVED' &&
    submission.currentStatus !== 'FAILED'
  ) {
    throw new ConflictException(
      'Only approved or failed submissions can be reopened',
    );
  }
  const maxAttempts = submission.assignment.maxAttempts;
  const hasReachedLimit =
    maxAttempts !== null &&
    submission.currentAttemptNumber >=
      maxAttempts + submission.additionalAttemptsGranted;

  if (hasReachedLimit && additionalAttempts === undefined) {
    throw new BadRequestException(
      'Grant additional attempts to reopen this submission',
    );
  }
  if (!hasReachedLimit && additionalAttempts !== undefined) {
    throw new BadRequestException(
      'Additional attempts can only be granted after reaching the configured limit',
    );
  }
  if (maxAttempts === null && additionalAttempts !== undefined) {
    throw new BadRequestException(
      'This assignment does not have a configured attempt limit',
    );
  }
}

export function assertExtendDeadlineAllowed(
  currentStatus: string,
  currentResubmitDueAt: Date | null | undefined,
  nextResubmitDueAt: Date,
): void {
  if (currentStatus !== 'RETURNED') {
    throw new ConflictException(
      'Only returned submissions can have their deadline extended',
    );
  }
  if (
    currentResubmitDueAt &&
    nextResubmitDueAt.getTime() <= currentResubmitDueAt.getTime()
  ) {
    throw new BadRequestException(
      'The new deadline must be later than the current deadline',
    );
  }
}
