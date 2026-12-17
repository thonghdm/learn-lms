import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import {
  Actor,
  Db,
  hasPermission,
  highestLevel,
  isAdmin,
  RbacService,
} from '../../rbac/rbac.service';
import {
  activeAcademicMembership,
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { AssignmentOperationsService } from '../assignments/assignment-operations.service';
import { EnterpriseUsersService } from '../enterprise-users/enterprise-users.service';
import { UsersQueryDto } from '../enterprise-users/user.dto';
import {
  ImportDto,
  importRows,
  typedImportRow,
  validatedRow,
} from '../import.dto';
import { validateName } from '../roles/roles.service';
import { CreateOrgUnitDto, UpdateOrgUnitDto } from './dto/org-unit.dto';
import { collectSubtreeOrgUnitIds } from './org-unit-movement.helper';
import {
  OrgUnitTransferService,
  transferToday,
} from './org-unit-transfer.service';

const MAX_SUBTREE_RECONCILE_USERS = 100;

@Injectable()
export class OrgUnitsService {
  private readonly logger = new Logger(OrgUnitsService.name);

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly users: EnterpriseUsersService,
    private readonly transfers: OrgUnitTransferService,
    @Optional() private readonly targets?: EnrollmentTargetsService,
    @Optional() private readonly operations?: AssignmentOperationsService,
  ) {}
  async list(query: UsersQueryDto) {
    await this.transfers.sync();
    const units = await this.db.orgUnit.findMany({
      include: {
        manager: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            jobTitle: true,
          },
        },
        _count: {
          select: {
            users: {
              where: { memberships: { some: activeAcademicMembership } },
            },
          },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
    });
    const all = units.map(({ _count, ...unit }) => ({
      ...unit,
      memberCount: _count.users,
    }));
    const matched = all.filter(
      (unit) =>
        !query.search ||
        `${unit.code} ${Object.values(unit.nameI18n).join(' ')}`
          .toLowerCase()
          .includes(query.search.toLowerCase()),
    );
    const byId = new Map(all.map((unit) => [unit.id, unit]));
    // Keep ancestors of matches so filtered trees retain their structure.
    const visible = new Set(matched.map((unit) => unit.id));
    for (const unit of matched) {
      const visited = new Set<string>([unit.id]);
      let parentId = unit.parentId;
      while (parentId && !visited.has(parentId)) {
        visited.add(parentId);
        visible.add(parentId);
        parentId = byId.get(parentId)?.parentId ?? null;
      }
    }
    const tree = (
      parentId: string | null,
      path = new Set<string>(),
    ): unknown[] =>
      all
        .filter(
          (unit) =>
            unit.parentId === parentId &&
            visible.has(unit.id) &&
            !path.has(unit.id),
        )
        .map((unit) => {
          const nextPath = new Set(path);
          nextPath.add(unit.id);
          return { ...unit, children: tree(unit.id, nextPath) };
        });
    const page = query.page ?? 1,
      pageSize = query.pageSize ?? 20;
    return {
      tree: tree(null),
      items: matched.slice((page - 1) * pageSize, page * pageSize),
      pagination: {
        page,
        pageSize,
        total: matched.length,
        totalPages: Math.max(1, Math.ceil(matched.length / pageSize)),
      },
    };
  }
  async members(id: string) {
    const { result, movedUserIds } = await this.rbac.mutate(async (db) => {
      const movedUserIds = await this.transfers.syncInTransaction(
        db,
        transferToday(),
      );
      await db.orgUnit.findUniqueOrThrow({
        where: { id },
        select: { id: true },
      });
      const [settings, users] = await Promise.all([
        db.siteSettings.findUnique({
          where: { id: 'default' },
          select: { mbtiEnabled: true },
        }),
        db.user.findMany({
          where: {
            orgUnitId: id,
            memberships: { some: activeAcademicMembership },
          },
          orderBy: [
            { firstName: 'asc' },
            { lastName: 'asc' },
            { username: 'asc' },
          ],
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            jobTitle: true,
            mbtiType: true,
            active: true,
            orgUnitTransfers: {
              where: { status: { in: ['ACTIVE', 'SCHEDULED'] } },
              orderBy: { startDate: 'asc' },
              select: {
                id: true,
                fromOrgUnitId: true,
                toOrgUnitId: true,
                startDate: true,
                endDate: true,
                status: true,
                note: true,
                fromOrgUnit: {
                  select: {
                    id: true,
                    code: true,
                    nameI18n: true,
                    active: true,
                  },
                },
                toOrgUnit: {
                  select: {
                    id: true,
                    code: true,
                    nameI18n: true,
                    active: true,
                  },
                },
              },
            },
          },
        }),
      ]);
      const mbtiSummary = { introvert: 0, extrovert: 0, unassessed: 0 };
      const members = users.map(({ orgUnitTransfers, ...user }) => {
        const prefix = user.mbtiType?.trim().charAt(0).toUpperCase();
        if (prefix === 'I') mbtiSummary.introvert++;
        else if (prefix === 'E') mbtiSummary.extrovert++;
        else mbtiSummary.unassessed++;
        const activeTransfer =
          orgUnitTransfers.find((tr) => tr.status === 'ACTIVE') ?? null;
        const scheduledTransfers = orgUnitTransfers.filter(
          (tr) => tr.status === 'SCHEDULED',
        );
        const scheduledTransfer = scheduledTransfers[0] ?? null;
        return {
          ...user,
          activeTransfer,
          scheduledTransfer,
          scheduledTransfers,
        };
      });
      return {
        result: {
          orgUnitId: id,
          mbtiEnabled: settings?.mbtiEnabled ?? true,
          mbtiSummary,
          members,
        },
        movedUserIds,
      };
    });
    await this.transfers.reconcileMovedUsers(movedUserIds);
    return result;
  }
  private async requireActor(
    db: Db,
    actorId: string,
    action: 'create' | 'update' | 'delete',
  ): Promise<Actor> {
    const actor = await this.rbac.user(actorId, db);
    if (!actor.active || !hasPermission(actor, 'org_unit', action))
      throw new ForbiddenException('Permission denied');
    const membership = await db.membership.findFirst({
      where: { userId: actorId, ...activeAcademicMembership },
      select: { id: true },
    });
    if (!membership)
      throw new ForbiddenException('Active academic membership required');
    return actor;
  }

  private async validateManagerAssignment(
    db: Db,
    actor: Actor,
    managerUserId: string | null | undefined,
    targetUnitId: string | undefined,
    targetParentId: string | null | undefined,
    existingManagerUserId: string | null = null,
  ) {
    if (!isAdmin(actor)) {
      if (managerUserId === actor.id)
        throw new ForbiddenException('Cannot assign yourself as unit manager');
      if (!hasPermission(actor, 'employee', 'update'))
        throw new ForbiddenException('Employee update permission required');
      const managed = await managedOrgUnitIds(db, actor.id);
      const inScope = targetUnitId
        ? managed.includes(targetUnitId)
        : Boolean(targetParentId && managed.includes(targetParentId));
      if (!inScope)
        throw new ForbiddenException('Unit is outside your managed scope');
      if (existingManagerUserId) {
        const existingManager = await this.rbac.user(existingManagerUserId, db);
        this.rbac.assertBelow(actor, highestLevel(existingManager));
        this.rbac.assertCanControl(actor, existingManager);
      }
    }
    if (!managerUserId) return;
    const manager = await this.rbac.user(managerUserId, db);
    const membership = await db.membership.findFirst({
      where: { userId: managerUserId, ...activeAcademicMembership },
      select: { id: true },
    });
    if (!manager.active || !membership)
      throw new BadRequestException('Manager must be an active academic user');
    if (!isAdmin(actor)) {
      this.rbac.assertBelow(actor, highestLevel(manager));
      this.rbac.assertCanControl(actor, manager);
    }
  }

  private async checkParent(
    db: Db,
    id: string | undefined,
    parentId: string | null | undefined,
    unitActive = true,
  ) {
    const visited = new Set<string>();
    let cursor = parentId;
    while (cursor) {
      if (cursor === id || visited.has(cursor))
        throw new BadRequestException('Circular org-unit ancestry');
      visited.add(cursor);
      const parent = await db.orgUnit.findUnique({ where: { id: cursor } });
      if (!parent) throw new BadRequestException('Parent unit not found');
      if (unitActive && !parent.active)
        throw new BadRequestException('Parent unit must be active');
      cursor = parent.parentId;
    }
  }

  private async createInTransaction(
    db: Db,
    actor: Actor,
    dto: CreateOrgUnitDto,
  ) {
    if (!dto.code?.trim()) throw new BadRequestException('Code required');
    if (!dto.nameI18n)
      throw new BadRequestException('nameI18n requires at least one language');
    const nameI18n = validateName(dto.nameI18n);
    const nextActive = dto.active ?? true;
    if (!nextActive && !isAdmin(actor))
      throw new ForbiddenException(
        'System Admin required to create an archived org unit',
      );
    await this.checkParent(db, undefined, dto.parentId, nextActive);
    const { managerAccount, ...data } = dto;
    if (managerAccount && dto.managerUserId)
      throw new BadRequestException('Choose managerAccount or managerUserId');
    if (managerAccount) {
      if (!hasPermission(actor, 'employee', 'create'))
        throw new ForbiddenException(
          'Creating a manager account requires employee create permission',
        );
      if (!isAdmin(actor)) {
        const managed = await managedOrgUnitIds(db, actor.id);
        if (!dto.parentId || !managed.includes(dto.parentId))
          throw new ForbiddenException('Unit is outside your managed scope');
      }
    }
    if (dto.managerUserId)
      await this.validateManagerAssignment(
        db,
        actor,
        dto.managerUserId,
        undefined,
        dto.parentId,
      );
    const unit = await db.orgUnit.create({
      data: { ...data, code: data.code!.trim(), nameI18n },
    });
    const finalUnit = managerAccount
      ? await (async () => {
          const names = managerAccount.fullName.trim().split(/\s+/);
          const manager = await this.users.createInTransaction(db, actor, {
            username: managerAccount.username,
            email: managerAccount.email,
            password: managerAccount.password,
            jobTitle: managerAccount.jobTitle,
            firstName: names.shift(),
            lastName: names.join(' ') || undefined,
            orgUnitId: unit.id,
            canAccessConsole: false,
          });
          return db.orgUnit.update({
            where: { id: unit.id },
            data: { managerUserId: manager.id },
          });
        })()
      : unit;
    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'ORG_UNIT_CREATE',
        resourceType: 'OrgUnit',
        resourceId: finalUnit.id,
        source: 'HTTP',
        auditScope: 'ACADEMIC',
        organizationId: 'default-academic',
        metadataJson: {
          code: finalUnit.code,
          parentId: finalUnit.parentId,
          managerUserId: finalUnit.managerUserId,
          active: finalUnit.active,
        },
      },
    });
    return finalUnit;
  }

  create(actorId: string, dto: CreateOrgUnitDto) {
    if (!dto.code?.trim()) throw new BadRequestException('Code required');
    if (!dto.nameI18n)
      throw new BadRequestException('nameI18n requires at least one language');
    validateName(dto.nameI18n);
    return this.rbac
      .mutate(async (db) => {
        const actor = await this.requireActor(db, actorId, 'create');
        const unit = await this.createInTransaction(db, actor, dto);
        if (dto.managerAccount && unit.managerUserId) {
          await this.operations?.enqueueReconciliation(db, {
            userId: unit.managerUserId,
            triggerType: 'ORG_UNIT_MANAGER',
            triggerSource: 'HR_MUTATION',
            triggerRefId: actorId,
          });
        }
        return unit;
      })
      .then(async (unit) => {
        if (dto.managerAccount && unit.managerUserId) {
          if (this.operations) {
            await this.operations.flushPendingReconciliationsForUsers([
              unit.managerUserId,
            ]);
          } else {
            await this.targets?.reconcileAutoEnrollForUsers([
              unit.managerUserId,
            ]);
          }
        }
        return unit;
      });
  }

  private async enqueueSubtreeReconciliationInTx(db: Db, rootId: string) {
    if (!this.targets && !this.operations) return [];
    const { allIds } = await collectSubtreeOrgUnitIds(db, rootId);
    const users = await db.user.findMany({
      where: { orgUnitId: { in: allIds }, ...activeAcademicUser },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: MAX_SUBTREE_RECONCILE_USERS + 1,
    });
    if (users.length > MAX_SUBTREE_RECONCILE_USERS) {
      this.logger.warn(
        `Subtree move for org unit ${rootId} exceeded ${MAX_SUBTREE_RECONCILE_USERS} active academic users; reconciling first ${MAX_SUBTREE_RECONCILE_USERS} users`,
      );
    }
    const userIds = users
      .slice(0, MAX_SUBTREE_RECONCILE_USERS)
      .map((u) => u.id);
    if (this.operations) {
      for (const userId of userIds) {
        await this.operations.enqueueReconciliation(db, {
          userId,
          triggerType: 'ORG_UNIT_SUBTREE_MOVE',
          triggerSource: 'HR_MUTATION',
          triggerRefId: rootId,
        });
      }
    }
    return userIds;
  }

  private async flushMovedSubtree(userIds: string[]) {
    if (userIds.length === 0) return;
    if (this.operations) {
      await this.operations.flushPendingReconciliationsForUsers(userIds);
      return;
    }
    await this.targets?.reconcileAutoEnrollForUsers(userIds);
  }

  private async updateInTransaction(
    db: Db,
    actor: Actor,
    id: string,
    dto: UpdateOrgUnitDto,
  ) {
    const existing = await db.orgUnit.findUniqueOrThrow({ where: { id } });
    const data: UpdateOrgUnitDto = { ...dto };
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (!trimmed) throw new BadRequestException('Code required');
      data.code = trimmed;
    }
    if (dto.nameI18n !== undefined) data.nameI18n = validateName(dto.nameI18n);
    const parentChanged =
      dto.parentId !== undefined && dto.parentId !== existing.parentId;
    const activeChanged =
      dto.active !== undefined && dto.active !== existing.active;
    if (parentChanged && !isAdmin(actor))
      throw new ForbiddenException(
        'System Admin required to change org unit parent',
      );
    if (activeChanged && !isAdmin(actor))
      throw new ForbiddenException(
        'System Admin required to archive or reactivate an org unit',
      );
    const nextParentId =
      dto.parentId !== undefined ? dto.parentId : existing.parentId;
    const nextActive = dto.active ?? existing.active;
    if (dto.parentId !== undefined || (dto.active === true && !existing.active))
      await this.checkParent(db, id, nextParentId, nextActive);
    if (existing.active && dto.active === false) {
      const { allIds, activeDescendantIds } = await collectSubtreeOrgUnitIds(
        db,
        id,
      );
      const [activeEmployees, scheduledTransfers, activeTempTransfers] =
        await Promise.all([
          db.user.count({
            where: { orgUnitId: { in: allIds }, ...activeAcademicUser },
          }),
          db.orgUnitTransfer.count({
            where: {
              status: 'SCHEDULED',
              OR: [
                { fromOrgUnitId: { in: allIds } },
                { toOrgUnitId: { in: allIds } },
              ],
            },
          }),
          db.orgUnitTransfer.count({
            where: {
              status: 'ACTIVE',
              endDate: { not: null },
              OR: [
                { fromOrgUnitId: { in: allIds } },
                { toOrgUnitId: { in: allIds } },
              ],
            },
          }),
        ]);
      const reasons: string[] = [];
      if (activeDescendantIds.length > 0) reasons.push('ACTIVE_DESCENDANTS');
      if (activeEmployees > 0) reasons.push('ACTIVE_EMPLOYEES');
      if (scheduledTransfers > 0) reasons.push('SCHEDULED_TRANSFERS');
      if (activeTempTransfers > 0) reasons.push('ACTIVE_TEMPORARY_TRANSFERS');
      if (reasons.length > 0)
        throw new ConflictException({
          code: 'ORG_UNIT_ARCHIVE_BLOCKED',
          message:
            'Cannot archive org unit with active descendants, active employees, or pending transfers',
          reasons,
        });
    }
    const managerChanged =
      dto.managerUserId !== undefined &&
      dto.managerUserId !== existing.managerUserId;
    if (managerChanged)
      await this.validateManagerAssignment(
        db,
        actor,
        dto.managerUserId,
        id,
        existing.parentId,
        existing.managerUserId,
      );
    if (!existing.active && dto.active === true) {
      const effectiveManagerId =
        dto.managerUserId !== undefined
          ? dto.managerUserId
          : existing.managerUserId;
      if (effectiveManagerId && !managerChanged) {
        const manager = await db.user.findUnique({
          where: { id: effectiveManagerId },
          select: {
            id: true,
            active: true,
            memberships: {
              where: activeAcademicMembership,
              select: { id: true },
            },
          },
        });
        if (!manager || !manager.active || !manager.memberships.length)
          throw new BadRequestException({
            code: 'ORG_UNIT_INVALID_MANAGER',
            message:
              'Retained manager is no longer an active academic user; clear or replace managerUserId before reactivating.',
          });
      }
    }
    const updated = await db.orgUnit.update({ where: { id }, data });
    await db.auditLog.create({
      data: {
        actorId: actor.id,
        action: 'ORG_UNIT_UPDATE',
        resourceType: 'OrgUnit',
        resourceId: id,
        source: 'HTTP',
        auditScope: 'ACADEMIC',
        organizationId: 'default-academic',
        metadataJson: {
          before: {
            code: existing.code,
            parentId: existing.parentId,
            managerUserId: existing.managerUserId,
            active: existing.active,
          },
          after: {
            code: updated.code,
            parentId: updated.parentId,
            managerUserId: updated.managerUserId,
            active: updated.active,
          },
        },
      },
    });
    const reconcileUserIds =
      parentChanged && updated.active
        ? await this.enqueueSubtreeReconciliationInTx(db, updated.id)
        : [];
    return { updated, parentChanged, reconcileUserIds };
  }

  async update(actorId: string, id: string, dto: UpdateOrgUnitDto) {
    if (dto.nameI18n !== undefined) validateName(dto.nameI18n);
    const { updated, reconcileUserIds } = await this.rbac.mutate(async (db) => {
      const actor = await this.requireActor(db, actorId, 'update');
      return this.updateInTransaction(db, actor, id, dto);
    });
    if (reconcileUserIds.length > 0) {
      await this.flushMovedSubtree(reconcileUserIds);
    }
    return updated;
  }

  reorder(actorId: string, id: string, direction: 'up' | 'down') {
    return this.rbac.mutate(async (db) => {
      await this.requireActor(db, actorId, 'update');
      const unit = await db.orgUnit.findUniqueOrThrow({ where: { id } });
      const siblings = await db.orgUnit.findMany({
        where: { parentId: unit.parentId },
        orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
      });
      const index = siblings.findIndex((sibling) => sibling.id === id),
        next = index + (direction === 'up' ? -1 : 1);
      if (next < 0 || next >= siblings.length) return unit;
      // Normalize ties before swapping so default sortOrder=0 still reorders correctly.
      for (const [i, sibling] of siblings.entries())
        await db.orgUnit.update({
          where: { id: sibling.id },
          data: { sortOrder: i === index ? next : i === next ? index : i },
        });
      const updated = await db.orgUnit.findUniqueOrThrow({ where: { id } });
      await db.auditLog.create({
        data: {
          actorId,
          action: 'ORG_UNIT_REORDER',
          resourceType: 'OrgUnit',
          resourceId: id,
          source: 'HTTP',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          metadataJson: {
            parentId: unit.parentId,
            direction,
            sortOrder: updated.sortOrder,
          },
        },
      });
      return updated;
    });
  }

  remove(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      await this.requireActor(db, actorId, 'delete');
      const unit = await db.orgUnit.findUniqueOrThrow({
        where: { id },
        include: {
          _count: {
            select: {
              children: true,
              users: true,
              incomingTransfers: true,
              outgoingTransfers: true,
            },
          },
        },
      });
      const [
        courseAssignments,
        assessmentAssignments,
        announcements,
        personalityConfigs,
      ] = await Promise.all([
        db.courseAssignmentRule.count({
          where: { orgUnitIds: { array_contains: [id] } },
        }),
        db.assessmentAssignment.count({
          where: { orgUnitIds: { array_contains: [id] } },
        }),
        db.announcement.count({
          where: { targetOrgUnitIds: { array_contains: [id] } },
        }),
        db.personalitySettings.count({
          where: { targetOrgUnitIds: { has: id } },
        }),
      ]);
      if (
        unit._count.children ||
        unit._count.users ||
        unit._count.incomingTransfers ||
        unit._count.outgoingTransfers ||
        courseAssignments ||
        assessmentAssignments ||
        announcements ||
        personalityConfigs
      )
        throw new ConflictException({
          code: 'ORG_UNIT_IN_USE',
          message:
            'Unit is referenced by children, users, transfers, assignments, announcements, or settings',
        });
      const deleted = await db.orgUnit.delete({ where: { id } });
      await db.auditLog.create({
        data: {
          actorId,
          action: 'ORG_UNIT_DELETE',
          resourceType: 'OrgUnit',
          resourceId: id,
          source: 'HTTP',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          metadataJson: {
            code: unit.code,
            parentId: unit.parentId,
          },
        },
      });
      return deleted;
    });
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
        const data = typedImportRow(
          row,
          ['active'],
          ['sortOrder'],
          ['nameI18n'],
        );
        const dto = await validatedRow(UpdateOrgUnitDto, data);
        if (!dto.code || !dto.nameI18n)
          throw new BadRequestException('Code and nameI18n required');
        const { unit, reconcileUserIds } = await this.rbac.mutate(
          async (db) => {
            const existing = await db.orgUnit.findUnique({
              where: { code: dto.code },
            });
            if (existing) {
              const actor = await this.requireActor(db, actorId, 'update');
              const result = await this.updateInTransaction(
                db,
                actor,
                existing.id,
                dto,
              );
              return {
                unit: result.updated,
                reconcileUserIds: result.reconcileUserIds,
              };
            }
            const actor = await this.requireActor(db, actorId, 'create');
            const created = await this.createInTransaction(db, actor, dto);
            return {
              unit: created,
              reconcileUserIds: [] as string[],
            };
          },
        );
        if (reconcileUserIds.length > 0) {
          await this.flushMovedSubtree(reconcileUserIds);
        }
        results.push({ row: index + 1, success: true, id: unit.id });
      } catch (error) {
        results.push({
          row: index + 1,
          success: false,
          error:
            error instanceof HttpException
              ? error.message
              : 'Import row failed',
        });
      }
    }
    return {
      results,
      succeeded: results.filter((row) => row.success).length,
      failed: results.filter((row) => !row.success).length,
    };
  }
}
