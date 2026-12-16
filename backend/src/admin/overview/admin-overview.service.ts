import { resultScope } from '../assessments/result-scope';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { reviewScope } from '../assignments/review-scope';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { roleInclude } from '../../rbac/rbac.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';
import { canonicalCompletedEnrollmentSql } from './course-progress-batch.service';
import { academic, academicUser } from './report-data.service';
import {
  BUSINESS_TIMEZONE,
  businessDateNextDayStartUtc,
  businessDateStartUtc,
  businessPeriodKeys,
  parseBusinessDateString,
} from '../../common/business-timezone';

const DAY = 86400000;
const CACHE_TTL = 30000;
const MAX_CACHE_ENTRIES = 200;

type SummaryScope =
  | { kind: 'GLOBAL' }
  | { kind: 'SCOPED'; unitIds: string[] }
  | { kind: 'EMPTY' };

type ActivityPeriod = 'day' | 'week' | 'month';
type ActivityRow = { bucket: string; count: number };
type ActivityChart = { label: string; count: number }[];
type VideoSummary = {
  audioSeconds: number;
  videoSeconds: number;
  activeViewers: number;
};
type TopUnitRow = {
  id: string;
  nameI18n: Prisma.JsonValue;
  memberCount: number;
  completionRate: number;
};

export interface OverviewSummary {
  orgHeadline: {
    totalUsers: number;
    totalOrgUnits: number;
    totalRoles: number;
  };
  aiTokens: {
    usedPoints: number;
    quotaPoints: number;
    breakdownByFeature: { feature: string; points: number; tokens: number }[];
    trend7d: { date: string; points: number }[];
  };
  mediaStorage: {
    totalBytes: number;
    limitBytes: number;
    breakdown: {
      media: number;
      videoTranscode: number;
      homeworkSignature: number;
      export: number;
    };
  };
  videoStreaming: {
    totalMinutes: number;
    videoMinutes: number;
    audioMinutes: number;
    activeViewers: number;
    periodStart: Date;
    periodEnd: Date;
  };
  security: {
    failedLogins24h: number;
    distinctFailedIps24h: number;
    writeEvents7d: number;
  };
  orgSnapshot: {
    byRole: { roleId: string; roleNameI18n: Prisma.JsonValue; count: number }[];
    byUnit: { unitId: string; unitNameI18n: Prisma.JsonValue; count: number }[];
    totals: {
      totalUsers: number;
      units: number;
      roles: number;
      activeUsers: number;
      suspendedUsers: number;
    };
  };
  activeUsersChart: Record<ActivityPeriod, ActivityChart>;
  trainingKpis: {
    totalEnrollments: number;
    completedEnrollments: number;
    completionRate: number;
    totalAttempts: number;
    passedAttempts: number;
    passRate: number;
    averageScore: number;
    activeLearnersToday: number;
    topUnits: TopUnitRow[];
  };
  actionAlerts: {
    pendingCertificates: number;
    pendingEnrollments: number;
    failedLogins24h: number;
  };
  reportingTimezone: string;
  capabilities: {
    viewOperationalTelemetry: boolean;
  };
}

@Injectable()
export class AdminOverviewService {
  private readonly cache = new Map<
    string,
    { expiresAt: number; value: OverviewSummary }
  >();

  constructor(private readonly db: PrismaService) {}

  private async resolveSummaryScope(actorId: string): Promise<SummaryScope> {
    const actor = await this.db.user.findFirst({
      where: { id: actorId, ...activeAcademicUser },
      include: roleInclude,
    });
    if (!actor) return { kind: 'EMPTY' };
    if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) {
      return { kind: 'GLOBAL' };
    }
    const scope = await resultScope(this.db, actorId, 'view', 'dashboard').catch(
      (error: unknown) => {
        if (error instanceof ForbiddenException) return null;
        throw error;
      },
    );
    if (!scope?.allowedOrgUnitIds?.length) return { kind: 'EMPTY' };
    return {
      kind: 'SCOPED',
      unitIds: [...new Set<string>(scope.allowedOrgUnitIds)].sort(),
    };
  }

  private scopeCacheKey(scope: SummaryScope, days: number): string {
    if (scope.kind === 'GLOBAL') return `GLOBAL:${days}`;
    if (scope.kind === 'EMPTY') return `EMPTY:${days}`;
    return `UNITS:${scope.unitIds.join(',')}:${days}`;
  }

  async summary(
    actorId: string,
    days = 7,
    refresh = false,
  ): Promise<OverviewSummary> {
    const summaryScope = await this.resolveSummaryScope(actorId);
    const summary = await this.sharedSummary(summaryScope, days, refresh);
    const scope = await reviewScope(this.db, actorId, 'view').catch(
      (error: unknown) => {
        if (error instanceof ForbiddenException) return null;
        throw error;
      },
    );
    const pendingEnrollments = scope
      ? await this.db.enrollmentRequest.count({
          where: { ...scope, status: 'PENDING' },
        })
      : 0;
    const examScope = await resultScope(this.db, actorId, 'view', 'dashboard').catch(
      (error: unknown) => {
        if (error instanceof ForbiddenException) return null;
        throw error;
      },
    );
    const [stats] = examScope
      ? await this.db.$queryRaw<Array<{ total: number; passed: number; average: number }>>`
          SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE aa.passed)::int AS passed,
            AVG(aa.score)::float8 AS average
          FROM "AssessmentAttempt" aa
          JOIN "User" u ON u.id = aa."userId" AND u.active
          JOIN "Membership" m ON m."userId" = u.id AND m.active
            AND m."organizationId" = ${academic}
          WHERE NOT EXISTS (
            SELECT 1 FROM "CourseAssessmentLink" cal
            JOIN "Course" c ON c.id = cal."courseId"
            WHERE cal."assessmentId" = aa."assessmentId" AND c."organizationId" <> ${academic}
          )
          ${examScope.allowedOrgUnitIds
            ? Prisma.sql`AND u."orgUnitId" IN (${Prisma.join(examScope.allowedOrgUnitIds)})`
            : Prisma.empty}`
      : [];
    const totalAttempts = stats?.total ?? 0;
    const passedAttempts = stats?.passed ?? 0;
    const averageScore = stats?.average ?? 0;
    const pendingCertificates = await this.scopedPendingCertificates(actorId);
    return {
      ...summary,
      trainingKpis: {
        ...summary.trainingKpis,
        totalAttempts,
        passedAttempts,
        passRate: totalAttempts
          ? this.roundRate(passedAttempts, totalAttempts)
          : 0,
        averageScore: Math.round(averageScore * 10) / 10,
      },
      actionAlerts: {
        ...summary.actionAlerts,
        pendingCertificates,
        pendingEnrollments,
      },
    };
  }

  private async scopedPendingCertificates(actorId: string): Promise<number> {
    const actor = await this.db.user.findFirst({
      where: { id: actorId, ...activeAcademicUser },
      include: roleInclude,
    });
    if (!actor) return 0;
    if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) {
      return this.db.certificate.count({
        where: { organizationId: academic, approvalStatus: 'PENDING' },
      });
    }
    if (
      !actor.canAccessConsole ||
      !actor.userRoles.some(
        ({ role }) => role.permissions?.['certificate']?.['view'] === true,
      )
    ) {
      return 0;
    }
    const units = await managedOrgUnitIds(this.db, actorId);
    if (!units.length) return 0;
    return this.db.certificate.count({
      where: {
        organizationId: academic,
        approvalStatus: 'PENDING',
        user: { ...activeAcademicUser, orgUnitId: { in: units } },
      },
    });
  }

  private async sharedSummary(
    scope: SummaryScope,
    days = 7,
    refresh = false,
  ): Promise<OverviewSummary> {
    const now = new Date();
    const key = this.scopeCacheKey(scope, days);
    const cached = this.cache.get(key);
    if (!refresh && cached && cached.expiresAt > now.getTime())
      return cached.value;

    const value = await this.buildSummary(scope, days, now);
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      for (const [k, entry] of this.cache.entries()) {
        if (entry.expiresAt <= now.getTime()) this.cache.delete(k);
      }
      if (this.cache.size >= MAX_CACHE_ENTRIES) {
        const oldest = this.cache.keys().next().value;
        if (oldest !== undefined) this.cache.delete(oldest);
      }
    }
    this.cache.set(key, { expiresAt: Date.now() + CACHE_TTL, value });
    return value;
  }

  private emptySummary(days: number, end: Date): OverviewSummary {
    const start = new Date(end.getTime() - days * DAY);
    const activeUsersChart = {
      day: this.fillActivityChart([], 'day', 7, end),
      week: this.fillActivityChart([], 'week', 8, end),
      month: this.fillActivityChart([], 'month', 12, end),
    };
    const trend7d = businessPeriodKeys('day', 7, end).map((date) => ({
      date,
      points: 0,
    }));
    return {
      orgHeadline: { totalUsers: 0, totalOrgUnits: 0, totalRoles: 0 },
      aiTokens: {
        usedPoints: 0,
        quotaPoints: 0,
        breakdownByFeature: [],
        trend7d,
      },
      mediaStorage: {
        totalBytes: 0,
        limitBytes: 0,
        breakdown: {
          media: 0,
          videoTranscode: 0,
          homeworkSignature: 0,
          export: 0,
        },
      },
      videoStreaming: {
        totalMinutes: 0,
        videoMinutes: 0,
        audioMinutes: 0,
        activeViewers: 0,
        periodStart: start,
        periodEnd: end,
      },
      security: {
        failedLogins24h: 0,
        distinctFailedIps24h: 0,
        writeEvents7d: 0,
      },
      orgSnapshot: {
        byRole: [],
        byUnit: [],
        totals: {
          totalUsers: 0,
          units: 0,
          roles: 0,
          activeUsers: 0,
          suspendedUsers: 0,
        },
      },
      activeUsersChart,
      trainingKpis: {
        totalEnrollments: 0,
        completedEnrollments: 0,
        completionRate: 0,
        totalAttempts: 0,
        passedAttempts: 0,
        passRate: 0,
        averageScore: 0,
        activeLearnersToday: 0,
        topUnits: [],
      },
      actionAlerts: {
        pendingCertificates: 0,
        pendingEnrollments: 0,
        failedLogins24h: 0,
      },
      reportingTimezone: BUSINESS_TIMEZONE,
      capabilities: {
        viewOperationalTelemetry: false,
      },
    };
  }

  private async buildSummary(
    scope: SummaryScope,
    days: number,
    end: Date,
  ): Promise<OverviewSummary> {
    if (scope.kind === 'EMPTY') {
      return this.emptySummary(days, end);
    }
    const isGlobal = scope.kind === 'GLOBAL';
    const unitIds = scope.kind === 'SCOPED' ? scope.unitIds : null;
    const unitSqlFilter = unitIds
      ? Prisma.sql`AND u."orgUnitId" IN (${Prisma.join(unitIds)})`
      : Prisma.empty;
    const orgUnitWhere: Prisma.OrgUnitWhereInput = unitIds
      ? { id: { in: unitIds } }
      : {};
    const scopedAcademicUser: Prisma.UserWhereInput = unitIds
      ? { ...academicUser, orgUnitId: { in: unitIds } }
      : academicUser;
    const scopedActiveAcademicUser: Prisma.UserWhereInput = unitIds
      ? { ...activeAcademicUser, orgUnitId: { in: unitIds } }
      : activeAcademicUser;

    const start = new Date(end.getTime() - days * DAY);
    const dayAgo = new Date(end.getTime() - DAY);
    const weekAgo = new Date(end.getTime() - 7 * DAY);
    const aiWhere: Prisma.AiUsageLogWhereInput = {
      OR: [
        { course: { organizationId: academic } },
        {
          courseId: null,
          user: { memberships: { some: { organizationId: academic } } },
        },
      ],
    };
    const mediaQuery = isGlobal
      ? this.db.course
          .findMany({
            where: { organizationId: academic },
            select: { id: true },
          })
          .then((courses) => courses.map((course) => course.id))
          .then((courseIds) =>
            this.db.mediaAsset.groupBy({
              by: ['category'],
              where: {
                OR: [{ ownerCourseId: null }, { ownerCourseId: { in: courseIds } }],
              },
              _sum: { sizeBytes: true },
            }),
          )
      : Promise.resolve([]);
    const activityQuery = (period: ActivityPeriod) => {
      const keys = businessPeriodKeys(
        period,
        period === 'day' ? 7 : period === 'week' ? 8 : 12,
        end,
      );
      const firstCal = parseBusinessDateString(keys[0], 'startDate')!;
      const lastCal = parseBusinessDateString(keys[keys.length - 1], 'endDate')!;
      const rangeStart = businessDateStartUtc(
        firstCal.year,
        firstCal.month,
        firstCal.day,
      );
      let rangeEnd: Date;
      if (period === 'day') {
        rangeEnd = businessDateNextDayStartUtc(
          lastCal.year,
          lastCal.month,
          lastCal.day,
        );
      } else if (period === 'week') {
        const nextWeek = new Date(
          Date.UTC(lastCal.year, lastCal.month - 1, lastCal.day + 7),
        );
        rangeEnd = businessDateStartUtc(
          nextWeek.getUTCFullYear(),
          nextWeek.getUTCMonth() + 1,
          nextWeek.getUTCDate(),
        );
      } else {
        const nextMonth = new Date(
          Date.UTC(lastCal.year, lastCal.month, 1),
        );
        rangeEnd = businessDateStartUtc(
          nextMonth.getUTCFullYear(),
          nextMonth.getUTCMonth() + 1,
          1,
        );
      }
      const learnerScopeSql = unitIds
        ? Prisma.sql`
            JOIN "User" u ON u.id = act."userId"
            JOIN "Membership" m ON m."userId" = u.id
            WHERE u.active = TRUE
              AND m."organizationId" = ${academic}
              AND m.active = TRUE
              AND u."orgUnitId" IN (${Prisma.join(unitIds)})`
        : Prisma.sql`
            JOIN "User" u ON u.id = act."userId"
            JOIN "Membership" m ON m."userId" = u.id
            WHERE u.active = TRUE
              AND m."organizationId" = ${academic}
              AND m.active = TRUE`;
      const bucketExpr =
        period === 'day'
          ? Prisma.sql`to_char(date_trunc('day', act."activityAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`
          : period === 'week'
            ? Prisma.sql`to_char(date_trunc('week', act."activityAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`
            : Prisma.sql`to_char(date_trunc('month', act."activityAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`;
      return this.db.$queryRaw<ActivityRow[]>`
        WITH activity_events AS (
          SELECT vp."userId" AS "userId", vp."updatedAt" AS "activityAt"
          FROM "VideoProgress" vp
          JOIN "Course" c ON c.id = vp."courseId" AND c."organizationId" = ${academic}
          WHERE vp."updatedAt" >= ${rangeStart}
            AND vp."updatedAt" < ${rangeEnd}
          UNION ALL
          SELECT aa."userId" AS "userId", aa."submittedAt" AS "activityAt"
          FROM "AssessmentAttempt" aa
          WHERE aa."submittedAt" >= ${rangeStart}
            AND aa."submittedAt" < ${rangeEnd}
            AND NOT EXISTS (
              SELECT 1 FROM "CourseAssessmentLink" cal
              JOIN "Course" c ON c.id = cal."courseId"
              WHERE cal."assessmentId" = aa."assessmentId"
                AND c."organizationId" <> ${academic}
            )
          UNION ALL
          SELECT hs."userId" AS "userId", hsa."submittedAt" AS "activityAt"
          FROM "HomeworkSubmissionAttempt" hsa
          JOIN "HomeworkSubmission" hs ON hs.id = hsa."submissionId"
          JOIN "HomeworkAssignment" ha ON ha.id = hs."assignmentId"
          JOIN "Course" c ON c.id = ha."courseId" AND c."organizationId" = ${academic}
          WHERE hsa."submittedAt" >= ${rangeStart}
            AND hsa."submittedAt" < ${rangeEnd}
        )
        SELECT ${bucketExpr} AS bucket,
          COUNT(DISTINCT act."userId")::int AS count
        FROM activity_events act
        ${learnerScopeSql}
        GROUP BY 1
        ORDER BY 1`;
    };
    const auditAggregates = isGlobal
      ? this.db.$queryRaw<
          [
            {
              failedLogins24h: number;
              distinctFailedIps24h: number;
              writeEvents7d: number;
            },
          ]
        >`
      SELECT
        COUNT(*) FILTER (
          WHERE a.action = 'AUTH.LOGIN_FAILED'
            AND a."createdAt" >= ${dayAgo}
            AND EXISTS (
              SELECT 1
              FROM "User" u
              JOIN "Membership" m ON m."userId" = u.id
              WHERE m."organizationId" = ${academic}
                AND (
                  u.id = a."actorId"
                  OR lower(u.email) = lower(a."actorEmail")
                )
            )
        )::int AS "failedLogins24h",
        COUNT(DISTINCT a."ipAddress") FILTER (
          WHERE a.action = 'AUTH.LOGIN_FAILED'
            AND a."createdAt" >= ${dayAgo}
            AND a."ipAddress" IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM "User" u
              JOIN "Membership" m ON m."userId" = u.id
              WHERE m."organizationId" = ${academic}
                AND (
                  u.id = a."actorId"
                  OR lower(u.email) = lower(a."actorEmail")
                )
            )
        )::int AS "distinctFailedIps24h",
        COUNT(*) FILTER (
          WHERE a."createdAt" >= ${weekAgo}
            AND a."httpMethod" IN ('POST', 'PATCH', 'PUT', 'DELETE')
            AND EXISTS (
              SELECT 1 FROM "Membership" m
              WHERE m."organizationId" = ${academic}
                AND m."userId" = a."actorId"
            )
        )::int AS "writeEvents7d"
      FROM "AuditLog" a
      WHERE a."createdAt" >= ${weekAgo}`
      : Promise.resolve([
          { failedLogins24h: 0, distinctFailedIps24h: 0, writeEvents7d: 0 },
        ]);
    const enrollmentWhere: Prisma.EnrollmentWhereInput = {
      status: 'ACTIVE',
      course: { organizationId: academic },
      user: scopedActiveAcademicUser,
    };
    const completedSqlPredicate = canonicalCompletedEnrollmentSql();
    const topUnitsQuery = this.db.$queryRaw<TopUnitRow[]>`
      SELECT ou.id,
        ou."nameI18n" AS "nameI18n",
        COUNT(DISTINCT u.id)::int AS "memberCount",
        ROUND(
          100.0 * COUNT(DISTINCT e.id) FILTER (
            WHERE e.id IS NOT NULL AND c.id IS NOT NULL AND ${completedSqlPredicate}
          )
          / NULLIF(COUNT(DISTINCT e.id) FILTER (WHERE c.id IS NOT NULL), 0),
          1
        )::float8 AS "completionRate"
      FROM "OrgUnit" ou
      JOIN "User" u ON u."orgUnitId" = ou.id AND u.active = TRUE
      JOIN "Membership" m ON m."userId" = u.id
        AND m."organizationId" = ${academic}
        AND m.active = TRUE
      LEFT JOIN "Enrollment" e ON e."userId" = u.id AND e."status" = 'ACTIVE'
      LEFT JOIN "Course" c ON c.id = e."courseId" AND c."organizationId" = ${academic}
      WHERE ou.active = TRUE
        ${unitIds ? Prisma.sql`AND ou.id IN (${Prisma.join(unitIds)})` : Prisma.empty}
      GROUP BY ou.id, ou."nameI18n"
      HAVING COUNT(DISTINCT e.id) FILTER (WHERE c.id IS NOT NULL) > 0
      ORDER BY "completionRate" DESC, "memberCount" DESC, ou.id ASC
      LIMIT 5`;
    const completedEnrollmentCountQuery = this.db.$queryRaw<
      [{ count: number }]
    >`
      SELECT COUNT(*)::int AS count
      FROM "Enrollment" e
      JOIN "Course" c ON c.id = e."courseId" AND c."organizationId" = ${academic}
      JOIN "User" u ON u.id = e."userId" AND u.active = TRUE
      WHERE e.status = 'ACTIVE'
        ${unitSqlFilter}
        AND EXISTS (
          SELECT 1 FROM "Membership" m
          WHERE m."userId" = u.id
            AND m."organizationId" = ${academic}
            AND m.active = TRUE
        )
        AND ${completedSqlPredicate}`;
    const videoSummaryQuery = isGlobal
      ? this.db.$queryRaw<VideoSummary[]>`
      SELECT
        COALESCE(
          SUM(vp."watchTime") FILTER (
            WHERE ma."mimeType" ILIKE 'audio/%'
          ),
          0
        )::float8 AS "audioSeconds",
        COALESCE(
          SUM(vp."watchTime") FILTER (
            WHERE ma."mimeType" IS NULL
              OR ma."mimeType" NOT ILIKE 'audio/%'
          ),
          0
        )::float8 AS "videoSeconds",
        COUNT(DISTINCT vp."userId")::int AS "activeViewers"
      FROM "VideoProgress" vp
      JOIN "Course" c ON c.id = vp."courseId"
        AND c."organizationId" = ${academic}
      JOIN "Membership" m ON m."userId" = vp."userId"
        AND m."organizationId" = ${academic}
      LEFT JOIN "Lesson" l ON l.id = vp."lessonId"
      LEFT JOIN "MediaAsset" ma ON ma.id = l."primaryMediaId"
      WHERE vp."updatedAt" >= ${start}
        AND vp."updatedAt" <= ${end}`
      : Promise.resolve([]);

    const [
      units,
      roles,
      usersByUnit,
      usersByActive,
      usersByRole,
      aiByFeature,
    ] = await Promise.all([
      this.db.orgUnit.findMany({
        where: orgUnitWhere,
        select: { id: true, nameI18n: true },
      }),
      this.db.role.findMany({
        select: { id: true, nameI18n: true },
      }),
      this.db.user.groupBy({
        by: ['orgUnitId'],
        where: scopedAcademicUser,
        _count: { _all: true },
      }),
      this.db.user.groupBy({
        by: ['active'],
        where: scopedAcademicUser,
        _count: { _all: true },
      }),
      this.db.userRole.groupBy({
        by: ['roleId'],
        where: { user: scopedAcademicUser },
        _count: { _all: true },
      }),
      isGlobal
        ? this.db.aiUsageLog.groupBy({
            by: ['feature'],
            where: aiWhere,
            _sum: { points: true, totalTokens: true },
          })
        : Promise.resolve([]),
    ]);

    const [
      aiTrend,
      media,
      videoSummaryRows,
      audit,
      activityDay,
      activityWeek,
    ] = await Promise.all([
      isGlobal
        ? (() => {
            const trendKeys = businessPeriodKeys('day', 7, end);
            const tStartCal = parseBusinessDateString(trendKeys[0], 'startDate')!;
            const tEndCal = parseBusinessDateString(
              trendKeys[trendKeys.length - 1],
              'endDate',
            )!;
            const trendStartUtc = businessDateStartUtc(
              tStartCal.year,
              tStartCal.month,
              tStartCal.day,
            );
            const trendEndUtc = businessDateNextDayStartUtc(
              tEndCal.year,
              tEndCal.month,
              tEndCal.day,
            );
            return this.db.$queryRaw<{ date: string; points: number }[]>`
        SELECT to_char(date_trunc('day', a."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS date,
          COALESCE(SUM(a.points), 0)::float8 AS points
        FROM "AiUsageLog" a
        LEFT JOIN "Course" c ON c.id = a."courseId"
        WHERE a."createdAt" >= ${trendStartUtc}
          AND a."createdAt" < ${trendEndUtc}
          AND (
            c."organizationId" = ${academic}
            OR (
              a."courseId" IS NULL
              AND EXISTS (
                SELECT 1 FROM "Membership" m
                WHERE m."organizationId" = ${academic}
                  AND m."userId" = a."userId"
              )
            )
          )
        GROUP BY 1
        ORDER BY 1`;
          })()
        : Promise.resolve([]),
      mediaQuery,
      videoSummaryQuery,
      auditAggregates,
      activityQuery('day'),
      activityQuery('week'),
    ]);

    const [
      activityMonth,
      enrollments,
      completedEnrollmentRows,
      topUnits,
    ] = await Promise.all([
      activityQuery('month'),
      this.db.enrollment.aggregate({
        where: enrollmentWhere,
        _count: { _all: true },
      }),
      completedEnrollmentCountQuery,
      topUnitsQuery,
    ]);
    const completedEnrollmentCount = Number(
      completedEnrollmentRows[0]?.count ?? 0,
    );

    const videoSummary = videoSummaryRows[0] ?? {
      audioSeconds: 0,
      videoSeconds: 0,
      activeViewers: 0,
    };

    const countByUnit = new Map(
      usersByUnit.map((row) => [row.orgUnitId, row._count._all]),
    );
    const countByRole = new Map(
      usersByRole.map((row) => [row.roleId, row._count._all]),
    );
    const activeCounts = new Map(
      usersByActive.map((row) => [row.active, row._count._all]),
    );
    const totalUsers = [...activeCounts.values()].reduce(
      (total, count) => total + count,
      0,
    );
    const visibleRoles = isGlobal
      ? roles
      : roles.filter((role) => (countByRole.get(role.id) ?? 0) > 0);
    const activeUsersChart = {
      day: this.fillActivityChart(activityDay, 'day', 7, end),
      week: this.fillActivityChart(activityWeek, 'week', 8, end),
      month: this.fillActivityChart(activityMonth, 'month', 12, end),
    };
    const failedLogins24h = Number(audit[0]?.failedLogins24h ?? 0);
    const completionRate = enrollments._count._all
      ? this.roundRate(completedEnrollmentCount, enrollments._count._all)
      : 0;
    const featureTotals = aiByFeature.map((feature) => ({
      feature: feature.feature,
      points: feature._sum.points ?? 0,
      tokens: feature._sum.totalTokens ?? 0,
    }));
    const trendByDate = new Map(
      aiTrend.map((row) => [row.date, row.points]),
    );
    const trend7d = businessPeriodKeys('day', 7, end).map((key) => ({
      date: key,
      points: trendByDate.get(key) ?? 0,
    }));
    const bytes = (category: string) =>
      Number(
        media.find((row) => row.category === category)?._sum.sizeBytes ?? 0n,
      );
    const totalBytes = media.reduce(
      (total, row) => total + Number(row._sum.sizeBytes ?? 0n),
      0,
    );
    return {
      orgHeadline: {
        totalUsers,
        totalOrgUnits: units.length,
        totalRoles: visibleRoles.length,
      },
      aiTokens: {
        usedPoints: featureTotals.reduce(
          (total, item) => total + item.points,
          0,
        ),
        quotaPoints: isGlobal ? 10000 : 0,
        breakdownByFeature: featureTotals,
        trend7d,
      },
      mediaStorage: {
        totalBytes,
        limitBytes: isGlobal ? 5 * 1024 ** 3 : 0,
        breakdown: {
          media: bytes('MEDIA'),
          videoTranscode: bytes('VIDEO_TRANSCODE'),
          homeworkSignature: bytes('HOMEWORK_SIGNATURE'),
          export: bytes('EXPORT'),
        },
      },
      videoStreaming: {
        totalMinutes:
          (videoSummary.videoSeconds + videoSummary.audioSeconds) / 60,
        videoMinutes: videoSummary.videoSeconds / 60,
        audioMinutes: videoSummary.audioSeconds / 60,
        activeViewers: videoSummary.activeViewers,
        periodStart: start,
        periodEnd: end,
      },
      security: {
        failedLogins24h,
        distinctFailedIps24h: Number(audit[0]?.distinctFailedIps24h ?? 0),
        writeEvents7d: Number(audit[0]?.writeEvents7d ?? 0),
      },
      orgSnapshot: {
        byRole: visibleRoles.map((role) => ({
          roleId: role.id,
          roleNameI18n: role.nameI18n,
          count: countByRole.get(role.id) ?? 0,
        })),
        byUnit: units.map((unit) => ({
          unitId: unit.id,
          unitNameI18n: unit.nameI18n,
          count: countByUnit.get(unit.id) ?? 0,
        })),
        totals: {
          totalUsers,
          units: units.length,
          roles: visibleRoles.length,
          activeUsers: activeCounts.get(true) ?? 0,
          suspendedUsers: activeCounts.get(false) ?? 0,
        },
      },
      activeUsersChart,
      trainingKpis: {
        totalEnrollments: enrollments._count._all,
        completedEnrollments: completedEnrollmentCount,
        completionRate,
        totalAttempts: 0,
        passedAttempts: 0,
        passRate: 0,
        averageScore: 0,
        activeLearnersToday:
          activeUsersChart.day[activeUsersChart.day.length - 1]?.count ?? 0,
        topUnits,
      },
      actionAlerts: {
        pendingCertificates: 0,
        pendingEnrollments: 0,
        failedLogins24h,
      },
      reportingTimezone: BUSINESS_TIMEZONE,
      capabilities: {
        viewOperationalTelemetry: isGlobal,
      },
    };
  }

  private roundRate(numerator: number, denominator: number) {
    return Math.round((numerator / denominator) * 1000) / 10;
  }

  private fillActivityChart(
    rows: ActivityRow[],
    period: ActivityPeriod,
    count: number,
    end: Date,
  ): ActivityChart {
    const byDate = new Map(rows.map((row) => [row.bucket, row.count]));
    return businessPeriodKeys(period, count, end).map((label) => ({
      label,
      count: byDate.get(label) ?? 0,
    }));
  }
}
