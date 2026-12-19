export const HOMEWORK_SUBMISSION_CSV_HEADERS = [
  'Assignment',
  'Username',
  'Employee code',
  'First name',
  'Last name',
  'Org unit',
  'Status',
  'Attempt',
  'Submitted at',
  'Review note',
] as const;

export interface HomeworkSubmissionCsvItem {
  readonly assignment: {
    readonly title: unknown;
  };
  readonly learner: {
    readonly username: unknown;
    readonly employeeCode?: unknown;
    readonly firstName?: unknown;
    readonly lastName?: unknown;
    readonly orgUnit?: {
      readonly code?: unknown;
    } | null;
  };
  readonly status: unknown;
  readonly submission?: {
    readonly currentAttempt?: {
      readonly attemptNumber?: unknown;
      readonly submittedAt?: unknown;
      readonly reviewNote?: unknown;
    } | null;
  } | null;
}

export function projectHomeworkSubmissionCsvRows(
  items: readonly HomeworkSubmissionCsvItem[],
): unknown[][] {
  return [
    [...HOMEWORK_SUBMISSION_CSV_HEADERS],
    ...items.map((item) => [
      item.assignment.title,
      item.learner.username,
      item.learner.employeeCode,
      item.learner.firstName,
      item.learner.lastName,
      item.learner.orgUnit?.code,
      item.status,
      item.submission?.currentAttempt?.attemptNumber,
      item.submission?.currentAttempt?.submittedAt instanceof Date
        ? item.submission.currentAttempt.submittedAt.toISOString()
        : item.submission?.currentAttempt?.submittedAt,
      item.submission?.currentAttempt?.reviewNote,
    ]),
  ];
}
