import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RbacService, isAdmin } from '../rbac/rbac.service';
import {
  activeAcademicUser,
  TeamScopeService,
} from '../team-center/team-scope.service';

const types = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
];
const minimum = 10;
const suppressed = { suppressed: true } as const;

function privateCounts(counts: number[]) {
  return counts.some((value) => value > 0 && value < minimum);
}

@Injectable()
export class PersonalityReportService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly scope: TeamScopeService,
  ) {}

  async monthly(userId: string, month?: string) {
    const actor = await this.rbac.user(userId);
    if (!(await this.rbac.hasActiveAcademicMembership(userId)))
      throw new ForbiddenException();
    const admin = isAdmin(actor);
    const managed = new Set(
      admin ? [] : await this.scope.getManagedOrgUnitIds(userId),
    );
    if (!admin && !managed.size) throw new ForbiddenException();
    const offset = 7 * 60 * 60 * 1000;
    const now = new Date(Date.now() + offset);
    const lastMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1),
    );
    const period = month ?? lastMonth.toISOString().slice(0, 7);
    if (!/^20\d{2}-(?:0[1-9]|1[0-2])$/.test(period))
      throw new BadRequestException('invalidMonth');
    const calendar = new Date(period + '-01T00:00:00Z');
    const start = new Date(calendar.getTime() - offset);
    if (start > lastMonth) throw new BadRequestException('periodOpen');
    const end = new Date(
      Date.UTC(calendar.getUTCFullYear(), calendar.getUTCMonth() + 1, 1) - offset,
    );
    const [units, users] = await this.db.$transaction([
      this.db.orgUnit.findMany({
        where: { active: true },
        select: { id: true, code: true, parentId: true, nameI18n: true },
        orderBy: { code: 'asc' },
      }),
      this.db.user.findMany({
        where: { ...activeAcademicUser, createdAt: { lt: end } },
        select: {
          orgUnitId: true,
          personalityPreference: {
            select: { decision: true, decidedAt: true, shareAggregates: true },
          },
          personalityAttempts: {
            where: {
              startedAt: { lt: end },
              OR: [
                { completedAt: { gte: start, lt: end } },
                { status: 'IN_PROGRESS' },
              ],
            },
            orderBy: [
              { completedAt: { sort: 'desc', nulls: 'last' } },
              { id: 'desc' },
            ],
            select: {
              status: true,
              result: { select: { personalityType: true } },
            },
          },
        },
      }),
    ]);
    const byId = new Map(units.map((unit) => [unit.id, unit]));
    const headquarters = units.find(
      ({ code, parentId }) => code === 'HQ' && !parentId,
    );
    const regionUnits = units.filter(({ id, parentId }) =>
      parentId === null
        ? id !== headquarters?.id
        : parentId === headquarters?.id,
    );
    const regions = new Map<string, typeof users>();
    for (const user of users) {
      if (!admin && (!user.orgUnitId || !managed.has(user.orgUnitId))) continue;
      let unit = user.orgUnitId ? byId.get(user.orgUnitId) : undefined;
      if (!unit) continue;
      const seen = new Set<string>();
      if (admin) {
        while (
          unit.parentId &&
          unit.parentId !== headquarters?.id &&
          !seen.has(unit.id)
        ) {
          seen.add(unit.id);
          const parent = byId.get(unit.parentId);
          if (!parent) break;
          unit = parent;
        }
      } else {
        while (
          unit.parentId &&
          managed.has(unit.parentId) &&
          !seen.has(unit.id)
        ) {
          seen.add(unit.id);
          const parent = byId.get(unit.parentId);
          if (!parent) break;
          unit = parent;
        }
      }
      const group = regions.get(unit.id) ?? [];
      group.push(user);
      regions.set(unit.id, group);
    }

    function summarize(cohort: typeof users) {
      const statuses = {
        completed: 0,
        inProgress: 0,
        declined: 0,
        notStarted: 0,
      };
      const distribution = Object.fromEntries(types.map((type) => [type, 0]));
      let unknown = 0;
      let contributors = 0;
      let attempts = 0;
      for (const user of cohort) {
        const finished = user.personalityAttempts.filter(
          (attempt) => attempt.status === 'COMPLETED',
        );
        const preference = user.personalityPreference;
        if (finished.length) statuses.completed++;
        else if (
          user.personalityAttempts.some(
            (attempt) => attempt.status === 'IN_PROGRESS',
          )
        )
          statuses.inProgress++;
        else if (
          preference?.decision === 'DECLINED' &&
          preference.decidedAt &&
          preference.decidedAt >= start &&
          preference.decidedAt < end
        )
          statuses.declined++;
        else statuses.notStarted++;
        attempts += finished.length;
        const result = finished[0]?.result;
        if (!preference?.shareAggregates || !result) continue;
        contributors++;
        if (Object.hasOwn(distribution, result.personalityType))
          distribution[result.personalityType]++;
        else unknown++;
      }
      const groups = { NT: 0, NF: 0, SJ: 0, SP: 0 };
      for (const type of types) {
        const group = (
          type[1] === 'N' ? type.slice(1, 3) : type[1] + type[3]
        ) as keyof typeof groups;
        groups[group] += distribution[type];
      }
      return {
        participation:
          cohort.length < minimum || privateCounts(Object.values(statuses))
            ? suppressed
            : {
                suppressed: false as const,
                total: cohort.length,
                statuses,
                attempts,
                completionRate: statuses.completed / cohort.length,
              },
        personality:
          contributors < minimum ||
          privateCounts([statuses.completed - contributors, cohort.length - contributors]) ||
          privateCounts([...Object.values(distribution), unknown])
            ? suppressed
            : { suppressed: false as const, distribution, groups, unknown },
      };
    }

    if (regionUnits.length > 1) {
      return {
        period,
        rows: units
          .filter(({ id }) => regions.has(id) && (admin || managed.has(id)))
          .map(({ id, nameI18n }) => ({
            id,
            name: nameI18n,
            ...summarize(regions.get(id) ?? []),
          })),
      };
    }
    return {
      period,
      rows: admin
        ? [{ id: null, name: null, ...summarize(users) }]
        : [...regions.keys()]
            .filter((id) => managed.has(id))
            .map((id) => ({
              id,
              name: byId.get(id)?.nameI18n,
              participation: suppressed,
              personality: suppressed,
            })),
    };
  }
}
