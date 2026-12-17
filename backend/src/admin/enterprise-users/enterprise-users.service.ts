import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { NotificationRealtimeService } from '../../learner/notification-realtime.service';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { parseBusinessEffectiveDate } from '../../common/business-timezone';
import { offboardUserInTx } from './offboarding';
import { assertPasswordByteLimit } from '../../auth/auth.service';
import { erasePersonalityAccount } from '../../personality/personality-erasure';
import {
  Actor,
  Db,
  highestLevel,
  eligibleAdminWhere,
  isAdmin,
  quotaWhere,
  RbacService,
} from '../../rbac/rbac.service';
import { CreateUserDto } from '../../users/dto/create-user.dto';
import { UpdateUserDto } from '../../users/dto/update-user.dto';
import {
  csvCell,
  ImportDto,
  importRows,
  typedImportRow,
  validatedRow,
} from '../import.dto';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssignmentOperationsService } from '../assignments/assignment-operations.service';
import { UsersQueryDto } from './user.dto';

const profileInclude = {
  orgUnit: true,
  userRoles: { include: { role: true } },
} as const;
const safeProfile = <
  T extends { password: string; userRoles: { role: unknown }[] },
>(
  user: T,
) => {
  const { password: _, userRoles, ...profile } = user;
  return { ...profile, roles: userRoles.map((link) => link.role) };
};

@Injectable()
export class EnterpriseUsersService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    @Optional() private readonly realtime?: NotificationRealtimeService,
    @Optional() private readonly targets?: EnrollmentTargetsService,
    @Optional() private readonly operations?: AssignmentOperationsService,
  ) {}

  async list(query: UsersQueryDto = {}) {
    const where: Prisma.UserWhereInput = {};
    if (query.search)
      where.OR = [
        'username',
        'email',
        'firstName',
        'lastName',
        'employeeCode',
      ].map((key) => ({
        [key]: { contains: query.search, mode: 'insensitive' },
      }));
    if (query.orgUnitId) where.orgUnitId = query.orgUnitId;
    if (query.status && query.status !== 'ALL')
      where.active = query.status === 'ACTIVE';
    if (query.contentLanguage) where.contentLanguage = query.contentLanguage;
    const paginated =
      query.paginated === 'true' ||
      query.page !== undefined ||
      query.pageSize !== undefined;
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 10;
    const items = await this.db.user.findMany({
      where,
      include: profileInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...(paginated ? { skip: (page - 1) * pageSize, take: pageSize } : {}),
    });
    if (!paginated) return items.map(safeProfile);
    const [
      total,
      used,
      activeCount,
      totalCount,
      tested,
      extrovertCount,
      introvertCount,
      config,
    ] = await Promise.all([
      this.db.user.count({ where }),
      this.db.user.count({ where: quotaWhere }),
      this.db.user.count({ where: { active: true } }),
      this.db.user.count(),
      this.db.user.count({ where: { mbtiType: { not: null } } }),
      this.db.user.count({ where: { mbtiType: { startsWith: 'E' } } }),
      this.db.user.count({ where: { mbtiType: { startsWith: 'I' } } }),
      this.db.tenantConfig.findUniqueOrThrow({ where: { id: 'default' } }),
    ]);
    return {
      items: items.map(safeProfile),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      quota: {
        used,
        limit: config.maxActiveUsers,
        activeCount,
        suspendedCount: totalCount - activeCount,
        totalCount,
      },
      mbti: {
        tested,
        untested: totalCount - tested,
        extrovertCount,
        introvertCount,
      },
    };
  }

  async profile(id: string) {
    const user = await this.db.user.findUnique({
      where: { id },
      include: profileInclude,
    });
    if (!user) throw new NotFoundException('User not found');
    return safeProfile(user);
  }

  async createInTransaction(db: Db, actor: Actor, dto: CreateUserDto) {
    if (!dto.username || !dto.password)
      throw new BadRequestException('Username and password required');
    assertPasswordByteLimit(dto.password);
    const roles = await this.rbac.assignableRoles(
      db,
      actor,
      dto.roleIds,
      dto.role,
    );
    const admin = roles.some((role) => role.isSystemAdmin);
    const active = dto.active ?? true;
    if (active && !admin) await this.rbac.checkQuota(db);
    const {
      roleIds: _,
      password,
      orgUnitId,
      hireDate,
      birthDate,
      leaveDate,
      ...fields
    } = dto;
    const hq =
      orgUnitId === undefined
        ? await db.orgUnit.findUnique({ where: { code: 'HQ' } })
        : null;
    if (orgUnitId) {
      const unit = await db.orgUnit.findUnique({ where: { id: orgUnitId } });
      if (!unit) throw new NotFoundException('Organization unit not found');
      if (!unit.active)
        throw new BadRequestException('Organization unit must be active');
    }
    const user = await db.user.create({
      data: {
        ...fields,
        email: dto.email ?? `${randomUUID()}@accounts.invalid`,
        password: await bcrypt.hash(password, 10),
        role: admin
          ? 'admin'
          : dto.role === 'instructor'
            ? 'instructor'
            : 'student',
        canAccessConsole: admin || (dto.canAccessConsole ?? false),
        active,
        orgUnitId: orgUnitId ?? hq?.id,
        hireDate: hireDate ? new Date(hireDate) : undefined,
        birthDate: birthDate ? new Date(birthDate) : undefined,
        leaveDate: leaveDate
          ? parseBusinessEffectiveDate(leaveDate, 'leaveDate')
          : undefined,
        userRoles: { create: roles.map((role) => ({ roleId: role.id })) },
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: admin
              ? 'admin'
              : dto.role === 'instructor'
                ? 'instructor'
                : 'learner',
          },
        },
      },
      include: profileInclude,
    });
    return safeProfile(user);
  }

  create(actorId: string, dto: CreateUserDto) {
    return this.rbac
      .mutate(async (db) => {
        const profile = await this.createInTransaction(
          db,
          await this.rbac.user(actorId, db),
          dto,
        );
        if (profile.active) {
          await this.operations?.enqueueReconciliation(db, {
            userId: profile.id,
            triggerType: 'USER_CREATE',
            triggerSource: 'HR_MUTATION',
            triggerRefId: actorId,
          });
        }
        return profile;
      })
      .then(async (profile) => {
        if (profile.active) {
          if (this.operations) {
            await this.operations.flushPendingReconciliationsForUsers([
              profile.id,
            ]);
          } else {
            await this.targets?.reconcileAutoEnrollForUsers([profile.id]);
          }
        }
        return profile;
      });
  }

  private async protectLastAdmin(db: Db, target: Actor) {
    if (!isAdmin(target) || !target.active) return;
    const others = await db.user.count({
      where: { AND: [eligibleAdminWhere, { id: { not: target.id } }] },
    });
    if (others < 1)
      throw new ConflictException('Cannot remove the sole System Admin');
  }

  update(actorId: string, id: string, dto: UpdateUserDto) {
    return this.rbac
      .mutate(async (db) => {
        const actor = await this.rbac.user(actorId, db),
          target = await this.rbac.user(id, db);
        this.rbac.assertBelow(actor, highestLevel(target));
        const changeRoles = dto.roleIds !== undefined || dto.role !== undefined;
        const sensitive =
          changeRoles ||
          dto.password !== undefined ||
          dto.email !== undefined ||
          dto.username !== undefined ||
          dto.active !== undefined ||
          dto.canAccessConsole !== undefined ||
          dto.leaveDate !== undefined;
        if (sensitive) this.rbac.assertCanControl(actor, target);
        const roles = changeRoles
          ? await this.rbac.assignableRoles(
              db,
              actor,
              dto.roleIds,
              dto.role,
              target.userRoles.map((link) => link.roleId),
            )
          : target.userRoles.map((link) => link.role);
        const admin = changeRoles
          ? roles.some((role) => role.isSystemAdmin)
          : isAdmin(target);
        if ((dto.active === false || !admin) && isAdmin(target))
          await this.protectLastAdmin(db, target);
        if (
          (dto.active ?? target.active) &&
          !admin &&
          (!target.active || isAdmin(target))
        )
          await this.rbac.checkQuota(db);
        const {
          roleIds: _,
          password,
          hireDate,
          birthDate,
          leaveDate,
          ...fields
        } = dto;
        if (password !== undefined) {
          assertPasswordByteLimit(password);
        }
        if (
          dto.orgUnitId !== undefined &&
          dto.orgUnitId !== null &&
          dto.orgUnitId !== target.orgUnitId
        ) {
          const unit = await db.orgUnit.findUnique({
            where: { id: dto.orgUnitId },
          });
          if (!unit) throw new NotFoundException('Organization unit not found');
          if (!unit.active)
            throw new BadRequestException('Organization unit must be active');
        }
        if (
          dto.orgUnitId !== undefined &&
          dto.orgUnitId !== target.orgUnitId &&
          target.orgUnitId
        ) {
          await db.orgUnit.updateMany({
            where: { id: target.orgUnitId, managerUserId: id },
            data: { managerUserId: null },
          });
        }
        if (changeRoles) {
          await db.userRole.deleteMany({ where: { userId: id } });
          await db.userRole.createMany({
            data: roles.map((role) => ({ userId: id, roleId: role.id })),
          });
        }
        const result = await db.user.update({
          where: { id },
          data: {
            ...fields,
            role: changeRoles
              ? admin
                ? 'admin'
                : dto.role === 'instructor'
                  ? 'instructor'
                  : 'student'
              : target.role,
            canAccessConsole:
              admin || (dto.canAccessConsole ?? target.canAccessConsole),
            password: password ? await bcrypt.hash(password, 10) : undefined,
            hireDate:
              hireDate === undefined
                ? undefined
                : hireDate === null
                  ? null
                  : new Date(hireDate),
            birthDate:
              birthDate === undefined
                ? undefined
                : birthDate === null
                  ? null
                  : new Date(birthDate),
            leaveDate:
              leaveDate === undefined
                ? !target.active &&
                  dto.active === true &&
                  target.leaveDate &&
                  target.leaveDate <= new Date()
                  ? null
                  : undefined
                : leaveDate === null
                  ? null
                  : parseBusinessEffectiveDate(leaveDate, 'leaveDate'),
          },
          include: profileInclude,
        });
        if (password !== undefined || dto.active === false) {
          await db.authSession.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        if (dto.orgUnitId !== undefined && dto.orgUnitId !== target.orgUnitId) {
          await db.auditLog.create({
            data: {
              actorId,
              action: 'USER_ORG_UNIT_CHANGE',
              resourceType: 'User',
              resourceId: id,
              source: 'HTTP',
              auditScope: 'ACADEMIC',
              organizationId: 'default-academic',
              metadataJson: {
                fromOrgUnitId: target.orgUnitId,
                toOrgUnitId: dto.orgUnitId,
              },
            },
          });
        }
        const deactivated = target.active && !result.active;
        if (deactivated) {
          await offboardUserInTx(db, id, new Date(), actorId);
        }
        const shouldReconcile =
          deactivated ||
          (result.active &&
            (changeRoles ||
              !target.active ||
              (dto.orgUnitId !== undefined &&
                dto.orgUnitId !== target.orgUnitId)));
        if (shouldReconcile) {
          const triggerType = deactivated
            ? 'USER_DEACTIVATE'
            : !target.active
              ? 'USER_REACTIVATE'
              : changeRoles
                ? 'ROLE_CHANGE'
                : 'ORG_UNIT_TRANSFER';
          await this.operations?.enqueueReconciliation(db, {
            userId: id,
            triggerType,
            triggerSource: 'HR_MUTATION',
            triggerRefId: actorId,
          });
        }
        return {
          profile: safeProfile(result),
          reconcile: shouldReconcile,
        };
      })
      .then(async ({ profile, reconcile }) => {
        if (dto.password !== undefined || dto.active === false) {
          this.realtime?.invalidateUser(id);
        }
        if (reconcile) {
          if (this.operations) {
            await this.operations.flushPendingReconciliationsForUsers([id]);
          } else {
            await this.targets?.reconcileAutoEnrollForUsers([id]);
          }
        }
        return profile;
      });
  }

  remove(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const actor = await this.rbac.user(actorId, db),
        target = await this.rbac.user(id, db);
      this.rbac.assertBelow(actor, highestLevel(target));
      this.rbac.assertCanControl(actor, target);
      await this.protectLastAdmin(db, target);
      await erasePersonalityAccount(db, id);
      await db.user.delete({ where: { id } });
    });
  }

  transferAdmin(actorId: string, targetId: string) {
    const revoked = [actorId, targetId];
    return this.rbac
      .mutate(async (db) => {
        const actor = await this.rbac.user(actorId, db);
        if (!isAdmin(actor) || !actor.active)
          throw new ForbiddenException('System Admin required');
        if (actorId === targetId)
          throw new BadRequestException('Choose another active user');
        const target = await this.rbac.user(targetId, db);
        if (!target.active)
          throw new BadRequestException('Choose another active user');
        const memberships = await db.membership.findMany({
          where: {
            organizationId: 'default-academic',
            userId: { in: revoked },
            active: true,
          },
        });
        if (memberships.length !== 2)
          throw new BadRequestException(
            'Source and target need an active academic membership',
          );
        const admin = await db.role.findFirstOrThrow({
          where: { isSystemAdmin: true, level: 1 },
        });
        await db.userRole.deleteMany({
          where: { userId: actorId, role: { isSystemAdmin: true } },
        });
        await db.userRole.upsert({
          where: { userId_roleId: { userId: targetId, roleId: admin.id } },
          create: { userId: targetId, roleId: admin.id },
          update: {},
        });
        const remaining = await db.userRole.count({
          where: { userId: actorId },
        });
        if (!remaining) {
          const fallback = await db.role.findFirst({
            where: { isDefault: true, isSystemAdmin: false },
          });
          if (!fallback)
            throw new ConflictException('A non-admin default role is required');
          await db.userRole.create({
            data: { userId: actorId, roleId: fallback.id },
          });
        }
        await db.user.update({
          where: { id: actorId },
          data: {
            role: actor.role === 'admin' ? 'student' : actor.role,
            canAccessConsole: remaining ? actor.canAccessConsole : false,
          },
        });
        await db.user.update({
          where: { id: targetId },
          data: { role: 'admin', canAccessConsole: true },
        });
        await db.membership.updateMany({
          where: {
            organizationId: 'default-academic',
            userId: actorId,
            role: 'admin',
          },
          data: { role: 'learner' },
        });
        await db.membership.update({
          where: {
            organizationId_userId: {
              organizationId: 'default-academic',
              userId: targetId,
            },
          },
          data: { role: 'admin' },
        });
        const config = await db.tenantConfig.findUniqueOrThrow({
          where: { id: 'default' },
        });
        if (
          (await db.user.count({ where: quotaWhere })) > config.maxActiveUsers
        )
          throw new ConflictException('Active user quota reached');
        if ((await db.user.count({ where: eligibleAdminWhere })) < 1)
          throw new ConflictException('A System Admin must remain eligible');
        await db.authSession.updateMany({
          where: { userId: { in: revoked }, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await db.auditLog.create({
          data: {
            actorId,
            action: 'ADMIN_TRANSFER',
            resourceType: 'User',
            resourceId: targetId,
            auditScope: 'ACADEMIC',
            organizationId: 'default-academic',
            metadataJson: { sourceUserId: actorId, targetUserId: targetId },
          },
        });
        for (const userId of revoked) {
          await this.operations?.enqueueReconciliation(db, {
            userId,
            triggerType: 'ADMIN_TRANSFER',
            triggerSource: 'HR_MUTATION',
            triggerRefId: actorId,
          });
        }
        return { transferred: true, userId: targetId, reauthRequired: true };
      })
      .then(async (result) => {
        for (const userId of revoked) this.realtime?.invalidateUser(userId);
        if (this.operations) {
          await this.operations.flushPendingReconciliationsForUsers(revoked);
        } else {
          await this.targets?.reconcileAutoEnrollForUsers(revoked);
        }
        return result;
      });
  }

  async export(query: UsersQueryDto) {
    const result = await this.list({
      ...query,
      page: undefined,
      pageSize: undefined,
      paginated: 'false',
    });
    const users = Array.isArray(result) ? result : result.items;
    const keys = [
      'id',
      'username',
      'email',
      'firstName',
      'lastName',
      'employeeCode',
      'jobTitle',
      'phone',
      'orgUnitId',
      'contentLanguage',
      'mbtiType',
      'active',
    ];
    return (
      '\uFEFF' +
      [
        keys.join(','),
        ...users.map((user) => keys.map((key) => csvCell(user[key])).join(',')),
      ].join('\r\n')
    );
  }

  async import(actorId: string, input: ImportDto) {
    const results: {
      row: number;
      success: boolean;
      id?: string;
      error?: string;
    }[] = [];
    for (const [index, row] of importRows(input).entries()) {
      try {
        const dto = await validatedRow(
          CreateUserDto,
          typedImportRow(row, ['active', 'canAccessConsole'], [], ['roleIds']),
        );
        const user = await this.create(actorId, dto);
        results.push({ row: index + 1, success: true, id: user.id });
      } catch (error) {
        results.push({ row: index + 1, success: false, error: error.message });
      }
    }
    return {
      results,
      created: results.filter((row) => row.success).length,
      failed: results.filter((row) => !row.success).length,
    };
  }
}
