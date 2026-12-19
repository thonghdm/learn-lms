import { academicAssessment } from '../../learner/assessment-policy';
import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { pagination } from '../courses/course-builder.helpers';
import { csvCell } from '../../organizations/training-policy';
import { formatBusinessDateTime } from '../../common/business-timezone';
import { activeAcademicUser } from '../../team-center/team-scope.service';
import {
  MIN_ANONYMOUS_COHORT,
  isAnonymousCohortSuppressed,
} from '../../learner/feedback-privacy';
import { CourseProgressBatchService } from './course-progress-batch.service';
import { ReportQueryDto } from './overview.dto';
import { UnitTreeReportService, UnitTreeRow } from './unit-tree-report.service';

export interface ReportScope {
  allowedOrgUnitIds?: string[];
}

const scaleNpsCategory = (value: number) =>
  value >= 9 ? 'PROMOTER' : value >= 7 ? 'PASSIVE' : 'DETRACTOR';
const ratingNpsCategory = (rating: number) =>
  rating >= 5 ? 'PROMOTER' : rating === 4 ? 'PASSIVE' : 'DETRACTOR';
export const academic = 'default-academic';
export const academicUser: Prisma.UserWhereInput = {
  memberships: { some: { organizationId: academic } },
};
export const filterValue = (v?: string) => !!v && v !== 'ALL';
export const REPORT_CSV_MAX_ROWS = 10_000;
export type ReportName =
  'progress' | 'assessments' | 'units' | 'repeat-views' | 'satisfaction';
type Row = Record<string, unknown>;
const reportLearner = {
  id: true,
  username: true,
  email: true,
  employeeCode: true,
  orgUnit: { select: { nameI18n: true } },
} as const;
export function reportCsv(rows: Row[], emptyColumns: string[] = []) {
  if (rows.length > REPORT_CSV_MAX_ROWS)
    throw new PayloadTooLargeException('CSV row limit exceeded');
  const baseColumns = rows.length
    ? [...new Set(rows.flatMap((row) => Object.keys(row)))]
    : emptyColumns;
  const columns = baseColumns.includes('submittedAt') && !baseColumns.includes('submittedAtBusiness')
    ? baseColumns.flatMap((col) =>
        col === 'submittedAt' ? ['submittedAt', 'submittedAtBusiness'] : [col],
      )
    : baseColumns;
  const cell = (v: unknown) =>
    csvCell(
      v instanceof Date
        ? v.toISOString()
        : v && typeof v === 'object'
          ? JSON.stringify(v)
          : v,
    );
  const cellForColumn = (row: Row, col: string) => {
    if (col === 'submittedAtBusiness' && row.submittedAtBusiness === undefined) {
      return cell(
        row.submittedAt instanceof Date
          ? formatBusinessDateTime(row.submittedAt)
          : '',
      );
    }
    return cell(row[col]);
  };
  return (
    '\ufeff' +
    [
      columns.map(csvCell).join(','),
      ...rows.map((row) =>
        columns.map((c) => cellForColumn(row, c)).join(','),
      ),
    ].join('\r\n')
  );
}
@Injectable()
export class ReportDataService {
  constructor(
    private readonly db: PrismaService,
    private readonly unitTree: UnitTreeReportService,
    private readonly progressBatch: CourseProgressBatchService,
  ) {}
  validateReportQuery(name: ReportName, q: ReportQueryDto, strict = false) {
    const has = (v: unknown) => v !== undefined && v !== '';
    const hasFilter = (v?: string) => !!v && v !== 'ALL';
    if (name === 'progress') {
      if (has(q.assessmentId) || (strict && q.minViews !== undefined)) {
        throw new BadRequestException(
          'Unsupported filter for progress report',
        );
      }
      if (
        hasFilter(q.status) &&
        !['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'].includes(
          q.status!.toUpperCase(),
        )
      ) {
        throw new BadRequestException('Invalid status filter for progress report');
      }
      return;
    }
    if (name === 'assessments') {
      if (
        (strict && q.mode !== undefined) ||
        hasFilter(q.enrollmentType) ||
        (strict && q.minViews !== undefined)
      ) {
        throw new BadRequestException(
          'Unsupported filter for assessments report',
        );
      }
      if (
        hasFilter(q.status) &&
        !['PASS', 'PASSED', 'FAIL', 'FAILED'].includes(q.status!.toUpperCase())
      ) {
        throw new BadRequestException(
          'Invalid status filter for assessments report',
        );
      }
      return;
    }
    if (name === 'units') {
      if (
        (strict && q.mode !== undefined) ||
        has(q.assessmentId) ||
        hasFilter(q.enrollmentType) ||
        hasFilter(q.status) ||
        (strict && q.minViews !== undefined)
      ) {
        throw new BadRequestException('Unsupported filter for units report');
      }
      return;
    }
    if (name === 'repeat-views') {
      if (
        (strict && q.mode !== undefined) ||
        has(q.assessmentId) ||
        hasFilter(q.status)
      ) {
        throw new BadRequestException(
          'Unsupported filter for repeat-views report',
        );
      }
      return;
    }
    if (name === 'satisfaction') {
      if (
        (strict && q.mode !== undefined) ||
        has(q.assessmentId) ||
        hasFilter(q.status) ||
        (strict && q.minViews !== undefined)
      ) {
        throw new BadRequestException(
          'Unsupported filter for satisfaction report',
        );
      }
    }
  }
  private users(q: ReportQueryDto, scope?: ReportScope): Prisma.UserWhereInput {
    const search = q.search?.trim();
    return {
      ...(scope?.allowedOrgUnitIds ? activeAcademicUser : academicUser),
      ...(scope?.allowedOrgUnitIds
        ? { AND: [{ orgUnitId: { in: scope.allowedOrgUnitIds } }] }
        : {}),
      ...(filterValue(q.orgUnitId) ? { orgUnitId: q.orgUnitId } : {}),
      ...(search
        ? {
            OR: [
              'username',
              'email',
              'firstName',
              'lastName',
              'employeeCode',
            ].map((field) => ({
              [field]: { contains: search, mode: 'insensitive' },
            })),
          }
        : {}),
    };
  }
  private courses(q: ReportQueryDto): Prisma.CourseWhereInput {
    return {
      organizationId: academic,
      ...(filterValue(q.courseId) ? { id: q.courseId } : {}),
      ...(filterValue(q.enrollmentType)
        ? {
            enrollmentMode: q.enrollmentType as
              'PUBLIC' | 'ASSIGNED_ONLY' | 'APPROVAL_REQUIRED',
          }
        : {}),
    };
  }
  async report(
    name: ReportName,
    q: ReportQueryDto,
    exportCsv = false,
    scope?: ReportScope,
    strict = false,
  ) {
    if (!exportCsv) return this.readReport(name, q, false, scope, strict);
    return this.db.$transaction(async (tx) => {
      const db = tx as PrismaService;
      const progress = new CourseProgressBatchService(db);
      const tree = new UnitTreeReportService(db, progress);
      return new ReportDataService(db, tree, progress).readReport(name, q, true, scope, strict);
    }, { isolationLevel: 'RepeatableRead', timeout: 30000 });
  }

  private async readReport(
    name: ReportName,
    q: ReportQueryDto,
    exportCsv = false,
    scope?: ReportScope,
    strict = false,
  ) {
    this.validateReportQuery(name, q, strict);
    if (name === 'units') return this.unitsReport(q, exportCsv, scope);
    if (name === 'satisfaction')
      return this.satisfactionReport(q, exportCsv, scope);
    if (exportCsv && name === 'repeat-views') {
      const total = await this.repeatViewsCount(q, scope);
      if (total > REPORT_CSV_MAX_ROWS)
        throw new PayloadTooLargeException(
          `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
        );
    }
    if (name === 'repeat-views' && !exportCsv)
      return this.repeatViewsPage(q, scope);
    if (name === 'assessments' && !exportCsv)
      return this.assessmentsPage(q, scope);
    if (exportCsv && name === 'assessments') {
      const users = await this.db.user.findMany({
        where: { ...this.users(q, scope), ...activeAcademicUser },
        select: { id: true },
      });
      if (users.length > 0) {
        const total = await this.db.assessmentAttempt.count({
          where: this.assessmentsWhere(
            q,
            users.map((u) => u.id),
          ),
        });
        if (total > REPORT_CSV_MAX_ROWS) {
          throw new PayloadTooLargeException(
            `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
          );
        }
      }
    }
    const rows = await this.rows(name, q, scope, exportCsv);
    if (exportCsv && name === 'progress' && rows.length > REPORT_CSV_MAX_ROWS) {
      throw new PayloadTooLargeException(
        `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
      );
    }
    let summary: Record<string, number> = { total: rows.length };
    if (name === 'progress')
      summary = {
        total: rows.length,
        completed: rows.filter((r) => r.status === 'COMPLETED').length,
        averageProgress: rows.length
          ? rows.reduce((n, r) => n + Number(r.progress), 0) / rows.length
          : 0,
      };
    if (name === 'assessments')
      summary = {
        totalAttempts: rows.length,
        passed: rows.filter((r) => r.passed).length,
        averageScore: rows.length
          ? rows.reduce((n, r) => n + Number(r.score), 0) / rows.length
          : 0,
      };
    if (name === 'repeat-views')
      summary = {
        total: rows.length,
        totalViews: rows.reduce((n, r) => n + Number(r.viewCount), 0),
      };
    if (exportCsv)
      return reportCsv(rows, ['employeeCode', 'orgUnitName', 'id']);
    const { page, pageSize } = q;
    return {
      summary,
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      pagination: pagination(page, pageSize, rows.length),
    };
  }
  private assessmentsWhere(
    q: ReportQueryDto,
    userIds: string[],
  ): Prisma.AssessmentAttemptWhereInput {
    return {
      userId: { in: userIds },
      ...(filterValue(q.assessmentId)
        ? { assessmentId: q.assessmentId }
        : {}),
      ...(filterValue(q.status) && q.status !== 'ALL'
        ? { passed: ['PASS', 'PASSED'].includes(q.status!.toUpperCase()) }
        : {}),
      assessment: {
        ...academicAssessment,
        AND: [
          {
            OR: [
              { courseLinks: { none: {} } },
              {
                courseLinks: {
                  some: { course: { organizationId: academic } },
                },
              },
            ],
          },
          ...(filterValue(q.courseId)
            ? [
                {
                  courseLinks: {
                    some: {
                      courseId: q.courseId,
                      course: { organizationId: academic },
                    },
                  },
                },
              ]
            : []),
        ],
      },
    };
  }
  private async assessmentsPage(q: ReportQueryDto, scope?: ReportScope) {
    const users = await this.db.user.findMany({
      where: { ...this.users(q, scope), ...activeAcademicUser },
      select: reportLearner,
    });
    if (!users.length) {
      return {
        summary: { totalAttempts: 0, passed: 0, averageScore: 0 },
        items: [],
        pagination: pagination(q.page, q.pageSize, 0),
      };
    }
    const userMap = new Map(users.map((u) => [u.id, u]));
    const where = this.assessmentsWhere(
      q,
      users.map((u) => u.id),
    );
    const [totalAttempts, passed, aggregate, rows] = await Promise.all([
      this.db.assessmentAttempt.count({ where }),
      this.db.assessmentAttempt.count({ where: { ...where, passed: true } }),
      this.db.assessmentAttempt.aggregate({ where, _avg: { score: true } }),
      this.db.assessmentAttempt.findMany({
        where,
        select: {
          id: true,
          userId: true,
          score: true,
          maxScore: true,
          passed: true,
          submittedAt: true,
          assessment: { select: { id: true, title: true } },
        },
        orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      summary: {
        totalAttempts,
        passed,
        averageScore: aggregate._avg.score ?? 0,
      },
      items: rows.map((r) => {
        const user = userMap.get(r.userId)!;
        return {
          id: r.id,
          userId: r.userId,
          username: user.username,
          email: user.email,
          employeeCode: user.employeeCode,
          orgUnitName: user.orgUnit?.nameI18n ?? null,
          assessmentId: r.assessment.id,
          assessmentTitle: r.assessment.title,
          score: r.score,
          maxScore: r.maxScore,
          passed: r.passed,
          submittedAt: r.submittedAt,
        };
      }),
      pagination: pagination(q.page, q.pageSize, totalAttempts),
    };
  }
  private repeatViewsWhere(
    q: ReportQueryDto,
    scope?: ReportScope,
  ): Prisma.VideoProgressWhereInput {
    return {
      user: this.users(q, scope),
      course: this.courses(q),
      lesson: filterValue(q.courseId) ? { courseId: q.courseId } : undefined,
      viewCount: { gte: q.minViews ?? 2 },
    };
  }
  private repeatViewsCount(q: ReportQueryDto, scope?: ReportScope) {
    return this.db.videoProgress.count({
      where: this.repeatViewsWhere(q, scope),
    });
  }
  private async repeatViewsPage(q: ReportQueryDto, scope?: ReportScope) {
    const where = this.repeatViewsWhere(q, scope);
    const [total, aggregate, rows] = await Promise.all([
      this.db.videoProgress.count({ where }),
      this.db.videoProgress.aggregate({ where, _sum: { viewCount: true } }),
      this.db.videoProgress.findMany({
        where,
        select: {
          id: true,
          viewCount: true,
          watchTime: true,
          completed: true,
          user: { select: reportLearner },
          course: { select: { id: true, title: true } },
          lesson: { select: { id: true, title: true } },
        },
        orderBy: { id: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
    ]);
    return {
      summary: { total, totalViews: aggregate._sum.viewCount ?? 0 },
      items: rows.map((row) => ({
        id: row.id,
        userId: row.user.id,
        username: row.user.username,
        email: row.user.email,
        employeeCode: row.user.employeeCode,
        orgUnitName: row.user.orgUnit?.nameI18n ?? null,
        courseId: row.course.id,
        courseTitle: row.course.title,
        chapterId: row.lesson.id,
        chapterTitle: row.lesson.title,
        viewCount: row.viewCount,
        watchTime: row.watchTime,
        completed: row.completed,
      })),
      pagination: pagination(q.page, q.pageSize, total),
    };
  }
  private async satisfactionReport(
    q: ReportQueryDto,
    exportCsv: boolean,
    scope?: ReportScope,
  ) {
    const userWhere = this.users({ ...q, search: undefined }, scope);
    const courseWhere = this.courses(q);
    const search = q.search?.trim();
    const searchWhere = search
      ? {
          OR: [
            { course: { title: { contains: search, mode: 'insensitive' as const } } },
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
                  [field]: { contains: search, mode: 'insensitive' as const },
                })),
              },
            },
          ],
        }
      : {};
    const reportUserSelect = {
      ...reportLearner,
      firstName: true,
      lastName: true,
    } as const;
    const restrictAnonymous = Boolean(scope?.allowedOrgUnitIds || filterValue(q.orgUnitId) || search || exportCsv);
    const privacyWhere = restrictAnonymous ? { anonymous: false } : {};
    const batchSize = 2000;
    const fetchAllReviews = async () => {
      const all = [];
      let cursorId: string | undefined;
      while (true) {
        const batch = await this.db.courseReview.findMany({
          where: { user: userWhere, course: courseWhere, ...privacyWhere, ...searchWhere },
          orderBy: { id: 'asc' },
          take: batchSize,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          select: {
            id: true,
            rating: true,
            comment: true,
            anonymous: true,
            surveyTemplateId: true,
            updatedAt: true,
            userId: true,
            answersJson: true,
            user: { select: reportUserSelect },
            course: { select: { id: true, title: true } },
          },
        });
        if (!batch.length) break;
        if (exportCsv && all.length + batch.length > REPORT_CSV_MAX_ROWS)
          throw new PayloadTooLargeException('CSV row limit exceeded');
        all.push(...batch);
        if (batch.length < batchSize) break;
        cursorId = batch[batch.length - 1].id;
      }
      return all;
    };
    const fetchAllSurveys = async () => {
      const all = [];
      let cursorId: string | undefined;
      while (true) {
        const batch = await this.db.courseSurveyResponse.findMany({
          where: { user: userWhere, course: courseWhere, ...privacyWhere, ...searchWhere },
          orderBy: { id: 'asc' },
          take: batchSize,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          select: {
            id: true,
            anonymous: true,
            surveyTemplateId: true,
            updatedAt: true,
            userId: true,
            answersJson: true,
            user: { select: reportUserSelect },
            course: { select: { id: true, title: true } },
          },
        });
        if (!batch.length) break;
        if (exportCsv && all.length + batch.length > REPORT_CSV_MAX_ROWS)
          throw new PayloadTooLargeException('CSV row limit exceeded');
        all.push(...batch);
        if (batch.length < batchSize) break;
        cursorId = batch[batch.length - 1].id;
      }
      return all;
    };
    const [reviews, surveys] = await Promise.all([
      fetchAllReviews(),
      fetchAllSurveys(),
    ]);

    const scaleValue = (answers: unknown): number | null => {
      if (!Array.isArray(answers)) return null;
      for (const a of answers as Record<string, unknown>[]) {
        if (a?.type !== 'SCALE') continue;
        if (typeof a.value === 'number' && Number.isFinite(a.value)) {
          return a.value;
        }
        if (typeof a.value === 'string' && /^-?[0-9]+$/.test(a.value.trim())) {
          const parsed = Number(a.value.trim());
          if (Number.isSafeInteger(parsed)) return parsed;
        }
      }
      return null;
    };

    type SatisfactionEntry = {
      userId: string;
      courseId: string;
      cohortKey: string;
      anonymous: boolean;
      submittedAt: Date;
      sortId: string;
      rating: number | null;
      row: Row;
    };

    const toEntry = (
      id: string,
      user: (typeof reviews)[number]['user'],
      course: { id: string; title: string },
      surveyTemplateId: string | null,
      anonymous: boolean,
      rating: number | null,
      comment: string | null,
      scale: number | null,
      submittedAt: Date,
    ): SatisfactionEntry => ({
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
    });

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
        toEntry(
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
        toEntry(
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

    const hasSmallGroup = [...anonUsersByCohort.values()].some(group =>
      isAnonymousCohortSuppressed(group.size),
    );
    const eligibleAnonymous = hasSmallGroup || distinctAnonOverall < MIN_ANONYMOUS_COHORT
      ? []
      : anonymous;

    const anonymousSuppressed = restrictAnonymous || eligibleAnonymous.length < anonymous.length;
    const visibleEntries = [...identified, ...eligibleAnonymous];
    const visibleRows = identified.map((e) => e.row);

    if (exportCsv) {
      if (visibleRows.length > REPORT_CSV_MAX_ROWS) {
        throw new PayloadTooLargeException(
          `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
        );
      }
      return reportCsv(visibleRows, [
        'courseId',
        'courseTitle',
        'employeeCode',
        'orgUnitName',
        'rating',
        'npsScore',
        'submittedAt',
      ]);
    }

    const summary =
      anonymousSuppressed && visibleRows.length === 0
        ? {
            averageRating: null,
            npsScore: null,
            totalResponses: null,
          }
        : this.satisfactionSummary(visibleEntries.map(entry => entry.row));

    const { page, pageSize } = q;
    return {
      summary,
      privacy: {
        minimumCohortSize: MIN_ANONYMOUS_COHORT,
        anonymousSuppressed,
        reason: anonymousSuppressed ? 'COHORT_TOO_SMALL' : null,
      },
      items: visibleRows.slice((page - 1) * pageSize, page * pageSize),
      pagination: pagination(page, pageSize, visibleRows.length),
    };
  }
  private async unitsReport(
    q: ReportQueryDto,
    exportCsv: boolean,
    scope?: ReportScope,
  ) {
    const { summary: kpi, tree } = await this.unitTree.buildUnitReport({
      allowedOrgUnitIds: scope?.allowedOrgUnitIds,
      rootOrgUnitId: filterValue(q.orgUnitId) ? q.orgUnitId : undefined,
      courseId: filterValue(q.courseId) ? q.courseId : undefined,
    });
    const flat: UnitTreeRow[] = [];
    const walk = (rows: UnitTreeRow[]) => {
      for (const r of rows) {
        if (!r.isDirectRow) flat.push(r);
        walk(r.children);
      }
    };
    walk(tree);
    const search = q.search?.trim().toLowerCase();
    const items = flat
      .filter(
        (u) =>
          !search ||
          u.code.toLowerCase().includes(search) ||
          Object.values((u.nameI18n ?? {}) as Record<string, unknown>).some(
            (v) => String(v).toLowerCase().includes(search),
          ),
      )
      .map((u) => ({
        unitId: u.id,
        unitNameI18n: u.nameI18n,
        orgUnitName: u.nameI18n,
        employeeCode: null,
        totalUsers: u.employeeCount,
        totalEnrollments: u.requiredEnrollments,
        completedEnrollments: u.completedEnrollments,
        notCompletedEnrollments: u.notCompletedEnrollments,
        completionRate: u.completionRate,
        overdueEnrollments: u.overdueEnrollments,
        averageProgress: u.averageProgress,
      }));
    if (exportCsv) {
      if (items.length > REPORT_CSV_MAX_ROWS) {
        throw new PayloadTooLargeException(
          `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
        );
      }
      return reportCsv(items as Row[], [
        'unitId',
        'orgUnitName',
        'employeeCode',
        'totalUsers',
        'totalEnrollments',
        'completedEnrollments',
        'averageProgress',
      ]);
    }
    const { page, pageSize } = q;
    return {
      summary: { total: items.length, ...kpi },
      items: items.slice((page - 1) * pageSize, page * pageSize),
      pagination: pagination(page, pageSize, items.length),
      tree,
    };
  }
  private satisfactionSummary(rows: Row[]): Record<string, number> {
    const rated = rows.filter((r) => typeof r.rating === 'number');
    const categories = rows
      .map((r) => r.npsCategory)
      .filter((c): c is string => typeof c === 'string');
    const count = (c: string) => categories.filter((x) => x === c).length;
    return {
      averageRating: rated.length
        ? Math.round(
            (rated.reduce((n, r) => n + Number(r.rating), 0) / rated.length) *
              100,
          ) / 100
        : 0,
      npsScore: categories.length
        ? Math.round(
            ((count('PROMOTER') - count('DETRACTOR')) / categories.length) *
              100,
          )
        : 0,
      totalResponses: rows.length,
    };
  }
  private async rows(
    name: ReportName,
    q: ReportQueryDto,
    scope?: ReportScope,
    exportCsv = false,
  ): Promise<Row[]> {
    if (name === 'progress') {
      const mode = q.mode ?? 'course';
      const statusFilter = filterValue(q.status)
        ? q.status!.toUpperCase()
        : null;
      const enrollmentWhere: Prisma.EnrollmentWhereInput = {
        status: 'ACTIVE',
        user: { ...this.users(q, scope), ...activeAcademicUser },
        course: this.courses(q),
      };
      const rows: Row[] = [];
      const batchSize = 1000;
      let cursorId: string | undefined;

      while (true) {
        const enrollments = await this.db.enrollment.findMany({
          where: enrollmentWhere,
          take: batchSize,
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          select: {
            id: true,
            progress: true,
            dueAt: true,
            user: { select: reportLearner },
            course: {
              select: {
                id: true,
                title: true,
                enrollmentMode: true,
                lessons: {
                  select: { id: true, title: true },
                  orderBy: [{ order: 'asc' }, { id: 'asc' }],
                },
              },
            },
          },
          orderBy: { id: 'asc' },
        });
        if (!enrollments.length) break;

        const userIds = [...new Set(enrollments.map((e) => e.user.id))];
        const courseIds = [...new Set(enrollments.map((e) => e.course.id))];

        if (mode === 'chapter') {
          const progress = await this.db.videoProgress.findMany({
            where: {
              userId: { in: userIds },
              courseId: { in: courseIds },
            },
            select: {
              userId: true,
              lessonId: true,
              completed: true,
              watchTime: true,
            },
          });
          const byUserLesson = new Map(
            progress.map((p) => [`${p.userId}:${p.lessonId}`, p]),
          );
          for (const e of enrollments) {
            const base = {
              enrollmentId: e.id,
              userId: e.user.id,
              username: e.user.username,
              email: e.user.email,
              employeeCode: e.user.employeeCode,
              orgUnitName: e.user.orgUnit?.nameI18n ?? null,
              courseId: e.course.id,
              courseTitle: e.course.title,
              enrollmentType: e.course.enrollmentMode,
            };
            for (const l of e.course.lessons) {
              const p = byUserLesson.get(`${e.user.id}:${l.id}`);
              const value = p?.completed ? 100 : 0;
              const rowStatus = p?.completed
                ? 'COMPLETED'
                : p?.watchTime
                  ? 'IN_PROGRESS'
                  : 'NOT_STARTED';
              if (statusFilter && rowStatus !== statusFilter) continue;
              rows.push({
                ...base,
                chapterId: l.id,
                chapterTitle: l.title,
                progress: value,
                status: rowStatus,
                watchTime: p?.watchTime ?? 0,
              });
              if (exportCsv && rows.length > REPORT_CSV_MAX_ROWS) {
                throw new PayloadTooLargeException(
                  `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
                );
              }
            }
          }
        } else {
          const [evaluated, watchAgg] = await Promise.all([
            this.progressBatch.evaluateEnrollments(
              enrollments.map((e) => ({
                id: e.id,
                userId: e.user.id,
                courseId: e.course.id,
                progress: e.progress,
                dueAt: e.dueAt,
              })),
            ),
            this.db.videoProgress.groupBy({
              by: ['userId', 'courseId'],
              where: {
                userId: { in: userIds },
                courseId: { in: courseIds },
              },
              _sum: { watchTime: true },
            }),
          ]);
          const watchTimeByEnrollment = new Map<string, number>();
          for (const w of watchAgg) {
            watchTimeByEnrollment.set(
              `${w.userId}:${w.courseId}`,
              w._sum.watchTime ?? 0,
            );
          }
          for (const e of enrollments) {
            const ev = evaluated.get(e.id);
            const watchTime =
              watchTimeByEnrollment.get(`${e.user.id}:${e.course.id}`) ?? 0;
            const progressValue = ev?.progress ?? Math.round(e.progress);
            const rowStatus = ev?.completed
              ? 'COMPLETED'
              : progressValue > 0 || watchTime > 0
                ? 'IN_PROGRESS'
                : 'NOT_STARTED';
            if (statusFilter && rowStatus !== statusFilter) continue;
            rows.push({
              enrollmentId: e.id,
              userId: e.user.id,
              username: e.user.username,
              email: e.user.email,
              employeeCode: e.user.employeeCode,
              orgUnitName: e.user.orgUnit?.nameI18n ?? null,
              courseId: e.course.id,
              courseTitle: e.course.title,
              enrollmentType: e.course.enrollmentMode,
              chapterId: null,
              chapterTitle: null,
              progress: progressValue,
              status: rowStatus,
              watchTime,
            });
            if (exportCsv && rows.length > REPORT_CSV_MAX_ROWS) {
              throw new PayloadTooLargeException(
                `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
              );
            }
          }
        }

        if (enrollments.length < batchSize) break;
        cursorId = enrollments[enrollments.length - 1].id;
      }

      return rows;
    }
    if (name === 'repeat-views') {
      const rows = await this.db.videoProgress.findMany({
        where: this.repeatViewsWhere(q, scope),
        take: REPORT_CSV_MAX_ROWS + 1,
        select: {
          id: true,
          viewCount: true,
          watchTime: true,
          completed: true,
          user: { select: reportLearner },
          course: { select: { id: true, title: true } },
          lesson: { select: { id: true, title: true, courseId: true } },
        },
        orderBy: { id: 'asc' },
      });
      const result = rows
        .filter((r) => r.lesson.courseId === r.course.id)
        .map((r) => ({
          id: r.id,
          userId: r.user.id,
          username: r.user.username,
          email: r.user.email,
          employeeCode: r.user.employeeCode,
          orgUnitName: r.user.orgUnit?.nameI18n ?? null,
          courseId: r.course.id,
          courseTitle: r.course.title,
          chapterId: r.lesson.id,
          chapterTitle: r.lesson.title,
          viewCount: r.viewCount,
          watchTime: r.watchTime,
          completed: r.completed,
        }));
      if (result.length > REPORT_CSV_MAX_ROWS)
        throw new PayloadTooLargeException(
          `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
        );
      return result;
    }
    if (name === 'assessments') {
      const users = await this.db.user.findMany({
        where: { ...this.users(q, scope), ...activeAcademicUser },
        select: reportLearner,
      });
      if (!users.length) return [];
      const userMap = new Map(users.map((u) => [u.id, u]));
      const rows = await this.db.assessmentAttempt.findMany({
        where: this.assessmentsWhere(
          q,
          users.map((u) => u.id),
        ),
        take: REPORT_CSV_MAX_ROWS,
        select: {
          id: true,
          userId: true,
          score: true,
          maxScore: true,
          passed: true,
          submittedAt: true,
          assessment: { select: { id: true, title: true } },
        },
        orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
      });
      return rows.map((r) => {
        const user = userMap.get(r.userId)!;
        return {
          id: r.id,
          userId: r.userId,
          username: user.username,
          email: user.email,
          employeeCode: user.employeeCode,
          orgUnitName: user.orgUnit?.nameI18n ?? null,
          assessmentId: r.assessment.id,
          assessmentTitle: r.assessment.title,
          score: r.score,
          maxScore: r.maxScore,
          passed: r.passed,
          submittedAt: r.submittedAt,
        };
      });
    }
    return [];
  }
}
