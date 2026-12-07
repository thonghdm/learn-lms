import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Announcement, Prisma } from '@prisma/client';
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
const targetsOf = (a: {
  targetOrgUnitIds?: unknown;
  targetRoleIds?: unknown;
  targetUserIds?: unknown;
}) => ({
  orgUnitIds: a.targetOrgUnitIds,
  roleIds: a.targetRoleIds,
  userIds: a.targetUserIds,
});
@Injectable()
export class AnnouncementsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
    private readonly config: ConfigService,
  ) {}
  private async get(db: Db, id: string) {
    const item = await db.announcement.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Announcement not found');
    return item;
  }
  async list(query: AnnouncementsQueryDto) {
    const { page, pageSize, status, search } = query;
    const where: Prisma.AnnouncementWhereInput = {
      ...(status && status !== 'ALL' ? { status } : {}),
      ...(search?.trim()
        ? { title: { contains: search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [rows, total] = await this.db.$transaction([
      this.db.announcement.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.announcement.count({ where }),
    ]);
    const creators = await this.db.user.findMany({
      where: {
        id: { in: rows.flatMap((a) => (a.createdById ? [a.createdById] : [])) },
      },
      select: userSummary,
    });
    const items = await Promise.all(
      rows.map(async (a) => ({
        ...a,
        creator: creators.find((u) => u.id === a.createdById) ?? null,
        targets: await this.targets.labels(this.db, targetsOf(a)),
      })),
    );
    return { items, pagination: pagination(page, pageSize, total) };
  }
  create(actorId: string, dto: AnnouncementDto) {
    return this.rbac.mutate(async (db) => {
      const { publishNow, ...input } = dto;
      if (input.targetType === 'CUSTOM')
        await this.targets.validate(db, targetsOf(input));
      const item = await db.announcement.create({
        data: {
          ...input,
          title: input.title.trim(),
          contentHtml: sanitizeAnnouncementHtml(input.contentHtml),
          createdById: actorId,
        },
      });
      return publishNow ? this.publishInTransaction(db, item) : item;
    });
  }
  update(id: string, dto: UpdateAnnouncementDto) {
    return this.rbac.mutate(async (db) => {
      const old = await this.get(db, id);
      if (old.status === 'PUBLISHED')
        throw new ConflictException('Published announcement cannot be edited');
      const { publishNow, ...input } = dto;
      if ((input.targetType ?? old.targetType) === 'CUSTOM')
        await this.targets.validate(db, targetsOf({ ...old, ...input }));
      const item = await db.announcement.update({
        where: { id },
        data: {
          ...input,
          title: input.title?.trim(),
          contentHtml:
            input.contentHtml === undefined
              ? undefined
              : sanitizeAnnouncementHtml(input.contentHtml),
        },
      });
      return publishNow ? this.publishInTransaction(db, item) : item;
    });
  }
  publish(id: string) {
    return this.rbac.mutate(async (db) =>
      this.publishInTransaction(db, await this.get(db, id)),
    );
  }
  private async publishInTransaction(db: Db, item: Announcement) {
    if (item.status === 'PUBLISHED') return item;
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
        ...(matched ? { id: { in: matched.map((u) => u.id) } } : {}),
      },
      select: { id: true, email: true },
    });
    const settings = await db.notificationSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    if (users.length)
      await db.notification.createMany({
        data: users.map((user) => ({
          organizationId: 'default-academic',
          userId: user.id,
          recipient: user.email,
          kind: 'announcement',
          dedupeKey: 'announcement:' + item.id + ':' + user.id,
          subject: item.title,
          message: item.contentHtml
            .replace(/<[^>]*>/g, ' ')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>'),
          emailStatus:
            settings.announcementPublished &&
            this.config.get('EMAIL_ENABLED') === 'true'
              ? 'pending'
              : 'disabled',
        })),
        skipDuplicates: true,
      });
    return db.announcement.update({
      where: { id: item.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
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
