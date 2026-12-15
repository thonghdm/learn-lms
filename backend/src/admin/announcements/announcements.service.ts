import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Announcement, AnnouncementStatus, Prisma } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, RbacService } from '../../rbac/rbac.service';
import { EnrollmentTargetsService } from '../assignments/enrollment-targets.service';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import {
  AnnouncementDto,
  AnnouncementsQueryDto,
  UpdateAnnouncementDto,
} from './announcement.dto';
import { sanitizeAnnouncementHtml } from './sanitize-html';
import { NotificationRealtimeService } from '../../learner/notification-realtime.service';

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
    ? value.filter((id): id is string => typeof id === 'string')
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
    private readonly targets: EnrollmentTargetsService,
    private readonly config: ConfigService,
    private readonly realtime: NotificationRealtimeService,
  ) {}

  onModuleInit() {
    if (this.config.get('ANNOUNCEMENT_WORKER_ENABLED') === 'false') return;
    this.timer = setInterval(
      () =>
        void this.syncScheduled().catch((error) =>
          this.logger.error('Scheduled announcement sync failed', error),
        ),
      60_000,
    );
    this.timer.unref();
    void this.syncScheduled().catch((error) =>
      this.logger.error('Scheduled announcement sync failed', error),
    );
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private async get(db: Db, id: string) {
    const item = await db.announcement.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Announcement not found');
    return item;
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

  async list(query: AnnouncementsQueryDto) {
    await this.syncScheduled();

    const { page, pageSize, status, search } = query;
    const searchOnlyWhere: Prisma.AnnouncementWhereInput = search?.trim()
      ? { title: { contains: search.trim(), mode: 'insensitive' } }
      : {};
    const where: Prisma.AnnouncementWhereInput = {
      ...searchOnlyWhere,
      ...(status && status !== 'ALL' ? { status } : {}),
    };
    const [rows, total, groupedCounts] = await this.db.$transaction([
      this.db.announcement.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.announcement.count({ where }),
      this.db.announcement.groupBy({
        by: ['status'],
        where: searchOnlyWhere,
        _count: { _all: true },
      }),
    ]);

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
    const counts: Record<AnnouncementStatus, number> = {
      DRAFT: 0,
      SCHEDULED: 0,
      PUBLISHED: 0,
      UNPUBLISHED: 0,
    };
    for (const group of groupedCounts) counts[group.status] = group._count._all;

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

  async targetOptions(search?: string) {
    const term = search?.trim();
    const [orgUnits, roles, users] = await Promise.all([
      this.db.orgUnit.findMany({
        where: { active: true },
        select: { id: true, code: true, nameI18n: true, parentId: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
      this.db.role.findMany({
        select: { id: true, code: true, nameI18n: true, level: true },
        orderBy: [{ level: 'asc' }, { id: 'asc' }],
      }),
      this.db.user.findMany({
        where: {
          active: true,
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
    return { orgUnits, roles, users };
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
      this.validateDates(scheduledAt, expiresAt);
      if (input.targetType === 'CUSTOM')
        await this.targets.validate(db, targetsOf(input));
      const item = await db.announcement.create({
        data: {
          ...input,
          scheduledAt,
          expiresAt,
          status: scheduledAt ? 'SCHEDULED' : 'DRAFT',
          title: input.title.trim(),
          contentHtml: sanitizeAnnouncementHtml(input.contentHtml),
          createdById: actorId,
        },
      });
      return publishNow
        ? this.publishInTransaction(db, item)
        : { announcement: item, realtimeEvent: undefined };
    });
    if (result.realtimeEvent) {
      this.realtime.emitToUsers(
        result.realtimeEvent.userIds,
        result.realtimeEvent.payload,
      );
    }
    return result.announcement;
  }

  async update(id: string, dto: UpdateAnnouncementDto) {
    await this.syncScheduled();
    const result = await this.rbac.mutate(async (db) => {
      const old = await this.get(db, id);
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
      if ((input.targetType ?? old.targetType) === 'CUSTOM')
        await this.targets.validate(db, targetsOf({ ...old, ...input }));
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
          contentHtml:
            input.contentHtml === undefined
              ? undefined
              : sanitizeAnnouncementHtml(input.contentHtml),
        },
      });
      return publishNow
        ? this.publishInTransaction(db, item)
        : { announcement: item, realtimeEvent: undefined };
    });
    if (result.realtimeEvent) {
      this.realtime.emitToUsers(
        result.realtimeEvent.userIds,
        result.realtimeEvent.payload,
      );
    }
    return result.announcement;
  }

  async publish(id: string) {
    const result = await this.rbac.mutate(async (db) =>
      this.publishInTransaction(db, await this.get(db, id)),
    );
    if (result.realtimeEvent) {
      this.realtime.emitToUsers(
        result.realtimeEvent.userIds,
        result.realtimeEvent.payload,
      );
    }
    return result.announcement;
  }

  unpublish(id: string) {
    return this.rbac.mutate(async (db) => {
      const item = await this.get(db, id);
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

  duplicate(id: string, actorId: string) {
    return this.rbac.mutate(async (db) => {
      const item = await this.get(db, id);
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
              if (
                !item ||
                item.status !== 'SCHEDULED' ||
                !item.scheduledAt ||
                item.scheduledAt > new Date()
              ) {
                return null;
              }
              return this.publishInTransaction(db, item);
            });
            if (result?.realtimeEvent) {
              this.realtime.emitToUsers(
                result.realtimeEvent.userIds,
                result.realtimeEvent.payload,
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
      return { announcement: item, realtimeEvent: undefined };
    }
    if (item.targetType === 'CUSTOM')
      await this.targets.validate(db, targetsOf(item));
    const matched =
      item.targetType === 'CUSTOM'
        ? await this.targets.users(db, targetsOf(item))
        : null;
    const users = await db.user.findMany({
      where: {
        active: true,
        memberships: {
          some: { organizationId: 'default-academic', active: true },
        },
        ...(matched ? { id: { in: matched.map((user) => user.id) } } : {}),
      },
      select: { id: true, email: true },
    });
    const settings = await db.notificationSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    let realtimeEvent:
      | {
          userIds: string[];
          payload: { kind: string; subject: string; preview: string };
        }
      | undefined;
    if (users.length) {
      const plainPreview = item.contentHtml
        .replace(/<[^>]*>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+/g, ' ')
        .trim();
      await db.notification.createMany({
        data: users.map((user) => ({
          organizationId: 'default-academic',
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
      realtimeEvent = {
        userIds: users.map((u) => u.id),
        payload: {
          kind: 'announcement',
          subject: item.title,
          preview: plainPreview.slice(0, 140),
        },
      };
    }
    const announcement = await db.announcement.update({
      where: { id: item.id },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        scheduledAt: null,
      },
    });
    return { announcement, realtimeEvent };
  }

  remove(id: string) {
    return this.rbac.mutate(async (db) => {
      await this.get(db, id);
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
