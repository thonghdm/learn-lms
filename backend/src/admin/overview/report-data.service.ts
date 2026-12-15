import { academicAssessment } from '../../learner/assessment-policy';
import { Injectable, PayloadTooLargeException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { pagination } from '../courses/course-builder.helpers';
import { csvCell } from '../../organizations/training-policy';
import { activeAcademicUser } from '../../team-center/team-scope.service';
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
  const columns = rows.length
    ? [...new Set(rows.flatMap((row) => Object.keys(row)))]
    : emptyColumns;
  const cell = (v: unknown) =>
    csvCell(
      v instanceof Date
        ? v.toISOString()
        : v && typeof v === 'object'
          ? JSON.stringify(v)
          : v,
    );
  return (
    '\ufeff' +
    [
      columns.map(csvCell).join(','),
      ...rows.map((row) => columns.map((c) => cell(row[c])).join(',')),
    ].join('\r\n')
  );
}
@Injectable()
export class ReportDataService {
  constructor(
    private readonly db: PrismaService,
    private readonly unitTree: UnitTreeReportService,
  ) {}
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
  ) {
    if (name === 'units') return this.unitsReport(q, exportCsv, scope);
    if (exportCsv && (name === 'repeat-views' || name === 'satisfaction')) {
      const total =
        name === 'repeat-views'
          ? await this.repeatViewsCount(q, scope)
          : await this.satisfactionCount(q, scope);
      if (total > REPORT_CSV_MAX_ROWS)
        throw new PayloadTooLargeException(
          `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
        );
    }
    if (name === 'repeat-views' && !exportCsv)
      return this.repeatViewsPage(q, scope);
    if (name === 'satisfaction' && !exportCsv)
      return this.satisfactionPage(q, scope);
    const rows = await this.rows(name, q, scope);
    let summary: Record<string, number> = { total: rows.length };
    if (name === 'satisfaction') summary = this.satisfactionSummary(rows);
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
      return reportCsv(
        rows,
        name === 'satisfaction'
          ? [
              'courseId',
              'courseTitle',
              'employeeCode',
              'orgUnitName',
              'rating',
              'npsScore',
              'submittedAt',
            ]
          : ['employeeCode', 'orgUnitName', 'id'],
      );
    const { page, pageSize } = q;
    return {
      summary,
      items: rows.slice((page - 1) * pageSize, page * pageSize),
      pagination: pagination(page, pageSize, rows.length),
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
      viewCount: { gte: q.minViews },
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
  private satisfactionCte(q: ReportQueryDto, scope?: ReportScope): Prisma.Sql {
    const filters: Prisma.Sql[] = [
      Prisma.sql`c."organizationId" = ${academic}`,
    ];
    if (scope?.allowedOrgUnitIds) {
      filters.push(
        scope.allowedOrgUnitIds.length
          ? Prisma.sql`u."orgUnitId" IN (${Prisma.join(scope.allowedOrgUnitIds)})`
          : Prisma.sql`FALSE`,
      );
      filters.push(Prisma.sql`u."active" = TRUE`);
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = u.id AND m."organizationId" = ${academic} AND m.active = TRUE)`,
      );
    } else {
      filters.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "Membership" m WHERE m."userId" = u.id AND m."organizationId" = ${academic})`,
      );
    }
    if (filterValue(q.orgUnitId))
      filters.push(Prisma.sql`u."orgUnitId" = ${q.orgUnitId}`);
    if (filterValue(q.courseId)) filters.push(Prisma.sql`c.id = ${q.courseId}`);
    if (filterValue(q.enrollmentType))
      filters.push(Prisma.sql`c."enrollmentMode" = ${q.enrollmentType}`);
    const search = q.search?.trim();
    if (search)
      filters.push(
        Prisma.sql`(
          (NOT r.anonymous AND (
            POSITION(LOWER(${search}) IN LOWER(u.username)) > 0 OR
            POSITION(LOWER(${search}) IN LOWER(u.email)) > 0 OR
            POSITION(LOWER(${search}) IN LOWER(u."firstName")) > 0 OR
            POSITION(LOWER(${search}) IN LOWER(u."lastName")) > 0 OR
            POSITION(LOWER(${search}) IN LOWER(u."employeeCode")) > 0
          )) OR
          POSITION(LOWER(${search}) IN LOWER(c.title)) > 0
        )`,
      );
    const where = Prisma.join(filters, ' AND ');
    const responseCte = Prisma.sql`
      WITH response_source AS (
        SELECT r.id, r."userId", r."courseId", r.rating, r.comment,
          (r.anonymous OR COALESCE(s.anonymous, FALSE)) AS anonymous,
          COALESCE(
            (SELECT CASE WHEN (a.value->>'value') ~ '^-?[0-9]+$' THEN (a.value->>'value')::int ELSE NULL END FROM jsonb_array_elements(s."answersJson") WITH ORDINALITY a(value, ord) WHERE a.value->>'type' = 'SCALE' ORDER BY a.ord LIMIT 1),
            (SELECT CASE WHEN (a.value->>'value') ~ '^-?[0-9]+$' THEN (a.value->>'value')::int ELSE NULL END FROM jsonb_array_elements(r."answersJson") WITH ORDINALITY a(value, ord) WHERE a.value->>'type' = 'SCALE' ORDER BY a.ord LIMIT 1)
          ) AS scale_score,
          r."updatedAt" AS submitted_at
        FROM "CourseReview" r
        LEFT JOIN "CourseSurveyResponse" s ON s."userId" = r."userId" AND s."courseId" = r."courseId"
        UNION ALL
        SELECT s.id, s."userId", s."courseId", NULL::int, NULL::text,
          s.anonymous,
          (SELECT CASE WHEN (a.value->>'value') ~ '^-?[0-9]+$' THEN (a.value->>'value')::int ELSE NULL END FROM jsonb_array_elements(s."answersJson") WITH ORDINALITY a(value, ord) WHERE a.value->>'type' = 'SCALE' ORDER BY a.ord LIMIT 1),
          s."updatedAt"
        FROM "CourseSurveyResponse" s
        LEFT JOIN "CourseReview" r ON r."userId" = s."userId" AND r."courseId" = s."courseId"
        WHERE r.id IS NULL
      ),
      responses AS (
        SELECT rs.*, COALESCE(rs.scale_score, rs.rating) AS nps_score,
          CASE
            WHEN rs.scale_score IS NOT NULL AND rs.scale_score >= 9 THEN 'PROMOTER'
            WHEN rs.scale_score IS NOT NULL AND rs.scale_score >= 7 THEN 'PASSIVE'
            WHEN rs.scale_score IS NOT NULL THEN 'DETRACTOR'
            WHEN rs.rating >= 5 THEN 'PROMOTER'
            WHEN rs.rating = 4 THEN 'PASSIVE'
            WHEN rs.rating IS NOT NULL THEN 'DETRACTOR'
            ELSE NULL
          END AS nps_category
        FROM response_source rs
      ),
      visible AS (
        SELECT r.*, u.username, u.email, u."employeeCode", u."orgUnitId",
          ou."nameI18n" AS org_unit_name, c.title AS course_title
        FROM responses r
        JOIN "User" u ON u.id = r."userId"
        LEFT JOIN "OrgUnit" ou ON ou.id = u."orgUnitId"
        JOIN "Course" c ON c.id = r."courseId"
        WHERE ${where}
      )`;
    return responseCte;
  }
  private async satisfactionCount(q: ReportQueryDto, scope?: ReportScope) {
    const responseCte = this.satisfactionCte(q, scope);
    const [row] = await this.db.$queryRaw<{ total: bigint }[]>(
      Prisma.sql`${responseCte} SELECT COUNT(*) AS total FROM visible`,
    );
    return Number(row.total);
  }
  private async satisfactionPage(q: ReportQueryDto, scope?: ReportScope) {
    const responseCte = this.satisfactionCte(q, scope);
    const [items, summaryRows] = await Promise.all([
      this.db.$queryRaw<Row[]>(Prisma.sql`${responseCte}
        SELECT id, CASE WHEN anonymous THEN NULL ELSE "userId" END AS "userId",
          CASE WHEN anonymous THEN NULL ELSE username END AS username,
          CASE WHEN anonymous THEN NULL ELSE email END AS email,
          CASE WHEN anonymous THEN NULL ELSE "employeeCode" END AS "employeeCode",
          CASE WHEN anonymous THEN NULL ELSE org_unit_name END AS "orgUnitName", anonymous, "courseId", course_title AS "courseTitle",
          rating, comment, nps_score AS "npsScore", nps_category AS "npsCategory",
          submitted_at AS "submittedAt"
        FROM visible ORDER BY submitted_at DESC, id ASC
        OFFSET ${(q.page - 1) * q.pageSize} LIMIT ${q.pageSize}`),
      this.db.$queryRaw<
        {
          total: bigint;
          averageRating: number | null;
          promoters: bigint;
          detractors: bigint;
          ratedNps: bigint;
        }[]
      >(Prisma.sql`${responseCte}
        SELECT COUNT(*) AS total, AVG(rating)::float AS "averageRating",
          COUNT(*) FILTER (WHERE nps_category = 'PROMOTER') AS promoters,
          COUNT(*) FILTER (WHERE nps_category = 'DETRACTOR') AS detractors,
          COUNT(nps_score) AS "ratedNps"
        FROM visible`),
    ]);
    const stats = summaryRows[0];
    const total = Number(stats.total);
    const ratedNps = Number(stats.ratedNps);
    return {
      summary: {
        averageRating: Math.round((stats.averageRating ?? 0) * 100) / 100,
        npsScore: ratedNps
          ? Math.round(
              ((Number(stats.promoters) - Number(stats.detractors)) /
                ratedNps) *
                100,
            )
          : 0,
        totalResponses: total,
      },
      items,
      pagination: pagination(q.page, q.pageSize, total),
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
    if (exportCsv)
      return reportCsv(items as Row[], [
        'unitId',
        'orgUnitName',
        'employeeCode',
        'totalUsers',
        'totalEnrollments',
        'completedEnrollments',
        'averageProgress',
      ]);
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
  private async satisfactionRows(
    q: ReportQueryDto,
    scope?: ReportScope,
  ): Promise<Row[]> {
    const userWhere = this.users({ ...q, search: undefined }, scope);
    const courseWhere = this.courses(q);
    const reportUserSelect = {
      ...reportLearner,
      firstName: true,
      lastName: true,
    } as const;
    const [reviews, surveys] = await Promise.all([
      this.db.courseReview.findMany({
        where: { user: userWhere, course: courseWhere },
        take: REPORT_CSV_MAX_ROWS + 1,
        select: {
          id: true,
          rating: true,
          comment: true,
          anonymous: true,
          createdAt: true,
          updatedAt: true,
          userId: true,
          answersJson: true,
          user: { select: reportUserSelect },
          course: { select: { id: true, title: true } },
        },
      }),
      this.db.courseSurveyResponse.findMany({
        where: { user: userWhere, course: courseWhere },
        take: REPORT_CSV_MAX_ROWS + 1,
        select: {
          id: true,
          anonymous: true,
          createdAt: true,
          updatedAt: true,
          userId: true,
          answersJson: true,
          user: { select: reportUserSelect },
          course: { select: { id: true, title: true } },
        },
      }),
    ]);
    const scaleValue = (answers: unknown): number | null => {
      if (!Array.isArray(answers)) return null;
      for (const a of answers as Record<string, unknown>[])
        if (a?.type === 'SCALE' && typeof a.value === 'number') return a.value;
      return null;
    };
    const surveyByKey = new Map(
      surveys.map((s) => [`${s.userId}:${s.course.id}`, s]),
    );
    const toRow = (
      id: string,
      user: (typeof reviews)[number]['user'],
      course: { id: string; title: string },
      anonymous: boolean,
      rating: number | null,
      comment: string | null,
      scale: number | null,
      submittedAt: Date,
    ): { row: Row; searchFields: string[] } => ({
      row: {
        id,
        userId: anonymous ? null : user.id,
        username: anonymous ? null : user.username,
        email: anonymous ? null : user.email,
        employeeCode: anonymous ? null : user.employeeCode,
        orgUnitName: anonymous ? null : (user.orgUnit?.nameI18n ?? null),
        anonymous,
        courseId: course.id,
        courseTitle: course.title,
        rating,
        comment,
        npsScore: scale ?? (rating !== null ? rating : null),
        npsCategory:
          scale !== null
            ? scaleNpsCategory(scale)
            : rating !== null
              ? ratingNpsCategory(rating)
              : null,
        submittedAt,
      },
      searchFields: anonymous
        ? [course.title]
        : [
            user.username,
            user.email,
            user.firstName ?? '',
            user.lastName ?? '',
            user.employeeCode ?? '',
            course.title,
          ],
    });
    const reviewKeys = new Set<string>();
    const entries: { row: Row; searchFields: string[] }[] = reviews.map((r) => {
      const key = `${r.userId}:${r.course.id}`;
      reviewKeys.add(key);
      const survey = surveyByKey.get(key);
      const scale =
        scaleValue(survey?.answersJson) ?? scaleValue(r.answersJson);
      return toRow(
        r.id,
        r.user,
        r.course,
        r.anonymous || (survey?.anonymous ?? false),
        r.rating,
        r.comment,
        scale,
        r.updatedAt,
      );
    });
    for (const s of surveys) {
      if (reviewKeys.has(`${s.userId}:${s.course.id}`)) continue;
      entries.push(
        toRow(
          s.id,
          s.user,
          s.course,
          s.anonymous,
          null,
          null,
          scaleValue(s.answersJson),
          s.updatedAt,
        ),
      );
    }
    const search = q.search?.trim().toLowerCase();
    const visible = (
      search
        ? entries.filter((entry) =>
            entry.searchFields.some((v) => v.toLowerCase().includes(search)),
          )
        : entries
    ).map((entry) => entry.row);
    if (visible.length > REPORT_CSV_MAX_ROWS)
      throw new PayloadTooLargeException(
        `CSV export exceeds the ${REPORT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
      );
    return visible.sort(
      (a, b) =>
        (b.submittedAt as Date).getTime() - (a.submittedAt as Date).getTime() ||
        String(a.id).localeCompare(String(b.id)),
    );
  }
  private async rows(
    name: ReportName,
    q: ReportQueryDto,
    scope?: ReportScope,
  ): Promise<Row[]> {
    if (name === 'satisfaction') return this.satisfactionRows(q, scope);
    if (name === 'progress') {
      const enrollments = await this.db.enrollment.findMany({
        where: { user: this.users(q, scope), course: this.courses(q) },
        select: {
          id: true,
          progress: true,
          status: true,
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
      const progress = await this.db.videoProgress.findMany({
        where: { user: this.users(q, scope), course: this.courses(q) },
        select: {
          userId: true,
          courseId: true,
          lessonId: true,
          completed: true,
          watchTime: true,
        },
      });
      const byUserLesson = new Map(
        progress.map((p) => [p.userId + ':' + p.lessonId, p]),
      );
      const rows = enrollments.flatMap((e) => {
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
        if (q.mode === 'chapter')
          return e.course.lessons.map((l) => {
            const p = byUserLesson.get(e.user.id + ':' + l.id);
            const value = p?.completed ? 100 : 0;
            return {
              ...base,
              chapterId: l.id,
              chapterTitle: l.title,
              progress: value,
              status: p?.completed
                ? 'COMPLETED'
                : p?.watchTime
                  ? 'IN_PROGRESS'
                  : 'NOT_STARTED',
              watchTime: p?.watchTime ?? 0,
            };
          });
        return [
          {
            ...base,
            chapterId: null,
            chapterTitle: null,
            progress: e.progress,
            status:
              e.course.lessons.length > 0 && e.progress >= 100
                ? 'COMPLETED'
                : e.progress > 0
                  ? 'IN_PROGRESS'
                  : 'NOT_STARTED',
            watchTime: progress
              .filter(
                (p) => p.userId === e.user.id && p.courseId === e.course.id,
              )
              .reduce((n, p) => n + p.watchTime, 0),
          },
        ];
      });
      return filterValue(q.status)
        ? rows.filter((r) => r.status === q.status!.toUpperCase())
        : rows;
    }
    if (name === 'repeat-views') {
      const rows = await this.db.videoProgress.findMany({
        where: {
          user: this.users(q, scope),
          course: this.courses(q),
          viewCount: { gte: q.minViews },
        },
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
      const userMap = new Map(users.map((u) => [u.id, u]));
      const where: Prisma.AssessmentAttemptWhereInput = {
        userId: { in: users.map((u) => u.id) },
        ...(filterValue(q.assessmentId)
          ? { assessmentId: q.assessmentId }
          : {}),
        ...(filterValue(q.status)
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
      const rows = await this.db.assessmentAttempt.findMany({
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
      });
      return rows.map((r) => ({
        id: r.id,
        userId: r.userId,
        username: userMap.get(r.userId)!.username,
        email: userMap.get(r.userId)!.email,
        employeeCode: userMap.get(r.userId)!.employeeCode,
        orgUnitName: userMap.get(r.userId)!.orgUnit?.nameI18n ?? null,
        assessmentId: r.assessment.id,
        assessmentTitle: r.assessment.title,
        score: r.score,
        maxScore: r.maxScore,
        passed: r.passed,
        submittedAt: r.submittedAt,
      }));
    }
    return [];
  }
}
