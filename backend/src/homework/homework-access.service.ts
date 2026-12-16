import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Actor, Db, RbacService } from '../rbac/rbac.service';

type OrgUnitScopeRow = {
  id: string;
  parentId: string | null;
  managerUserId: string | null;
};

export function resolveManagedOrgUnitIds(
  units: readonly OrgUnitScopeRow[],
  actorId: string,
): string[] {
  const visible = new Set(
    units
      .filter((unit) => unit.managerUserId === actorId)
      .map((unit) => unit.id),
  );
  if (!visible.size) return [];

  const childrenByParent = new Map<string, string[]>();
  for (const unit of units) {
    if (!unit.parentId) continue;
    const siblings = childrenByParent.get(unit.parentId) ?? [];
    siblings.push(unit.id);
    childrenByParent.set(unit.parentId, siblings);
  }

  const queue = [...visible];
  for (let index = 0; index < queue.length; index++) {
    for (const childId of childrenByParent.get(queue[index]) ?? []) {
      if (visible.has(childId)) continue;
      visible.add(childId);
      queue.push(childId);
    }
  }
  return [...visible];
}

@Injectable()
export class HomeworkAccessService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  async visibleOrgUnitIds(
    actorId: string,
    db: Db = this.db,
    actor?: Actor,
  ): Promise<string[] | null> {
    const reviewer = actor ?? (await this.rbac.user(actorId, db));
    if (
      reviewer.active &&
      reviewer.userRoles.some(({ role }) => role.isSystemAdmin)
    )
      return null;
    const units = await db.orgUnit.findMany({
      select: { id: true, parentId: true, managerUserId: true },
    });
    return resolveManagedOrgUnitIds(units, actorId);
  }
}
