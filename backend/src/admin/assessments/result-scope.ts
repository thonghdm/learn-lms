import { ForbiddenException } from '@nestjs/common';
import { Db, hasPermission, roleInclude } from '../../rbac/rbac.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';

export async function resultScope(
  db: Db,
  actorId: string,
  action: 'view' | 'update',
  module: 'quiz' | 'dashboard' = 'quiz',
) {
  const actor = await db.user.findFirst({
    where: { id: actorId, ...activeAcademicUser },
    include: roleInclude,
  });
  if (!actor)
    throw new ForbiddenException('Active academic membership required');
  if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) return {};
  if (
    !actor.canAccessConsole ||
    !actor.userRoles.some(
      ({ role }) => role.permissions?.[module]?.[action] === true,
    )
  )
    throw new ForbiddenException('Permission denied');
  const allowedOrgUnitIds = await managedOrgUnitIds(db, actorId);
  if (!allowedOrgUnitIds.length)
    throw new ForbiddenException('No managed units');
  return { allowedOrgUnitIds };
}

export async function assignmentScope(
  db: Db,
  actorId: string,
  action: 'view' | 'create' | 'delete',
) {
  const actor = await db.user.findFirst({
    where: { id: actorId, ...activeAcademicUser },
    include: roleInclude,
  });
  if (!actor)
    throw new ForbiddenException('Active academic membership required');
  if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) {
    return { isGlobal: true as const, allowedOrgUnitIds: null as string[] | null };
  }
  if (!hasPermission(actor, 'quiz_assignment', action))
    throw new ForbiddenException('Permission denied');
  const allowedOrgUnitIds = await managedOrgUnitIds(db, actorId);
  if (!allowedOrgUnitIds.length)
    throw new ForbiddenException('No managed units');
  return { isGlobal: false as const, allowedOrgUnitIds };
}

export async function resultUsers(
  db: Db,
  actorId: string,
  action: 'view' | 'update',
  module: 'quiz' | 'dashboard' = 'quiz',
) {
  const { allowedOrgUnitIds } = await resultScope(db, actorId, action, module);
  return {
    ...activeAcademicUser,
    ...(allowedOrgUnitIds ? { orgUnitId: { in: allowedOrgUnitIds } } : {}),
  };
}
