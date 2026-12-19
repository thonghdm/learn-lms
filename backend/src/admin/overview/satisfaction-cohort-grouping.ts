import { Prisma } from '@prisma/client';
import {
  MIN_ANONYMOUS_COHORT,
  isAnonymousCohortSuppressed,
} from '../../learner/feedback-privacy';
import { ReportCsvRow } from './report-csv';
import {
  ratingNpsCategory,
  satisfactionSummary,
  scaleNpsCategory,
  scaleValue,
} from './satisfaction-metrics';

export interface SatisfactionReportUser {
  id: string;
  username: string | null;
  email: string | null;
  employeeCode: string | null;
  orgUnit: { nameI18n: Prisma.JsonValue | null } | null;
}

export interface SatisfactionCourseRef {
  id: string;
  title: string;
}

export interface SatisfactionReviewRecord {
  id: string;
  rating: number | null;
  comment: string | null;
  anonymous: boolean;
  surveyTemplateId: string | null;
  updatedAt: Date;
  userId: string;
  answersJson: unknown;
  user: SatisfactionReportUser;
  course: SatisfactionCourseRef;
}

export interface SatisfactionSurveyRecord {
  id: string;
  anonymous: boolean;
  surveyTemplateId: string | null;
  updatedAt: Date;
  userId: string;
  answersJson: unknown;
  user: SatisfactionReportUser;
  course: SatisfactionCourseRef;
}

export interface SatisfactionEntry {
  userId: string;
  courseId: string;
  cohortKey: string;
  anonymous: boolean;
  submittedAt: Date;
  sortId: string;
  rating: number | null;
  row: ReportCsvRow;
}

export interface SatisfactionGroupingResult {
  visibleRows: ReportCsvRow[];
  summary: {
    averageRating: number | null;
    npsScore: number | null;
    totalResponses: number | null;
  };
  privacy: {
    minimumCohortSize: number;
    anonymousSuppressed: boolean;
    reason: 'COHORT_TOO_SMALL' | null;
  };
}

export const SATISFACTION_CSV_EMPTY_COLUMNS = [
  'courseId',
  'courseTitle',
  'employeeCode',
  'orgUnitName',
  'rating',
  'npsScore',
  'submittedAt',
];

export function buildSatisfactionSearchWhere(search?: string) {
  const trimmed = search?.trim();
  if (!trimmed) {
    return {};
  }
  return {
    OR: [
      {
        course: {
          title: { contains: trimmed, mode: 'insensitive' as const },
        },
      },
      {
        anonymous: false,
        user: {
          OR: [
            'username',
            'email',
            'firstName',
            'lastName',
            'employeeCode',
          ].map((field) => ({
            [field]: { contains: trimmed, mode: 'insensitive' as const },
          })),
        },
      },
    ],
  };
}

export function projectSatisfactionEntry(
  id: string,
  user: SatisfactionReportUser,
  course: SatisfactionCourseRef,
  surveyTemplateId: string | null,
  anonymous: boolean,
  rating: number | null,
  comment: string | null,
  scale: number | null,
  submittedAt: Date,
): SatisfactionEntry {
  return {
    userId: user.id,
    courseId: course.id,
    cohortKey: `${course.id}:${surveyTemplateId ?? '__review__'}`,
    anonymous,
    submittedAt,
    sortId: id,
    rating,
    row: {
      id: anonymous ? null : id,
      userId: anonymous ? null : user.id,
      username: anonymous ? null : user.username,
      email: anonymous ? null : user.email,
      employeeCode: anonymous ? null : user.employeeCode,
      orgUnitName: anonymous ? null : (user.orgUnit?.nameI18n ?? null),
      anonymous,
      courseId: course.id,
      courseTitle: course.title,
      rating,
      comment: anonymous ? null : comment,
      npsScore: scale ?? (rating !== null ? rating : null),
      npsCategory:
        scale !== null
          ? scaleNpsCategory(scale)
          : rating !== null
            ? ratingNpsCategory(rating)
            : null,
      submittedAt: anonymous ? null : submittedAt,
    },
  };
}

export function buildSatisfactionEntries(
  reviews: readonly SatisfactionReviewRecord[],
  surveys: readonly SatisfactionSurveyRecord[],
): SatisfactionEntry[] {
  const surveyByKey = new Map(
    surveys.map((s) => [`${s.userId}:${s.course.id}`, s]),
  );
  const combinedSurveyKeys = new Set<string>();
  const entries: SatisfactionEntry[] = [];

  for (const r of reviews) {
    const key = `${r.userId}:${r.course.id}`;
    const survey = surveyByKey.get(key);
    const samePrivacy = Boolean(survey && survey.anonymous === r.anonymous);
    if (samePrivacy) {
      combinedSurveyKeys.add(key);
    }
    const scale = samePrivacy
      ? (scaleValue(survey?.answersJson) ?? scaleValue(r.answersJson))
      : scaleValue(r.answersJson);
    entries.push(
      projectSatisfactionEntry(
        r.id,
        r.user,
        r.course,
        (samePrivacy ? survey?.surveyTemplateId : null) ??
          r.surveyTemplateId ??
          null,
        r.anonymous,
        r.rating,
        r.comment,
        scale,
        r.updatedAt,
      ),
    );
  }

  for (const s of surveys) {
    if (combinedSurveyKeys.has(`${s.userId}:${s.course.id}`)) continue;
    entries.push(
      projectSatisfactionEntry(
        s.id,
        s.user,
        s.course,
        s.surveyTemplateId,
        s.anonymous,
        null,
        null,
        scaleValue(s.answersJson),
        s.updatedAt,
      ),
    );
  }

  return entries;
}

export function groupAndSuppressSatisfactionCohorts(
  entries: readonly SatisfactionEntry[],
  restrictAnonymous: boolean,
): SatisfactionGroupingResult {
  const identified = entries
    .filter((e) => !e.anonymous)
    .sort(
      (a, b) =>
        b.submittedAt.getTime() - a.submittedAt.getTime() ||
        a.sortId.localeCompare(b.sortId),
    );

  const anonymous = entries.filter((e) => e.anonymous);
  const distinctAnonOverall = new Set(anonymous.map((e) => e.userId)).size;
  const anonUsersByCohort = new Map<string, Set<string>>();
  for (const entry of anonymous) {
    let bucket = anonUsersByCohort.get(entry.cohortKey);
    if (!bucket) {
      bucket = new Set<string>();
      anonUsersByCohort.set(entry.cohortKey, bucket);
    }
    bucket.add(entry.userId);
  }

  const hasSmallGroup = [...anonUsersByCohort.values()].some((group) =>
    isAnonymousCohortSuppressed(group.size),
  );
  const eligibleAnonymous =
    hasSmallGroup || distinctAnonOverall < MIN_ANONYMOUS_COHORT
      ? []
      : anonymous;

  const anonymousSuppressed =
    restrictAnonymous || eligibleAnonymous.length < anonymous.length;
  const visibleEntries = [...identified, ...eligibleAnonymous];
  const visibleRows = identified.map((e) => e.row);

  const summary =
    anonymousSuppressed && visibleRows.length === 0
      ? {
          averageRating: null,
          npsScore: null,
          totalResponses: null,
        }
      : satisfactionSummary(visibleEntries.map((entry) => entry.row));

  return {
    visibleRows,
    summary,
    privacy: {
      minimumCohortSize: MIN_ANONYMOUS_COHORT,
      anonymousSuppressed,
      reason: anonymousSuppressed ? 'COHORT_TOO_SMALL' : null,
    },
  };
}
