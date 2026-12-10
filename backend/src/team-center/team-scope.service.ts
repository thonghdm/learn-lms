import { ForbiddenException, Injectable } from '@nestjs/common';
import { OrgUnitType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export interface TeamScopeSummary {
  hasAccess: boolean;
  canAccessConsole: boolean;
  hasDashboardAccess: boolean;
  hasAttendanceAccess: boolean;
  hasCertificatesAccess: boolean;
  proctoredSessionCount: number;
  managedRootUnits: {
    id: string;
    code: string;
    nameI18n: unknown;
    type: OrgUnitType;
    parentId: string | null;
  }[];
  managedUnitIds: string[];
  totalUnits: number;
  totalEmployees: number;
}

@Injectable()
export class TeamScopeService {
  constructor(private readonly db: PrismaService) {}

  getManagedRootUnits(userId: string) {
    return this.db.orgUnit.findMany({
      where: { managerUserId: userId, active: true },
      select: {
        id: true,
        code: true,
        nameI18n: true,
        type: true,
        parentId: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
  }

  async getManagedOrgUnitIds(userId: string): Promise<string[]> {
    const rows = await this.db.$queryRaw<{ id: string }[]>(Prisma.sql`
      WITH RECURSIVE tree AS (
        SELECT id, ARRAY[id] AS path, 1 AS depth
        FROM "OrgUnit"
        WHERE "managerUserId" = ${userId} AND "active" = TRUE
        UNION
        SELECT o.id, tree.path || o.id, tree.depth + 1
        FROM "OrgUnit" o
        INNER JOIN tree ON o."parentId" = tree.id
        WHERE o."active" = TRUE
          AND tree.depth < 20
          AND NOT (o.id = ANY(tree.path))
      )
      SELECT DISTINCT id FROM tree
    `);
    return rows.map((row) => row.id);
  }

  async getScopeSummary(userId: string): Promise<TeamScopeSummary> {
    const [managedRootUnits, managedUnitIds, proctoredSessionCount, actor] =
      await Promise.all([
        this.getManagedRootUnits(userId),
        this.getManagedOrgUnitIds(userId),
        this.db.offlineSession.count({
          where: {
            proctorUserId: userId,
            status: { not: 'CANCELLED' },
            course: { organizationId: ACADEMIC_ORGANIZATION_ID },
          },
        }),
        this.db.user.findUnique({
          where: { id: userId },
          select: { canAccessConsole: true, role: true },
        }),
      ]);
    const capabilities = {
      canAccessConsole: Boolean(
        actor?.canAccessConsole || actor?.role === 'admin',
      ),
      hasAccess: managedUnitIds.length > 0 || proctoredSessionCount > 0,
      hasDashboardAccess: managedUnitIds.length > 0,
      hasCertificatesAccess: managedUnitIds.length > 0,
      hasAttendanceAccess: proctoredSessionCount > 0,
      proctoredSessionCount,
    };
    if (!managedUnitIds.length) {
      return {
        ...capabilities,
        managedRootUnits: [],
        managedUnitIds: [],
        totalUnits: 0,
        totalEmployees: 0,
      };
    }
    const totalEmployees = await this.db.user.count({
      where: {
        active: true,
        orgUnitId: { in: managedUnitIds },
        memberships: {
          some: { organizationId: ACADEMIC_ORGANIZATION_ID, active: true },
        },
      },
    });
    return {
      ...capabilities,
      managedRootUnits,
      managedUnitIds,
      totalUnits: managedUnitIds.length,
      totalEmployees,
    };
  }

  /** Returns `orgUnitId` plus all of its descendants, or throws 403 when outside scope. */
  async assertOrgUnitInScope(
    userId: string,
    orgUnitId: string,
    managedUnitIds?: string[],
  ): Promise<string[]> {
    const managed = managedUnitIds ?? (await this.getManagedOrgUnitIds(userId));
    if (!managed.includes(orgUnitId))
      throw new ForbiddenException('Organization unit is outside your scope');
    const managedSet = new Set(managed);
    const units = await this.db.orgUnit.findMany({
      where: { id: { in: managed } },
      select: { id: true, parentId: true },
    });
    const children = new Map<string, string[]>();
    for (const unit of units) {
      if (!unit.parentId || !managedSet.has(unit.parentId)) continue;
      const list = children.get(unit.parentId) ?? [];
      list.push(unit.id);
      children.set(unit.parentId, list);
    }
    const result = new Set<string>([orgUnitId]);
    const queue = [orgUnitId];
    while (queue.length) {
      for (const childId of children.get(queue.shift()!) ?? []) {
        if (result.has(childId)) continue;
        result.add(childId);
        queue.push(childId);
      }
    }
    return [...result];
  }
}
