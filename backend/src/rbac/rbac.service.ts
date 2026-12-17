import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RbacAction, RbacModuleKey } from './rbac.constants';
import { ACADEMIC_ORGANIZATION_ID } from '../team-center/team-scope.service';
export type SessionActor = { id: string; sessionId: string };
export type Db = Prisma.TransactionClient;
export const roleInclude = { userRoles: { include: { role: true } } } as const;
export type Actor = Prisma.UserGetPayload<{ include: typeof roleInclude }>;
export const isAdmin = (user: Actor) =>
  user.userRoles.some((link) => link.role.isSystemAdmin);
export const highestLevel = (user: Actor) =>
  isAdmin(user)
    ? 1
    : Math.min(
        ...user.userRoles.map((link) => link.role.level),
        Number.MAX_SAFE_INTEGER,
      );
export const hasPermission = (
  user: Actor,
  module: RbacModuleKey,
  action: RbacAction,
) =>
  user.active &&
  (isAdmin(user) ||
    (user.canAccessConsole &&
      user.userRoles.some(
        ({ role }) => role.permissions?.[module]?.[action] === true,
      )));
export const eligibleAdminWhere: Prisma.UserWhereInput = {
  active: true,
  canAccessConsole: true,
  userRoles: { some: { role: { isSystemAdmin: true } } },
  memberships: {
    some: { organizationId: 'default-academic', active: true },
  },
};
export const quotaWhere: Prisma.UserWhereInput = {
  active: true,
  userRoles: { none: { role: { isSystemAdmin: true } } },
};

@Injectable()
export class RbacService {
  constructor(private readonly db: PrismaService) {}
  async user(id: string, db: Db = this.db): Promise<Actor> {
    const user = await db.user.findUnique({
      where: { id },
      include: roleInclude,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
  async isSystemAdmin(id: string) {
    return isAdmin(await this.user(id));
  }
  async hasActiveAcademicMembership(id: string) {
    return Boolean(
      await this.db.membership.findFirst({
        where: {
          userId: id,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          active: true,
        },
        select: { id: true },
      }),
    );
  }
  async getUserHighestRoleLevel(id: string) {
    return highestLevel(await this.user(id));
  }
  assertBelow(actor: Actor, level: number) {
    if (!isAdmin(actor) && highestLevel(actor) >= level)
      throw new ForbiddenException('Target must have a lower role level');
  }
  assertSystemAdmin(actor: Actor) {
    if (!isAdmin(actor)) throw new ForbiddenException('System Admin required');
  }
  private assertGrantable(actor: Actor, permissions: unknown) {
    this.assertCanGrant(
      actor,
      permissions as Record<string, Record<string, boolean>>,
    );
  }
  assertCanControl(actor: Actor, target: Actor) {
    if (isAdmin(actor)) return;
    if (isAdmin(target) || target.id === actor.id)
      throw new ForbiddenException('Cannot manage this account');
    for (const { role } of target.userRoles)
      this.assertGrantable(actor, role.permissions);
  }
  assertCanGrant(
    actor: Actor,
    next: Record<string, Record<string, boolean>> | undefined,
    current: Record<string, Record<string, boolean>> | null = null,
  ) {
    if (isAdmin(actor) || !next) return;
    for (const [module, actions] of Object.entries(next))
      for (const [action, value] of Object.entries(actions))
        if (
          value === true &&
          current?.[module]?.[action] !== true &&
          !hasPermission(actor, module as RbacModuleKey, action as RbacAction)
        )
          throw new ForbiddenException(
            'Cannot grant a permission you do not hold',
          );
  }
  async checkQuota(db: Db) {
    const config = await db.tenantConfig.findUniqueOrThrow({
      where: { id: 'default' },
    });
    if ((await db.user.count({ where: quotaWhere })) >= config.maxActiveUsers)
      throw new ConflictException('Active user quota reached');
  }
  async requireAcademicMembership(userId: string) {
    const membership = await this.db.membership.findFirst({
      where: { userId, organizationId: 'default-academic', active: true },
      select: { id: true },
    });
    if (!membership)
      throw new ForbiddenException('Active academic membership required');
  }

  // Serialize quota, hierarchy, tree and default-role changes using the tenant row.
  mutateAcademic<T>(
    actor: SessionActor,
    module: RbacModuleKey,
    action: RbacAction,
    work: (db: Db, current: Actor) => Promise<T>,
    timeout?: number,
  ) {
    return this.mutateAcademicAny(actor, [{ module, action }], work, timeout);
  }

  mutateAcademicAny<T>(
    actor: SessionActor,
    requirements: Array<{ module: RbacModuleKey; action: RbacAction }>,
    work: (db: Db, current: Actor) => Promise<T>,
    timeout?: number,
  ) {
    return this.mutate(async (db) => {
      const current = await this.sessionActor(db, actor);
      if (!requirements.some((r) => hasPermission(current, r.module, r.action)))
        throw new ForbiddenException('Permission denied');
      return work(db, current);
    }, timeout);
  }

  async sessionActor(db: Db, actor: SessionActor) {
    const current = await db.user.findFirst({
      where: {
        id: actor.id,
        memberships: {
          some: { organizationId: 'default-academic', active: true },
        },
        authSessions: {
          some: {
            id: actor.sessionId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
        },
      },
      include: roleInclude,
    });
    if (!current?.active) throw new ForbiddenException('Permission denied');
    return current;
  }

  async mutate<T>(work: (db: Db) => Promise<T>, timeout = 20000): Promise<T> {
    try {
      return await this.db.$transaction(
        async (db) => {
          await db.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
          return work(db);
        },
        { timeout },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002')
          throw new ConflictException('Unique value already in use');
        if (error.code === 'P2003')
          throw new ConflictException(
            'Record is referenced or relation does not exist',
          );
        if (error.code === 'P2025')
          throw new NotFoundException('Record not found');
      }
      throw error;
    }
  }
  async assignableRoles(
    db: Db,
    actor: Actor,
    ids?: string[],
    legacyRole?: string,
    heldRoleIds: string[] = [],
  ) {
    const roles =
      ids === undefined
        ? await db.role.findMany({
            where:
              legacyRole === 'admin'
                ? { isSystemAdmin: true }
                : { isDefault: true, isSystemAdmin: false },
          })
        : await db.role.findMany({ where: { id: { in: ids } } });
    if (!roles.length || (ids && roles.length !== new Set(ids).size))
      throw new BadRequestException('Valid roleIds are required');
    for (const role of roles) this.assertBelow(actor, role.level);
    for (const role of roles)
      if (!heldRoleIds.includes(role.id))
        this.assertGrantable(actor, role.permissions);
    if (
      (legacyRole === 'admin' || roles.some((role) => role.isSystemAdmin)) &&
      !isAdmin(actor)
    )
      throw new ForbiddenException('System Admin required');
    return roles;
  }
}
