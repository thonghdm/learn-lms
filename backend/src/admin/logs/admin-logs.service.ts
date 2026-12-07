import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { pagination } from '../courses/course-builder.helpers';
import {
  academic,
  filterValue,
  reportCsv,
} from '../overview/report-data.service';
import { EmailLogsQueryDto } from './email-logs.dto';
@Injectable()
export class AdminLogsService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  private where(q: EmailLogsQueryDto): Prisma.NotificationWhereInput {
    const end = q.endDate ? new Date(q.endDate) : undefined;
    if (end && q.endDate!.length === 10) end.setUTCHours(23, 59, 59, 999);
    if (q.startDate && end && new Date(q.startDate) > end)
      throw new BadRequestException('Invalid date range');
    return {
      organizationId: academic,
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
  async list(q: EmailLogsQueryDto) {
    const where = this.where(q),
      { page, pageSize } = q;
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
      items,
      pagination: pagination(page, pageSize, total),
    };
  }
  async exportCsv(q: EmailLogsQueryDto) {
    const rows = await this.db.notification.findMany({
      where: this.where(q),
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
  retry(id: string) {
    return this.rbac.mutate(async (db) => {
      const row = await db.notification.findFirst({
        where: { id, organizationId: academic },
      });
      if (!row) throw new NotFoundException('Email log not found');
      if (!['failed', 'cancelled'].includes(row.emailStatus))
        throw new ConflictException(
          'Only failed or cancelled email can be retried',
        );
      const result = await db.notification.updateMany({
        where: {
          id,
          organizationId: academic,
          emailStatus: { in: ['failed', 'cancelled'] },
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
      return db.notification.findUniqueOrThrow({ where: { id } });
    });
  }
}
