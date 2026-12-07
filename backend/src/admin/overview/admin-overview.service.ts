import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { academic, academicUser } from './report-data.service';
const DAY = 86400000;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);
@Injectable()
export class AdminOverviewService {
  constructor(private readonly db: PrismaService) {}
  async summary(days = 7) {
    const end = new Date(),
      start = new Date(end.getTime() - days * DAY),
      dayAgo = new Date(end.getTime() - DAY),
      weekAgo = new Date(end.getTime() - 7 * DAY);
    const users = await this.db.user.findMany({
      where: academicUser,
      select: {
        id: true,
        active: true,
        orgUnitId: true,
        userRoles: { select: { roleId: true } },
      },
    });
    const ids = users.map((u) => u.id);
    const aiWhere: Prisma.AiUsageLogWhereInput = {
      OR: [
        { course: { organizationId: academic } },
        { courseId: null, userId: { in: ids } },
      ],
    };
    const [units, roles, ai, media, progress, failed, writeEvents, activity] =
      await Promise.all([
        this.db.orgUnit.findMany({ select: { id: true, nameI18n: true } }),
        this.db.role.findMany({ select: { id: true, nameI18n: true } }),
        this.db.aiUsageLog.findMany({
          where: aiWhere,
          select: {
            feature: true,
            points: true,
            totalTokens: true,
            createdAt: true,
          },
        }),
        this.db.mediaAsset.groupBy({
          by: ['category'],
          where: {
            OR: [
              { ownerCourseId: null },
              {
                ownerCourseId: {
                  in: (
                    await this.db.course.findMany({
                      where: { organizationId: academic },
                      select: { id: true },
                    })
                  ).map((c) => c.id),
                },
              },
            ],
          },
          _sum: { sizeBytes: true },
        }),
        this.db.videoProgress.findMany({
          where: {
            userId: { in: ids },
            course: { organizationId: academic },
            updatedAt: { gte: start, lte: end },
          },
          select: {
            userId: true,
            watchTime: true,
            lesson: { select: { primaryMediaId: true } },
          },
        }),
        this.db.auditLog.findMany({
          where: {
            action: 'AUTH.LOGIN_FAILED',
            createdAt: { gte: dayAgo, lte: end },
          },
          select: { ipAddress: true },
        }),
        this.db.auditLog.count({
          where: {
            createdAt: { gte: weekAgo, lte: end },
            httpMethod: { in: ['POST', 'PATCH', 'PUT', 'DELETE'] },
          },
        }),
        this.db.auditLog.findMany({
          where: {
            actorId: { in: ids },
            status: 'SUCCESS',
            createdAt: { gte: new Date(end.getTime() - 366 * DAY), lte: end },
          },
          select: { actorId: true, createdAt: true },
        }),
      ]);
    const featureTotals = new Map<
      string,
      { feature: string; points: number; tokens: number }
    >();
    for (const log of ai) {
      const total = featureTotals.get(log.feature) ?? {
        feature: log.feature,
        points: 0,
        tokens: 0,
      };
      total.points += log.points;
      total.tokens += log.totalTokens;
      featureTotals.set(log.feature, total);
    }
    const trend7d = Array.from({ length: 7 }, (_, i) => {
      const date = dateKey(new Date(end.getTime() - (6 - i) * DAY));
      return {
        date,
        points: ai
          .filter((log) => dateKey(log.createdAt) === date)
          .reduce((sum, log) => sum + log.points, 0),
      };
    });
    const mediaIds = progress.flatMap((p) =>
      p.lesson.primaryMediaId ? [p.lesson.primaryMediaId] : [],
    );
    const audio = new Set(
      (
        await this.db.mediaAsset.findMany({
          where: { id: { in: mediaIds }, mimeType: { startsWith: 'audio/' } },
          select: { id: true },
        })
      ).map((a) => a.id),
    );
    let videoSeconds = 0,
      audioSeconds = 0;
    for (const p of progress) {
      if (p.lesson.primaryMediaId && audio.has(p.lesson.primaryMediaId))
        audioSeconds += p.watchTime;
      else videoSeconds += p.watchTime;
    }
    const bytes = (category: string) =>
      Number(media.find((g) => g.category === category)?._sum.sizeBytes ?? 0n);
    const chart = (count: number, step: number) =>
      Array.from({ length: count }, (_, i) => {
        const until = new Date(end.getTime() - (count - 1 - i) * step * DAY);
        const since = new Date(until.getTime() - step * DAY);
        return {
          label: dateKey(until),
          count: new Set(
            activity
              .filter((a) => a.createdAt > since && a.createdAt <= until)
              .map((a) => a.actorId),
          ).size,
        };
      });
    return {
      orgHeadline: { totalUsers: users.length, totalOrgUnits: units.length },
      aiTokens: {
        usedPoints: ai.reduce((n, a) => n + a.points, 0),
        quotaPoints: 10000,
        breakdownByFeature: [...featureTotals.values()],
        trend7d,
      },
      mediaStorage: {
        totalBytes: media.reduce(
          (n, m) => n + Number(m._sum.sizeBytes ?? 0n),
          0,
        ),
        limitBytes: 5 * 1024 ** 3,
        breakdown: {
          media: bytes('MEDIA'),
          videoTranscode: bytes('VIDEO_TRANSCODE'),
          homeworkSignature: bytes('HOMEWORK_SIGNATURE'),
          export: bytes('EXPORT'),
        },
      },
      videoStreaming: {
        totalMinutes: (videoSeconds + audioSeconds) / 60,
        videoMinutes: videoSeconds / 60,
        audioMinutes: audioSeconds / 60,
        activeViewers: new Set(progress.map((p) => p.userId)).size,
        periodStart: start,
        periodEnd: end,
      },
      security: {
        failedLogins24h: failed.length,
        distinctFailedIps24h: new Set(
          failed.flatMap((a) => (a.ipAddress ? [a.ipAddress] : [])),
        ).size,
        writeEvents7d: writeEvents,
      },
      orgSnapshot: {
        byRole: roles.map((role) => ({
          roleId: role.id,
          roleNameI18n: role.nameI18n,
          count: users.filter((u) =>
            u.userRoles.some((r) => r.roleId === role.id),
          ).length,
        })),
        byUnit: units.map((unit) => ({
          unitId: unit.id,
          unitNameI18n: unit.nameI18n,
          count: users.filter((u) => u.orgUnitId === unit.id).length,
        })),
        totals: {
          totalUsers: users.length,
          units: units.length,
          roles: roles.length,
          activeUsers: users.filter((u) => u.active).length,
          suspendedUsers: users.filter((u) => !u.active).length,
        },
      },
      activeUsersChart: {
        day: chart(7, 1),
        week: chart(12, 7),
        month: chart(12, 30),
      },
    };
  }
}
