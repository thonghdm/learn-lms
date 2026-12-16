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
import { academic, academicUser } from './report-data.service';

const DAY = 86400000;
const CACHE_TTL = 30000;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

type ActivityPeriod = 'day' | 'week' | 'month';
type ActivityRow = { bucket: Date; count: number };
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
}

@Injectable()
export class AdminOverviewService {
  private readonly cache = new Map<
    number,
    { expiresAt: number; value: OverviewSummary }
  >();

  constructor(private readonly db: PrismaService) {}

  async summary(
    actorId: string,
    days = 7,
    refresh = false,
  ): Promise<OverviewSummary> {
    const summary = await this.sharedSummary(days, refresh);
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
    days = 7,
    refresh = false,
  ): Promise<OverviewSummary> {
    const now = new Date();
    const cached = this.cache.get(days);
    if (!refresh && cached && cached.expiresAt > now.getTime())
      return cached.value;

    const value = await this.buildSummary(days, now);
    this.cache.set(days, { expiresAt: Date.now() + CACHE_TTL, value });
    return value;
  }

  private async buildSummary(
    days: number,
    end: Date,
  ): Promise<OverviewSummary> {
    const start = new Date(end.getTime() - days * DAY);
    const dayAgo = new Date(end.getTime() - DAY);
    const weekAgo = new Date(end.getTime() - 7 * DAY);
    const trendStart = new Date(end.getTime() - 6 * DAY);
    const aiWhere: Prisma.AiUsageLogWhereInput = {
      OR: [
        { course: { organizationId: academic } },
        {
          courseId: null,
          user: { memberships: { some: { organizationId: academic } } },
        },
      ],
    };
    const academicCourseIds = this.db.course
      .findMany({
        where: { organizationId: academic },
        select: { id: true },
      })
      .then((courses) => courses.map((course) => course.id));
    const mediaQuery = academicCourseIds.then((courseIds) =>
      this.db.mediaAsset.groupBy({
        by: ['category'],
        where: {
          OR: [{ ownerCourseId: null }, { ownerCourseId: { in: courseIds } }],
        },
        _sum: { sizeBytes: true },
      }),
    );
    const activityQuery = (period: ActivityPeriod) => {
      if (period === 'day')
        return this.db.$queryRaw<ActivityRow[]>`
          SELECT (date_trunc('day', a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS bucket,
            COUNT(DISTINCT a."actorId")::int AS count
          FROM "AuditLog" a
          WHERE a.status = 'SUCCESS'
            AND a."actorId" IS NOT NULL
            AND a."createdAt" >= (date_trunc('day', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - INTERVAL '6 days'
            AND a."createdAt" < (date_trunc('day', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') + INTERVAL '1 day'
            AND EXISTS (
              SELECT 1 FROM "Membership" m
              WHERE m."organizationId" = ${academic}
                AND m."userId" = a."actorId"
            )
          GROUP BY bucket
          ORDER BY bucket`;
      if (period === 'week')
        return this.db.$queryRaw<ActivityRow[]>`
          SELECT (date_trunc('week', a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS bucket,
            COUNT(DISTINCT a."actorId")::int AS count
          FROM "AuditLog" a
          WHERE a.status = 'SUCCESS'
            AND a."actorId" IS NOT NULL
            AND a."createdAt" >= (date_trunc('week', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - INTERVAL '7 weeks'
            AND a."createdAt" < (date_trunc('week', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') + INTERVAL '1 week'
            AND EXISTS (
              SELECT 1 FROM "Membership" m
              WHERE m."organizationId" = ${academic}
                AND m."userId" = a."actorId"
            )
          GROUP BY bucket
          ORDER BY bucket`;
      return this.db.$queryRaw<ActivityRow[]>`
        SELECT (date_trunc('month', a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS bucket,
          COUNT(DISTINCT a."actorId")::int AS count
        FROM "AuditLog" a
        WHERE a.status = 'SUCCESS'
          AND a."actorId" IS NOT NULL
          AND a."createdAt" >= (date_trunc('month', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') - INTERVAL '11 months'
          AND a."createdAt" < (date_trunc('month', ${end} AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') + INTERVAL '1 month'
          AND EXISTS (
            SELECT 1 FROM "Membership" m
            WHERE m."organizationId" = ${academic}
              AND m."userId" = a."actorId"
          )
        GROUP BY bucket
        ORDER BY bucket`;
    };
    const auditAggregates = this.db.$queryRaw<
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
      WHERE a."createdAt" >= ${weekAgo}`;
    const enrollmentWhere: Prisma.EnrollmentWhereInput = {
      status: 'ACTIVE',
      course: { organizationId: academic },
      user: academicUser,
    };
    const completedSqlPredicate = Prisma.sql`
      e.progress >= 100
      AND EXISTS (
        SELECT 1 FROM "Lesson" l WHERE l."courseId" = e."courseId"
      )
      AND NOT EXISTS (
        SELECT 1 FROM "HomeworkAssignment" ha
        WHERE ha."courseId" = e."courseId"
          AND ha.status = 'PUBLISHED'
          AND ha."requiredForCompletion" = TRUE
          AND NOT EXISTS (
            SELECT 1 FROM "HomeworkSubmission" hs
            WHERE hs."assignmentId" = ha.id
              AND hs."userId" = e."userId"
              AND hs."currentStatus" = 'APPROVED'
          )
      )
      AND NOT EXISTS (
        SELECT 1 FROM "CourseAssessmentLink" cal
        JOIN "Assessment" a ON a.id = cal."assessmentId"
        WHERE cal."courseId" = e."courseId"
          AND cal."requiredForCompletion" = TRUE
          AND a.status = 'PUBLISHED'
          AND NOT EXISTS (
            SELECT 1 FROM "AssessmentAttempt" aa
            WHERE aa."assessmentId" = cal."assessmentId"
              AND aa."userId" = e."userId"
              AND aa.passed = TRUE
          )
      )
    `;
    const topUnitsQuery = this.db.$queryRaw<TopUnitRow[]>`
      SELECT ou.id,
        ou."nameI18n" AS "nameI18n",
        COUNT(DISTINCT u.id)::int AS "memberCount",
        ROUND(
          100.0 * COUNT(DISTINCT e.id) FILTER (
            WHERE ${completedSqlPredicate}
          )
          / NULLIF(COUNT(DISTINCT e.id), 0),
          1
        )::float8 AS "completionRate"
      FROM "OrgUnit" ou
      JOIN "User" u ON u."orgUnitId" = ou.id
      JOIN "Membership" m ON m."userId" = u.id
        AND m."organizationId" = ${academic}
      LEFT JOIN "Enrollment" e ON e."userId" = u.id AND e."status" = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM "Course" c
          WHERE c.id = e."courseId"
            AND c."organizationId" = ${academic}
        )
      WHERE ou.active = TRUE
      GROUP BY ou.id, ou."nameI18n"
      HAVING COUNT(DISTINCT e.id) > 0
      ORDER BY "completionRate" DESC, "memberCount" DESC, ou.id ASC
      LIMIT 5`;
    const completedEnrollmentCountQuery = this.db.$queryRaw<
      [{ count: number }]
    >`
      SELECT COUNT(*)::int AS count
      FROM "Enrollment" e
      JOIN "Course" c ON c.id = e."courseId" AND c."organizationId" = ${academic}
      JOIN "User" u ON u.id = e."userId"
      WHERE e.status = 'ACTIVE'
        AND EXISTS (
          SELECT 1 FROM "Membership" m
          WHERE m."userId" = u.id
            AND m."organizationId" = ${academic}
        )
        AND ${completedSqlPredicate}`;
    const videoSummaryQuery = this.db.$queryRaw<VideoSummary[]>`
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
        AND vp."updatedAt" <= ${end}`;

    const [
      units,
      roles,
      usersByUnit,
      usersByActive,
      usersByRole,
      aiByFeature,
    ] = await Promise.all([
      this.db.orgUnit.findMany({
        select: { id: true, nameI18n: true },
      }),
      this.db.role.findMany({
        select: { id: true, nameI18n: true },
      }),
      this.db.user.groupBy({
        by: ['orgUnitId'],
        where: academicUser,
        _count: { _all: true },
      }),
      this.db.user.groupBy({
        by: ['active'],
        where: academicUser,
        _count: { _all: true },
      }),
      this.db.userRole.groupBy({
        by: ['roleId'],
        where: { user: academicUser },
        _count: { _all: true },
      }),
      this.db.aiUsageLog.groupBy({
        by: ['feature'],
        where: aiWhere,
        _sum: { points: true, totalTokens: true },
      }),
    ]);

    const [
      aiTrend,
      media,
      videoSummaryRows,
      audit,
      activityDay,
      activityWeek,
    ] = await Promise.all([
      this.db.$queryRaw<{ date: Date; points: number }[]>`
        SELECT (date_trunc('day', a."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS date,
          COALESCE(SUM(a.points), 0)::float8 AS points
        FROM "AiUsageLog" a
        LEFT JOIN "Course" c ON c.id = a."courseId"
        WHERE a."createdAt" >= ${trendStart}
          AND a."createdAt" <= ${end}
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
        GROUP BY date
        ORDER BY date`,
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
      aiTrend.map((row) => [dateKey(row.date), row.points]),
    );
    const trend7d = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(end.getTime() - (6 - index) * DAY);
      const key = dateKey(date);
      return { date: key, points: trendByDate.get(key) ?? 0 };
    });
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
        totalRoles: roles.length,
      },
      aiTokens: {
        usedPoints: featureTotals.reduce(
          (total, item) => total + item.points,
          0,
        ),
        quotaPoints: 10000,
        breakdownByFeature: featureTotals,
        trend7d,
      },
      mediaStorage: {
        totalBytes,
        limitBytes: 5 * 1024 ** 3,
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
        byRole: roles.map((role) => ({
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
          roles: roles.length,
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
    const current = new Date(
      Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()),
    );
    if (period === 'week')
      current.setUTCDate(
        current.getUTCDate() - ((current.getUTCDay() + 6) % 7),
      );
    if (period === 'month') current.setUTCDate(1);
    const byDate = new Map(rows.map((row) => [dateKey(row.bucket), row.count]));
    return Array.from({ length: count }, (_, index) => {
      const bucket = new Date(current);
      if (period === 'day')
        bucket.setUTCDate(bucket.getUTCDate() - count + 1 + index);
      else if (period === 'week')
        bucket.setUTCDate(bucket.getUTCDate() - (count - 1 - index) * 7);
      else bucket.setUTCMonth(bucket.getUTCMonth() - count + 1 + index);
      const label = dateKey(bucket);
      return { label, count: byDate.get(label) ?? 0 };
    });
  }
}
