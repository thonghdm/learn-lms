import {
  buildSatisfactionEntries,
  buildSatisfactionSearchWhere,
  groupAndSuppressSatisfactionCohorts,
  type SatisfactionReviewRecord,
  type SatisfactionSurveyRecord,
} from './satisfaction-cohort-grouping';

function makeUser(id: string) {
  return {
    id,
    username: `user_${id}`,
    email: `${id}@example.test`,
    employeeCode: `EMP-${id}`,
    orgUnit: { nameI18n: { en: 'Sales' } },
  };
}

function makeReview(
  id: string,
  userId: string,
  options: {
    courseId?: string;
    anonymous?: boolean;
    rating?: number;
    comment?: string | null;
    surveyTemplateId?: string | null;
    updatedAt?: Date;
  } = {},
): SatisfactionReviewRecord {
  return {
    id,
    userId,
    rating: options.rating ?? 5,
    comment: options.comment ?? 'Great',
    anonymous: options.anonymous ?? true,
    surveyTemplateId: options.surveyTemplateId ?? null,
    updatedAt: options.updatedAt ?? new Date('2026-12-01T10:00:00Z'),
    answersJson: null,
    user: makeUser(userId),
    course: { id: options.courseId ?? 'course-1', title: 'Course 1' },
  };
}

function makeSurvey(
  id: string,
  userId: string,
  options: {
    courseId?: string;
    anonymous?: boolean;
    surveyTemplateId?: string | null;
    scale?: number;
    updatedAt?: Date;
  } = {},
): SatisfactionSurveyRecord {
  return {
    id,
    userId,
    anonymous: options.anonymous ?? true,
    surveyTemplateId: options.surveyTemplateId ?? 'tpl-1',
    updatedAt: options.updatedAt ?? new Date('2026-12-01T11:00:00Z'),
    answersJson:
      options.scale !== undefined
        ? [{ type: 'SCALE', value: options.scale }]
        : null,
    user: makeUser(userId),
    course: { id: options.courseId ?? 'course-1', title: 'Course 1' },
  };
}

describe('satisfaction-cohort-grouping', () => {
  it('suppresses anonymous cohort of 4 distinct learners and returns null summary instead of 0', () => {
    const reviews = ['u1', 'u2', 'u3', 'u4'].map((u, idx) =>
      makeReview(`r-${idx}`, u, { anonymous: true, rating: 5 }),
    );
    const entries = buildSatisfactionEntries(reviews, []);
    const result = groupAndSuppressSatisfactionCohorts(entries, false);

    expect(result.visibleRows).toEqual([]);
    expect(result.privacy).toEqual({
      minimumCohortSize: 5,
      anonymousSuppressed: true,
      reason: 'COHORT_TOO_SMALL',
    });
    expect(result.summary).toEqual({
      averageRating: null,
      npsScore: null,
      totalResponses: null,
    });
  });

  it('keeps anonymous summary for 5 distinct learners while never exposing anonymous PII rows', () => {
    const reviews = ['u1', 'u2', 'u3', 'u4', 'u5'].map((u, idx) =>
      makeReview(`r-${idx}`, u, { anonymous: true, rating: 4 }),
    );
    const entries = buildSatisfactionEntries(reviews, []);
    const result = groupAndSuppressSatisfactionCohorts(entries, false);

    expect(result.visibleRows).toEqual([]);
    expect(result.privacy).toEqual({
      minimumCohortSize: 5,
      anonymousSuppressed: false,
      reason: null,
    });
    expect(result.summary).toEqual({
      averageRating: 4,
      npsScore: 0,
      totalResponses: 5,
    });
    for (const entry of entries) {
      expect(entry.row.id).toBeNull();
      expect(entry.row.userId).toBeNull();
      expect(entry.row.username).toBeNull();
      expect(entry.row.email).toBeNull();
      expect(entry.row.employeeCode).toBeNull();
      expect(entry.row.orgUnitName).toBeNull();
      expect(entry.row.comment).toBeNull();
      expect(entry.row.submittedAt).toBeNull();
    }
  });

  it('does not count duplicate rows from the same learner toward the 5-learner threshold', () => {
    const reviews = [
      makeReview('r-1', 'u1', { courseId: 'c1', anonymous: true }),
      makeReview('r-2', 'u2', { courseId: 'c1', anonymous: true }),
      makeReview('r-3', 'u3', { courseId: 'c1', anonymous: true }),
      makeReview('r-4', 'u4', { courseId: 'c1', anonymous: true }),
      makeReview('r-5', 'u1', { courseId: 'c2', anonymous: true }),
    ];
    const entries = buildSatisfactionEntries(reviews, []);
    const result = groupAndSuppressSatisfactionCohorts(entries, false);

    expect(result.privacy.anonymousSuppressed).toBe(true);
    expect(result.summary).toEqual({
      averageRating: null,
      npsScore: null,
      totalResponses: null,
    });
  });

  it('suppresses all anonymous cohorts when any sub-cohort has 1..4 distinct learners (complementary protection)', () => {
    const bigCohort = ['u1', 'u2', 'u3', 'u4', 'u5'].map((u, i) =>
      makeReview(`big-${i}`, u, { courseId: 'c-big', anonymous: true }),
    );
    const smallCohort = [
      makeReview('small-1', 'u6', { courseId: 'c-small', anonymous: true }),
    ];
    const entries = buildSatisfactionEntries(
      [...bigCohort, ...smallCohort],
      [],
    );
    const result = groupAndSuppressSatisfactionCohorts(entries, false);

    expect(result.privacy.anonymousSuppressed).toBe(true);
    expect(result.summary).toEqual({
      averageRating: null,
      npsScore: null,
      totalResponses: null,
    });
  });

  it('separates review and survey when privacy modes differ and pairs when same privacy', () => {
    const review = makeReview('r-1', 'u1', { anonymous: false, rating: 5 });
    const surveyDiff = makeSurvey('s-1', 'u1', { anonymous: true, scale: 10 });
    const reviewSame = makeReview('r-2', 'u2', { anonymous: false, rating: 4 });
    const surveySame = makeSurvey('s-2', 'u2', { anonymous: false, scale: 9 });

    const entries = buildSatisfactionEntries(
      [review, reviewSame],
      [surveyDiff, surveySame],
    );
    expect(entries).toHaveLength(3);
    const u2Entry = entries.find((e) => e.userId === 'u2');
    expect(u2Entry?.row.npsScore).toBe(9);
    expect(u2Entry?.row.npsCategory).toBe('PROMOTER');
  });

  it('preserves numeric zero summary when zero responses exist without suppression', () => {
    const result = groupAndSuppressSatisfactionCohorts([], false);
    expect(result.privacy.anonymousSuppressed).toBe(false);
    expect(result.summary).toEqual({
      averageRating: 0,
      npsScore: 0,
      totalResponses: 0,
    });
  });

  it('restricts PII search to anonymous=false records', () => {
    expect(buildSatisfactionSearchWhere('   ')).toEqual({});
    const where = buildSatisfactionSearchWhere('alice');
    expect(where).toEqual({
      OR: [
        { course: { title: { contains: 'alice', mode: 'insensitive' } } },
        {
          anonymous: false,
          user: {
            OR: [
              { username: { contains: 'alice', mode: 'insensitive' } },
              { email: { contains: 'alice', mode: 'insensitive' } },
              { firstName: { contains: 'alice', mode: 'insensitive' } },
              { lastName: { contains: 'alice', mode: 'insensitive' } },
              { employeeCode: { contains: 'alice', mode: 'insensitive' } },
            ],
          },
        },
      ],
    });
  });
});
