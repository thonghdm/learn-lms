import { Db } from '../../rbac/rbac.service';

export async function moveUserOrgUnit(
  db: Db,
  userId: string,
  fromOrgUnitId: string | null,
  toOrgUnitId: string | null,
): Promise<boolean> {
  if (fromOrgUnitId === toOrgUnitId) return false;
  if (fromOrgUnitId) {
    await db.orgUnit.updateMany({
      where: { id: fromOrgUnitId, managerUserId: userId },
      data: { managerUserId: null },
    });
  }
  await db.user.update({
    where: { id: userId },
    data: { orgUnitId: toOrgUnitId },
  });
  return true;
}

export async function hasActiveOrgUnitAncestry(
  db: Db,
  orgUnitId: string,
): Promise<boolean> {
  const visited = new Set<string>();
  let cursor: string | null = orgUnitId;
  while (cursor) {
    if (visited.has(cursor)) return false;
    visited.add(cursor);
    const unit = await db.orgUnit.findUnique({
      where: { id: cursor },
      select: { id: true, parentId: true, active: true },
    });
    if (!unit || !unit.active) return false;
    cursor = unit.parentId;
  }
  return true;
}

export async function collectSubtreeOrgUnitIds(
  db: Db,
  rootId: string,
): Promise<{ allIds: string[]; activeDescendantIds: string[] }> {
  const units = await db.orgUnit.findMany({
    select: { id: true, parentId: true, active: true },
  });
  const childrenByParent = new Map<string, { id: string; active: boolean }[]>();
  for (const unit of units) {
    if (!unit.parentId) continue;
    const list = childrenByParent.get(unit.parentId) ?? [];
    list.push({ id: unit.id, active: unit.active });
    childrenByParent.set(unit.parentId, list);
  }
  const visited = new Set<string>([rootId]);
  const allIds: string[] = [rootId];
  const activeDescendantIds: string[] = [];
  const queue = [rootId];
  while (queue.length) {
    const currentId = queue.shift()!;
    for (const child of childrenByParent.get(currentId) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      allIds.push(child.id);
      if (child.active) activeDescendantIds.push(child.id);
      queue.push(child.id);
    }
  }
  return { allIds, activeDescendantIds };
}
