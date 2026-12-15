import { ForbiddenException, Injectable } from '@nestjs/common';
import { OrgUnitType, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const ACADEMIC_ORGANIZATION_ID = 'default-academic';
export const activeAcademicMembership = {
  organizationId: ACADEMIC_ORGANIZATION_ID,
  active: true,
} satisfies Prisma.MembershipWhereInput;
export const activeAcademicUser = {
  active: true,
  memberships: { some: activeAcademicMembership },
} satisfies Prisma.UserWhereInput;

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

export async function managedOrgUnitIds(
  db: Prisma.TransactionClient,
  userId: string,
): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
      WITH RECURSIVE tree AS (
        SELECT u.id, ARRAY[u.id] AS path, 1 AS depth
        FROM "OrgUnit" u
        JOIN "User" m ON m.id = u."managerUserId" AND m.active
        JOIN "Membership" a ON a."userId" = m.id
          AND a."organizationId" = ${ACADEMIC_ORGANIZATION_ID} AND a.active
        WHERE u."managerUserId" = ${userId} AND u.active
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

@Injectable()
export class TeamScopeService {
  constructor(private readonly db: PrismaService) {}

  getManagedRootUnits(userId: string) {
    return this.db.orgUnit.findMany({
      where: {
        managerUserId: userId,
        active: true,
        manager: activeAcademicUser,
      },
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

  getManagedOrgUnitIds(userId: string) {
    return managedOrgUnitIds(this.db, userId);
  }

  async getScopeSummary(userId: string): Promise<TeamScopeSummary> {
    const [managedRootUnits, managedUnitIds, proctoredSessionCount, actor] =
      await Promise.all([
        this.getManagedRootUnits(userId),
        this.getManagedOrgUnitIds(userId),
        this.db.offlineSession.count({
          where: {
            proctorUserId: userId,
            proctor: activeAcademicUser,
            status: { not: 'CANCELLED' },
            course: { organizationId: ACADEMIC_ORGANIZATION_ID },
          },
        }),
        this.db.user.findUnique({
          where: { id: userId },
          select: {
            canAccessConsole: true,
            userRoles: { select: { role: { select: { isSystemAdmin: true } } } },
          },
        }),
      ]);
    const capabilities = {
      canAccessConsole: Boolean(
        actor?.canAccessConsole ||
          actor?.userRoles.some((link) => link.role.isSystemAdmin),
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
        ...activeAcademicUser,
        orgUnitId: { in: managedUnitIds },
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
