import {
  HOMEWORK_SUBMISSION_CSV_HEADERS,
  projectHomeworkSubmissionCsvRows,
  type HomeworkSubmissionCsvItem,
} from './submission-csv-rows';

describe('projectHomeworkSubmissionCsvRows', () => {
  it('returns only the exact ten headings in order when items is empty', () => {
    const rows = projectHomeworkSubmissionCsvRows([]);
    expect(rows).toEqual([
      [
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
      ],
    ]);
    expect(rows[0]).toEqual([...HOMEWORK_SUBMISSION_CSV_HEADERS]);
  });

  it('projects normal, optional, null, Date, string, unicode, and formula-like values without mutating input', () => {
    const submittedDate = new Date('2026-06-02T11:30:00.000Z');
    const items: HomeworkSubmissionCsvItem[] = [
      {
        assignment: { title: 'Default homework' },
        learner: {
          username: 'nguyen.a',
          employeeCode: '=1+1',
          firstName: 'Nguyễn',
          lastName: 'Trần 測試',
          orgUnit: { code: 'OPS-01' },
        },
        status: 'APPROVED',
        submission: {
          currentAttempt: {
            attemptNumber: 2,
            submittedAt: submittedDate,
            reviewNote: 'Well done',
          },
        },
      },
      {
        assignment: { title: 'Essay 2' },
        learner: {
          username: 'learner.b',
          employeeCode: null,
          firstName: null,
          lastName: null,
          orgUnit: null,
        },
        status: 'NOT_SUBMITTED',
        submission: null,
      },
      {
        assignment: { title: 'Essay 3' },
        learner: {
          username: 'learner.c',
        },
        status: 'RETURNED',
        submission: {
          currentAttempt: {
            attemptNumber: 1,
            submittedAt: '2026-06-03T08:00:00.000Z',
            reviewNote: null,
          },
        },
      },
    ];
    const snapshot = structuredClone(items);

    const rows = projectHomeworkSubmissionCsvRows(items);

    expect(rows).toEqual([
      [...HOMEWORK_SUBMISSION_CSV_HEADERS],
      [
        'Default homework',
        'nguyen.a',
        '=1+1',
        'Nguyễn',
        'Trần 測試',
        'OPS-01',
        'APPROVED',
        2,
        '2026-06-02T11:30:00.000Z',
        'Well done',
      ],
      [
        'Essay 2',
        'learner.b',
        null,
        null,
        null,
        undefined,
        'NOT_SUBMITTED',
        undefined,
        undefined,
        undefined,
      ],
      [
        'Essay 3',
        'learner.c',
        undefined,
        undefined,
        undefined,
        undefined,
        'RETURNED',
        1,
        '2026-06-03T08:00:00.000Z',
        null,
      ],
    ]);
    expect(items).toEqual(snapshot);
  });
});
