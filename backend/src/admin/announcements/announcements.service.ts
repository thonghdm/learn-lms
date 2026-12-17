import { WorkerDrain } from '../../worker-drain';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  Announcement,
  AnnouncementStatus,
  AnnouncementTargetType,
  AuditScope,
  AuditSource,
  AuditStatus,
  Prisma,
} from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { finalizeTemporaryMediaAssets } from '../media/media-finalization.helper';
import {
  Actor,
  Db,
  RbacService,
  hasPermission,
  roleInclude,
} from '../../rbac/rbac.service';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import {
  AnnouncementDto,
  AnnouncementsQueryDto,
  UpdateAnnouncementDto,
} from './announcement.dto';
import { sanitizeAnnouncementHtml } from './sanitize-html';
import { NotificationRealtimeService } from '../../learner/notification-realtime.service';
import { AuditService } from '../../audit/audit.service';
import {
  ACADEMIC_ORGANIZATION_ID,
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';

type AnnouncementAction = 'view' | 'create' | 'update' | 'delete';

interface AnnouncementScope {
  actor: Actor;
  isSystemAdmin: boolean;
  allowedOrgUnitIds: string[] | null;
}

const targetsOf = (a: {
  targetOrgUnitIds?: unknown;
  targetRoleIds?: unknown;
  targetUserIds?: unknown;
}) => ({
  orgUnitIds: a.targetOrgUnitIds,
  roleIds: a.targetRoleIds,
  userIds: a.targetUserIds,
});

const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((id): id is string => typeof id === 'string'))]
    : [];

const asDate = (value?: string | null) =>
  value == null ? null : new Date(value);

@Injectable()
export class AnnouncementsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AnnouncementsService.name);
  private timer?: NodeJS.Timeout;
  private syncInFlight?: Promise<void>;

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly config: ConfigService,
    private readonly realtime: NotificationRealtimeService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    if (this.config.get('ANNOUNCEMENT_WORKER_ENABLED') === 'false') return;
    this.timer = setInterval(
      () =>
        void this.drain.run(() => this.syncScheduled()).catch((error) =>
          this.logger.error('Scheduled announcement sync failed', error),
        ),
      60_000,
    );
    this.timer.unref();
    void this.drain.run(() => this.syncScheduled()).catch((error) =>
      this.logger.error('Scheduled announcement sync failed', error),
    );
  }

  private readonly drain = new WorkerDrain();

  async onModuleDestroy() {
    const drained = this.drain.stop();
    if (this.timer) clearInterval(this.timer);
    await drained;
  }

  private async get(db: Db, id: string) {
    const item = await db.announcement.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Announcement not found');
    return item;
  }

  private async resolveScope(
    db: Db,
    actorId: string,
    requiredActions: AnnouncementAction[],
  ): Promise<AnnouncementScope> {
    const actor = await db.user.findFirst({
      where: { id: actorId, ...activeAcademicUser },
      include: roleInclude,
    });
    if (!actor) {
      throw new ForbiddenException('Active academic membership required');
    }
    const isSystemAdmin = actor.userRoles.some(
      ({ role }) => role.isSystemAdmin,
    );
    if (isSystemAdmin) {
      return { actor, isSystemAdmin: true, allowedOrgUnitIds: null };
    }
    if (
      !actor.canAccessConsole ||
      !requiredActions.every((action) =>
        hasPermission(actor, 'announcement', action),
      )
    ) {
      throw new ForbiddenException('Permission denied');
    }
    const allowedOrgUnitIds = await managedOrgUnitIds(db, actorId);
    if (!allowedOrgUnitIds.length) {
      throw new ForbiddenException('No managed units');
    }
    return { actor, isSystemAdmin: false, allowedOrgUnitIds };
  }

  private async validateTargetsForScope(
    db: Db,
    targetType: AnnouncementTargetType,
    target: { orgUnitIds?: unknown; roleIds?: unknown; userIds?: unknown },
    scope: AnnouncementScope,
  ) {
    if (targetType === 'ALL') {
      if (!scope.isSystemAdmin) {
        throw new ForbiddenException(
          'Only System Admin can target all users',
        );
      }
      return;
    }

    const orgUnitIds = ids(target.orgUnitIds);
    const roleIds = ids(target.roleIds);
    const userIds = ids(target.userIds);

    if (!orgUnitIds.length && !roleIds.length && !userIds.length) {
      throw new BadRequestException('At least one target is required');
    }
    if (!scope.isSystemAdmin && roleIds.length > 0) {
      throw new ForbiddenException(
        'Only System Admin can target roles',
      );
    }

    const allowedSet = scope.allowedOrgUnitIds
      ? new Set(scope.allowedOrgUnitIds)
      : null;

    if (orgUnitIds.length) {
      const units = await db.orgUnit.findMany({
        where: { id: { in: orgUnitIds }, active: true },
        select: { id: true },
      });
      if (units.length !== orgUnitIds.length) {
        throw new BadRequestException('Invalid or inactive target org units');
      }
      if (allowedSet && orgUnitIds.some((id) => !allowedSet.has(id))) {
        throw new ForbiddenException(
          'Target org unit is outside your managed scope',
        );
      }
    }

    if (roleIds.length) {
      const roleCount = await db.role.count({
        where: { id: { in: roleIds } },
      });
      if (roleCount !== roleIds.length) {
        throw new BadRequestException('Invalid target roles');
      }
    }

    if (userIds.length) {
      const users = await db.user.findMany({
        where: { id: { in: userIds }, ...activeAcademicUser },
        select: { id: true, orgUnitId: true },
      });
      if (users.length !== userIds.length) {
        throw new BadRequestException('Invalid or inactive target users');
      }
      if (
        allowedSet &&
        users.some((u) => !u.orgUnitId || !allowedSet.has(u.orgUnitId))
      ) {
        throw new ForbiddenException(
          'Target user is outside your managed scope',
        );
      }
    }
  }

  private async canAdministerAnnouncement(
    db: Db,
    item: Announcement,
    scope: AnnouncementScope,
  ): Promise<boolean> {
    if (scope.isSystemAdmin) return true;
    if (item.targetType !== 'CUSTOM' || !scope.allowedOrgUnitIds) return false;

    const allowedSet = new Set(scope.allowedOrgUnitIds);
    const orgUnitIds = ids(item.targetOrgUnitIds);
    const roleIds = ids(item.targetRoleIds);
    const userIds = ids(item.targetUserIds);

    if (roleIds.length > 0 || (!orgUnitIds.length && !userIds.length)) {
      return false;
    }
    if (orgUnitIds.some((id) => !allowedSet.has(id))) {
      return false;
    }

    if (userIds.length) {
      const targetUsers = await db.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, orgUnitId: true },
      });
      if (
        targetUsers.length !== userIds.length ||
        targetUsers.some((u) => !u.orgUnitId || !allowedSet.has(u.orgUnitId))
      ) {
        return false;
      }
    }

    const historicalRecipients = await db.notification.findMany({
      where: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        dedupeKey: { startsWith: 'announcement:' + item.id + ':' },
      },
      select: { userId: true },
    });
    if (historicalRecipients.length) {
      if (historicalRecipients.some((r) => !r.userId)) return false;
      const recipientIds = [
        ...new Set(
          historicalRecipients
            .map((r) => r.userId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const recipientUsers = await db.user.findMany({
        where: { id: { in: recipientIds } },
        select: { id: true, orgUnitId: true },
      });
      if (
        recipientUsers.length !== recipientIds.length ||
        recipientUsers.some((u) => !u.orgUnitId || !allowedSet.has(u.orgUnitId))
      ) {
        return false;
      }
    }

    return true;
  }

  private async assertCanAdminister(
    db: Db,
    item: Announcement,
    scope: AnnouncementScope,
  ) {
    if (!(await this.canAdministerAnnouncement(db, item, scope))) {
      throw new ForbiddenException(
        'Announcement is outside your managed scope',
      );
    }
  }

  private validateDates(
    scheduledAt: Date | null,
    expiresAt: Date | null,
    now = new Date(),
    validateSchedule = true,
  ) {
    if (validateSchedule && scheduledAt && scheduledAt <= now)
      throw new BadRequestException('scheduledAt must be in the future');
    if (expiresAt && expiresAt <= (scheduledAt ?? now))
      throw new BadRequestException(
        'expiresAt must be later than the scheduled or current time',
      );
  }

  private async resolveEligibleRecipients(db: Db, item: Announcement) {
    if (item.targetType === 'ALL') {
      return db.user.findMany({
        where: { ...activeAcademicUser },
        select: { id: true, email: true },
      });
    }

    const orgUnitIds = ids(item.targetOrgUnitIds);
    const roleIds = ids(item.targetRoleIds);
    const userIds = ids(item.targetUserIds);

    const expandedUnits = new Set(orgUnitIds);
    if (orgUnitIds.length) {
      const activeUnits = await db.orgUnit.findMany({
        where: { active: true },
        select: { id: true, parentId: true },
      });
      const activeUnitIds = new Set(activeUnits.map((u) => u.id));
      for (const id of [...expandedUnits]) {
        if (!activeUnitIds.has(id)) expandedUnits.delete(id);
      }
      let changed = true;
      while (changed) {
        changed = false;
        for (const unit of activeUnits) {
          if (
            unit.parentId &&
            expandedUnits.has(unit.parentId) &&
            !expandedUnits.has(unit.id)
          ) {
            expandedUnits.add(unit.id);
            changed = true;
          }
        }
      }
    }

    const orClauses: Prisma.UserWhereInput[] = [];
    if (userIds.length) orClauses.push({ id: { in: userIds } });
    if (expandedUnits.size)
      orClauses.push({ orgUnitId: { in: [...expandedUnits] } });
    if (roleIds.length)
      orClauses.push({ userRoles: { some: { roleId: { in: roleIds } } } });

    if (!orClauses.length) return [];

    return db.user.findMany({
      where: {
        ...activeAcademicUser,
        OR: orClauses,
      },
      select: { id: true, email: true },
    });
  }

  async list(actorId: string, query: AnnouncementsQueryDto) {
    await this.syncScheduled();
    const scope = await this.resolveScope(this.db, actorId, ['view']);

    const { page, pageSize, status, search } = query;
    const searchOnlyWhere: Prisma.AnnouncementWhereInput = {
      ...(search?.trim()
        ? { title: { contains: search.trim(), mode: 'insensitive' } }
        : {}),
      ...(!scope.isSystemAdmin ? { targetType: 'CUSTOM' } : {}),
    };

    const allCandidates = await this.db.announcement.findMany({
      where: searchOnlyWhere,
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
    });

    const authorizedCandidates: Announcement[] = [];
    if (scope.isSystemAdmin) {
      authorizedCandidates.push(...allCandidates);
    } else {
      for (const candidate of allCandidates) {
        if (await this.canAdministerAnnouncement(this.db, candidate, scope)) {
          authorizedCandidates.push(candidate);
        }
      }
    }

    const counts: Record<AnnouncementStatus, number> = {
      DRAFT: 0,
      SCHEDULED: 0,
      PUBLISHED: 0,
      UNPUBLISHED: 0,
    };
    for (const item of authorizedCandidates) {
      counts[item.status]++;
    }

    const filtered =
      status && status !== 'ALL'
        ? authorizedCandidates.filter((item) => item.status === status)
        : authorizedCandidates;
    const total = filtered.length;
    const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

    const orgUnitIds = [
      ...new Set(rows.flatMap((item) => ids(item.targetOrgUnitIds))),
    ];
    const roleIds = [
      ...new Set(rows.flatMap((item) => ids(item.targetRoleIds))),
    ];
    const userIds = [
      ...new Set(rows.flatMap((item) => ids(item.targetUserIds))),
    ];
    const creatorIds = [
      ...new Set(
        rows.flatMap((item) => (item.createdById ? [item.createdById] : [])),
      ),
    ];
    const userLookupIds = [...new Set([...userIds, ...creatorIds])];

    const [orgUnits, roles, users] = await Promise.all([
      this.db.orgUnit.findMany({
        where: { id: { in: orgUnitIds } },
        select: { id: true, nameI18n: true },
      }),
      this.db.role.findMany({
        where: { id: { in: roleIds } },
        select: { id: true, nameI18n: true },
      }),
      this.db.user.findMany({
        where: { id: { in: userLookupIds } },
        select: { ...userSummary, employeeCode: true },
      }),
    ]);
    const orgUnitsById = new Map(orgUnits.map((unit) => [unit.id, unit]));
    const rolesById = new Map(roles.map((role) => [role.id, role]));
    const usersById = new Map(users.map((user) => [user.id, user]));

    return {
      items: rows.map((item) => {
        const creator = item.createdById
          ? usersById.get(item.createdById)
          : null;
        return {
          ...item,
          creator: creator
            ? {
                id: creator.id,
                username: creator.username,
                email: creator.email,
                firstName: creator.firstName,
                lastName: creator.lastName,
              }
            : null,
          targets: {
            orgUnits: ids(item.targetOrgUnitIds)
              .map((id) => orgUnitsById.get(id))
              .filter((unit) => unit !== undefined),
            roles: ids(item.targetRoleIds)
              .map((id) => rolesById.get(id))
              .filter((role) => role !== undefined),
            users: ids(item.targetUserIds).flatMap((id) => {
              const user = usersById.get(id);
              return user
                ? [
                    {
                      id: user.id,
                      username: user.username,
                      firstName: user.firstName,
                      lastName: user.lastName,
                      employeeCode: user.employeeCode,
                    },
                  ]
                : [];
            }),
          },
        };
      }),
      pagination: pagination(page, pageSize, total),
      counts: {
        ...counts,
        total: Object.values(counts).reduce((sum, count) => sum + count, 0),
      },
    };
  }

  async targetOptions(actorId: string, search?: string) {
    const scope = await this.resolveScope(this.db, actorId, ['view']);
    const term = search?.trim();

    const [orgUnits, roles, users] = await Promise.all([
      this.db.orgUnit.findMany({
        where: {
          active: true,
          ...(!scope.isSystemAdmin && scope.allowedOrgUnitIds
            ? { id: { in: scope.allowedOrgUnitIds } }
            : {}),
        },
        select: { id: true, code: true, nameI18n: true, parentId: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
      scope.isSystemAdmin
        ? this.db.role.findMany({
            select: { id: true, code: true, nameI18n: true, level: true },
            orderBy: [{ level: 'asc' }, { id: 'asc' }],
          })
        : Promise.resolve([]),
      this.db.user.findMany({
        where: {
          ...activeAcademicUser,
          ...(!scope.isSystemAdmin && scope.allowedOrgUnitIds
            ? { orgUnitId: { in: scope.allowedOrgUnitIds } }
            : {}),
          ...(term
            ? {
                OR: [
                  { username: { contains: term, mode: 'insensitive' } },
                  { firstName: { contains: term, mode: 'insensitive' } },
                  { lastName: { contains: term, mode: 'insensitive' } },
                  { employeeCode: { contains: term, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        select: {
          id: true,
          username: true,
          firstName: true,
          lastName: true,
          employeeCode: true,
        },
        orderBy: [{ username: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
    ]);

    return {
      orgUnits,
      roles,
      users,
      capabilities: {
        canTargetAll: scope.isSystemAdmin,
        canTargetRoles: scope.isSystemAdmin,
      },
    };
  }

  async create(actorId: string, dto: AnnouncementDto) {
    const result = await this.rbac.mutate(async (db) => {
      const {
        publishNow,
        scheduledAt: scheduledValue,
        expiresAt: expiresValue,
        ...input
      } = dto;
      const scheduledAt = publishNow ? null : asDate(scheduledValue);
      const expiresAt = asDate(expiresValue);
      const requiredActions: AnnouncementAction[] =
        publishNow || scheduledAt ? ['create', 'update'] : ['create'];
      const scope = await this.resolveScope(db, actorId, requiredActions);
      this.validateDates(scheduledAt, expiresAt);
      const targetType = input.targetType ?? 'ALL';
      await this.validateTargetsForScope(
        db,
        targetType,
        targetsOf(input),
        scope,
      );
      const sanitizedContentHtml = sanitizeAnnouncementHtml(input.contentHtml);
      await finalizeTemporaryMediaAssets(db, actorId, {
        texts: [sanitizedContentHtml],
      });
      const item = await db.announcement.create({
        data: {
          ...input,
          targetType,
          scheduledAt,
          expiresAt,
          status: scheduledAt ? 'SCHEDULED' : 'DRAFT',
          title: input.title.trim(),
          contentHtml: sanitizedContentHtml,
          createdById: actorId,
        },
      });
      if (item.status === 'SCHEDULED') {
        await this.audit.recordInTransaction(db, {
          actorId,
          actorEmail: scope.actor.email,
          action: 'ANNOUNCEMENT.SCHEDULE',
          resourceType: 'Announcement',
          resourceId: item.id,
          resourceName: item.title,
          source: AuditSource.HTTP,
          status: AuditStatus.SUCCESS,
          auditScope: AuditScope.ACADEMIC,
          organizationId: 'default-academic',
          metadataJson: {
            scheduledAt: item.scheduledAt?.toISOString() ?? null,
            expiresAt: item.expiresAt?.toISOString() ?? null,
            targetType: item.targetType,
          },
        });
      }
      return publishNow
        ? this.publishInTransaction(db, item)
        : { announcement: item, realtimeUserIds: [] as string[] };
    });
    if (result.realtimeUserIds.length) {
      this.realtime.emitLocalFallback(result.realtimeUserIds, 'announcement');
    }
    return result.announcement;
  }

  async update(actorId: string, id: string, dto: UpdateAnnouncementDto) {
    await this.syncScheduled();
    const result = await this.rbac.mutate(async (db) => {
      const scope = await this.resolveScope(db, actorId, ['update']);
      const old = await this.get(db, id);
      await this.assertCanAdminister(db, old, scope);
      if (old.status === 'PUBLISHED')
        throw new ConflictException('Published announcement cannot be edited');
      const {
        publishNow,
        scheduledAt: scheduledValue,
        expiresAt: expiresValue,
        ...input
      } = dto;
      const effectiveScheduledAt =
        publishNow === true
          ? null
          : scheduledValue === undefined
            ? old.scheduledAt
            : asDate(scheduledValue);
      const effectiveExpiresAt =
        expiresValue === undefined ? old.expiresAt : asDate(expiresValue);
      this.validateDates(effectiveScheduledAt, effectiveExpiresAt);
      const nextTargetType = input.targetType ?? old.targetType;
      const mergedTargets = targetsOf({
        targetOrgUnitIds:
          input.targetOrgUnitIds !== undefined
            ? input.targetOrgUnitIds
            : old.targetOrgUnitIds,
        targetRoleIds:
          input.targetRoleIds !== undefined
            ? input.targetRoleIds
            : old.targetRoleIds,
        targetUserIds:
          input.targetUserIds !== undefined
            ? input.targetUserIds
            : old.targetUserIds,
      });
      await this.validateTargetsForScope(
        db,
        nextTargetType,
        mergedTargets,
        scope,
      );
      const sanitizedContentHtml =
        input.contentHtml === undefined
          ? undefined
          : sanitizeAnnouncementHtml(input.contentHtml);
      if (sanitizedContentHtml !== undefined) {
        await finalizeTemporaryMediaAssets(db, actorId, {
          texts: [sanitizedContentHtml],
        });
      }
      const item = await db.announcement.update({
        where: { id },
        data: {
          ...input,
          scheduledAt:
            publishNow === true
              ? null
              : scheduledValue === undefined
                ? undefined
                : asDate(scheduledValue),
          expiresAt:
            expiresValue === undefined ? undefined : asDate(expiresValue),
          status: effectiveScheduledAt ? 'SCHEDULED' : 'DRAFT',
          title: input.title?.trim(),
          contentHtml: sanitizedContentHtml,
        },
      });
      if (item.status === 'SCHEDULED') {
        await this.audit.recordInTransaction(db, {
          actorId,
          actorEmail: scope.actor.email,
          action: 'ANNOUNCEMENT.SCHEDULE',
          resourceType: 'Announcement',
          resourceId: item.id,
          resourceName: item.title,
          source: AuditSource.HTTP,
          status: AuditStatus.SUCCESS,
          auditScope: AuditScope.ACADEMIC,
          organizationId: 'default-academic',
          metadataJson: {
            scheduledAt: item.scheduledAt?.toISOString() ?? null,
            expiresAt: item.expiresAt?.toISOString() ?? null,
            targetType: item.targetType,
          },
        });
      }
      return publishNow
        ? this.publishInTransaction(db, item)
        : { announcement: item, realtimeUserIds: [] as string[] };
    });
    if (result.realtimeUserIds.length) {
      this.realtime.emitLocalFallback(result.realtimeUserIds, 'announcement');
    }
    return result.announcement;
  }

  async publish(actorId: string, id: string) {
    const result = await this.rbac.mutate(async (db) => {
      const scope = await this.resolveScope(db, actorId, ['update']);
      const item = await this.get(db, id);
      await this.assertCanAdminister(db, item, scope);
      await this.validateTargetsForScope(
        db,
        item.targetType,
        targetsOf(item),
        scope,
      );
      return this.publishInTransaction(db, item);
    });
    if (result.realtimeUserIds.length) {
      this.realtime.emitLocalFallback(result.realtimeUserIds, 'announcement');
    }
    return result.announcement;
  }

  unpublish(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const scope = await this.resolveScope(db, actorId, ['update']);
      const item = await this.get(db, id);
      await this.assertCanAdminister(db, item, scope);
      if (item.status !== 'PUBLISHED' && item.status !== 'SCHEDULED')
        throw new ConflictException(
          'Only published or scheduled announcements can be unpublished',
        );
      await db.notification.updateMany({
        where: {
          dedupeKey: { startsWith: 'announcement:' + id + ':' },
          emailStatus: 'pending',
        },
        data: { emailStatus: 'cancelled', lockedAt: null },
      });
      return db.announcement.update({
        where: { id },
        data: { status: 'UNPUBLISHED', scheduledAt: null },
      });
    });
  }

  duplicate(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const scope = await this.resolveScope(db, actorId, ['create']);
      const item = await this.get(db, id);
      await this.assertCanAdminister(db, item, scope);
      await this.validateTargetsForScope(
        db,
        item.targetType,
        targetsOf(item),
        scope,
      );
      return db.announcement.create({
        data: {
          title: item.title,
          contentHtml: item.contentHtml,
          targetType: item.targetType,
          targetOrgUnitIds: item.targetOrgUnitIds,
          targetRoleIds: item.targetRoleIds,
          targetUserIds: item.targetUserIds,
          pinned: item.pinned,
          sendEmail: item.sendEmail,
          status: 'DRAFT',
          scheduledAt: null,
          expiresAt: null,
          publishedAt: null,
          createdById: actorId,
        },
      });
    });
  }

  private async rejectScheduledAnnouncement(
    db: Db,
    item: Announcement,
    actorId: string | null,
    reasonCode: string,
    reasonMessage: string,
  ) {
    const announcement = await db.announcement.update({
      where: { id: item.id },
      data: { status: 'UNPUBLISHED', scheduledAt: null },
    });
    await this.audit.recordInTransaction(db, {
      actorId,
      action: 'ANNOUNCEMENT.SCHEDULE_REJECTED',
      resourceType: 'Announcement',
      resourceId: item.id,
      resourceName: item.title,
      source: AuditSource.SYSTEM,
      status: AuditStatus.FAILED,
      auditScope: AuditScope.ACADEMIC,
      organizationId: 'default-academic',
      errorMessage: reasonMessage,
      metadataJson: {
        reasonCode,
        scheduledAt: item.scheduledAt?.toISOString() ?? null,
        expiresAt: item.expiresAt?.toISOString() ?? null,
      },
    });
    return { announcement, realtimeUserIds: [] as string[] };
  }

  syncScheduled(): Promise<void> {
    if (!this.syncInFlight) {
      this.syncInFlight = (async () => {
        const due = await this.db.announcement.findMany({
          where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
          select: { id: true },
          orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
          take: 100,
        });
        for (const { id } of due) {
          try {
            const result = await this.rbac.mutate(async (db) => {
              const item = await db.announcement.findUnique({ where: { id } });
              const now = new Date();
              if (
                !item ||
                item.status !== 'SCHEDULED' ||
                !item.scheduledAt ||
                item.scheduledAt > now
              ) {
                return null;
              }

              if (item.expiresAt && item.expiresAt <= now) {
                return this.rejectScheduledAnnouncement(
                  db,
                  item,
                  null,
                  'ANNOUNCEMENT_EXPIRED',
                  'Scheduled announcement expired before publication',
                );
              }

              const latestSchedule = await db.auditLog.findFirst({
                where: {
                  resourceType: 'Announcement',
                  resourceId: item.id,
                  action: 'ANNOUNCEMENT.SCHEDULE',
                  status: AuditStatus.SUCCESS,
                },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                select: { actorId: true },
              });
              const authActorId = latestSchedule?.actorId ?? item.createdById;
              if (!authActorId) {
                return this.rejectScheduledAnnouncement(
                  db,
                  item,
                  null,
                  'MISSING_SCHEDULING_ACTOR',
                  'No persisted scheduling actor found',
                );
              }

              let scope: AnnouncementScope;
              try {
                scope = await this.resolveScope(db, authActorId, ['update']);
              } catch (error) {
                if (error instanceof ForbiddenException) {
                  return this.rejectScheduledAnnouncement(
                    db,
                    item,
                    authActorId,
                    'AUTHORITY_REVOKED',
                    error.message,
                  );
                }
                throw error;
              }

              try {
                await this.validateTargetsForScope(
                  db,
                  item.targetType,
                  targetsOf(item),
                  scope,
                );
              } catch (error) {
                if (
                  error instanceof ForbiddenException ||
                  error instanceof BadRequestException
                ) {
                  return this.rejectScheduledAnnouncement(
                    db,
                    item,
                    authActorId,
                    'INVALID_OR_OUT_OF_SCOPE_TARGETS',
                    error.message,
                  );
                }
                throw error;
              }

              try {
                return await this.publishInTransaction(db, item);
              } catch (error) {
                if (error instanceof BadRequestException) {
                  return this.rejectScheduledAnnouncement(
                    db,
                    item,
                    authActorId,
                    'NO_ELIGIBLE_RECIPIENTS',
                    error.message,
                  );
                }
                throw error;
              }
            });
            if (result?.realtimeUserIds.length) {
              this.realtime.emitLocalFallback(
                result.realtimeUserIds,
                'announcement',
              );
            }
          } catch (error) {
            this.logger.error(
              `Scheduled announcement ${id} publish failed`,
              error,
            );
          }
        }
      })().finally(() => {
        this.syncInFlight = undefined;
      });
    }
    return this.syncInFlight;
  }

  private async publishInTransaction(db: Db, item: Announcement) {
    if (item.status === 'PUBLISHED') {
      return { announcement: item, realtimeUserIds: [] as string[] };
    }
    if (item.expiresAt && item.expiresAt <= new Date()) {
      throw new BadRequestException('Cannot publish an expired announcement');
    }

    const users = await this.resolveEligibleRecipients(db, item);
    if (!users.length) {
      throw new BadRequestException('No eligible recipients found');
    }

    const settings = await db.notificationSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });

    const plainPreview = item.contentHtml
      .replace(/<[^>]*>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();

    const dedupeKeys = users.map(
      (user) => 'announcement:' + item.id + ':' + user.id,
    );
    const existingRows = await db.notification.findMany({
      where: { dedupeKey: { in: dedupeKeys } },
      select: { dedupeKey: true },
    });
    const existingKeys = new Set(existingRows.map((row) => row.dedupeKey));
    const newUsers = users.filter(
      (user) => !existingKeys.has('announcement:' + item.id + ':' + user.id),
    );

    if (newUsers.length) {
      await db.notification.createMany({
        data: newUsers.map((user) => ({
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId: user.id,
          recipient: user.email,
          kind: 'announcement',
          dedupeKey: 'announcement:' + item.id + ':' + user.id,
          subject: item.title,
          message: plainPreview,
          emailStatus:
            item.sendEmail &&
            settings.announcementPublished &&
            this.config.get('EMAIL_ENABLED') === 'true'
              ? 'pending'
              : 'disabled',
        })),
        skipDuplicates: true,
      });
      await this.realtime.notifyInTransaction(
        db,
        newUsers.map((u) => u.id),
        'announcement',
      );
    }

    const announcement = await db.announcement.update({
      where: { id: item.id },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        scheduledAt: null,
      },
    });
    return {
      announcement,
      realtimeUserIds: newUsers.map((u) => u.id),
    };
  }

  remove(actorId: string, id: string) {
    return this.rbac.mutate(async (db) => {
      const scope = await this.resolveScope(db, actorId, ['delete']);
      const item = await this.get(db, id);
      await this.assertCanAdminister(db, item, scope);
      await db.notification.updateMany({
        where: {
          dedupeKey: { startsWith: 'announcement:' + id + ':' },
          emailStatus: { in: ['pending', 'sending'] },
        },
        data: { emailStatus: 'cancelled', lockedAt: null },
      });
      await db.announcement.delete({ where: { id } });
      return { deleted: true };
    });
  }
}
