import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditSource, AuditStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  Actor,
  Db,
  RbacService,
  hasPermission,
  roleInclude,
} from '../../rbac/rbac.service';
import { pagination } from '../courses/course-builder.helpers';
import {
  academic,
  filterValue,
  reportCsv,
} from '../overview/report-data.service';
import { EmailLogsQueryDto, RetryEmailLogDto } from './email-logs.dto';
import {
  DELIVERY_UNCERTAIN_MARKER,
  NotificationsService,
} from '../../organizations/notifications.service';
import { AuditService } from '../../audit/audit.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';

interface EmailLogScope {
  actor: Actor;
  isSystemAdmin: boolean;
  allowedUserIds: string[] | null;
}

@Injectable()
export class AdminLogsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private async resolveReadScope(
    db: Db,
    actorId: string,
  ): Promise<EmailLogScope> {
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
      return { actor, isSystemAdmin: true, allowedUserIds: null };
    }
    if (!actor.canAccessConsole || !hasPermission(actor, 'email_log', 'view')) {
      throw new ForbiddenException('Permission denied');
    }
    const unitIds = await managedOrgUnitIds(db, actorId);
    if (!unitIds.length) {
      throw new ForbiddenException('No managed units');
    }
    const learners = await db.user.findMany({
      where: {
        ...activeAcademicUser,
        orgUnitId: { in: unitIds },
      },
      select: { id: true },
    });
    return {
      actor,
      isSystemAdmin: false,
      allowedUserIds: learners.map((u) => u.id),
    };
  }

  private where(
    q: EmailLogsQueryDto,
    scope: EmailLogScope,
  ): Prisma.NotificationWhereInput {
    const end = q.endDate ? new Date(q.endDate) : undefined;
    if (end && q.endDate!.length === 10) end.setUTCHours(23, 59, 59, 999);
    if (q.startDate && end && new Date(q.startDate) > end)
      throw new BadRequestException('Invalid date range');
    return {
      organizationId: academic,
      ...(!scope.isSystemAdmin
        ? { userId: { in: scope.allowedUserIds ?? [] } }
        : {}),
      ...(q.startDate || end
        ? {
            createdAt: {
              gte: q.startDate ? new Date(q.startDate) : undefined,
              lte: end,
            },
          }
        : {}),
      ...(filterValue(q.kind) ? { kind: q.kind } : {}),
      ...(filterValue(q.status) ? { emailStatus: q.status } : {}),
      ...(filterValue(q.deliveryStatus)
        ? { deliveryStatus: q.deliveryStatus }
        : {}),
      ...(q.recipient?.trim()
        ? { recipient: { contains: q.recipient.trim(), mode: 'insensitive' } }
        : {}),
    };
  }

  async list(actorId: string, q: EmailLogsQueryDto) {
    const scope = await this.resolveReadScope(this.db, actorId);
    const where = this.where(q, scope);
    const { page, pageSize } = q;
    const [items, total, groups] = await this.db.$transaction([
      this.db.notification.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      this.db.notification.count({ where }),
      this.db.notification.groupBy({
        by: ['emailStatus', 'deliveryStatus'],
        where,
        _count: { _all: true },
      }),
    ]);
    const count = (key: 'emailStatus' | 'deliveryStatus', value: string) =>
      groups
        .filter((g) => g[key] === value)
        .reduce((n, g) => n + g._count._all, 0);
    return {
      summary: {
        sent: count('emailStatus', 'sent'),
        failed: count('emailStatus', 'failed'),
        delivered: count('deliveryStatus', 'delivered'),
        bounced: count('deliveryStatus', 'bounced'),
      },
      canRetry: scope.isSystemAdmin,
      emailEnabled: this.notifications.emailEnabled,
      items,
      pagination: pagination(page, pageSize, total),
    };
  }

  async exportCsv(actorId: string, q: EmailLogsQueryDto) {
    const scope = await this.resolveReadScope(this.db, actorId);
    const rows = await this.db.notification.findMany({
      where: this.where(q, scope),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
    return reportCsv(rows, [
      'id',
      'recipient',
      'subject',
      'kind',
      'emailStatus',
      'deliveryStatus',
      'smtpResponse',
      'createdAt',
    ]);
  }

  retry(actorId: string, id: string, dto?: RetryEmailLogDto) {
    return this.rbac.mutate(async (db) => {
      const actor = await db.user.findFirst({
        where: { id: actorId, ...activeAcademicUser },
        include: roleInclude,
      });
      if (
        !actor ||
        !actor.userRoles.some(({ role }) => role.isSystemAdmin)
      ) {
        throw new ForbiddenException('System Admin required to retry emails');
      }

      if (!this.notifications.emailEnabled) {
        throw new ConflictException('Email delivery is disabled');
      }

      await db.$queryRaw`SELECT "id" FROM "Notification" WHERE "id" = ${id} AND "organizationId" = ${academic} FOR UPDATE`;

      const row = await db.notification.findFirst({
        where: { id, organizationId: academic },
      });
      if (!row) throw new NotFoundException('Email log not found');
      if (row.emailStatus !== 'failed') {
        throw new ConflictException('Only failed email records can be retried');
      }
      if (
        row.lastError?.includes(DELIVERY_UNCERTAIN_MARKER) &&
        dto?.acknowledgeDuplicateRisk !== true
      ) {
        throw new ConflictException({
          code: 'DUPLICATE_EMAIL_RISK_ACK_REQUIRED',
          message:
            'Explicit duplicate-email risk acknowledgement is required for uncertain delivery records.',
        });
      }

      const eligible = await this.notifications.isEligibleForDelivery(db, row);
      if (!eligible) {
        throw new ConflictException(
          'Email record is no longer eligible for delivery',
        );
      }

      const result = await db.notification.updateMany({
        where: {
          id,
          organizationId: academic,
          emailStatus: 'failed',
          lockedAt: null,
        },
        data: {
          emailStatus: 'pending',
          attempts: 0,
          nextAttemptAt: new Date(),
          lockedAt: null,
          lastError: null,
          smtpResponse: null,
          deliveryStatus: null,
        },
      });
      if (!result.count) throw new ConflictException('Email state changed');

      await this.audit.recordInTransaction(db, {
        actorId,
        actorEmail: actor.email,
        action: 'EMAIL_LOG.RETRY',
        resourceType: 'Notification',
        resourceId: row.id,
        resourceName: row.subject,
        source: AuditSource.HTTP,
        status: AuditStatus.SUCCESS,
        metadataJson: {
          previousStatus: row.emailStatus,
          previousAttempts: row.attempts,
          previousLastError: row.lastError,
          acknowledgedDuplicateRisk: Boolean(dto?.acknowledgeDuplicateRisk),
        },
      });

      return db.notification.findUniqueOrThrow({ where: { id } });
    });
  }
}
