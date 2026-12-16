import {
  BadRequestException,
  Injectable,
  Logger,
  PayloadTooLargeException,
} from '@nestjs/common';
import { AuditSource, AuditStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { csvCell } from '../organizations/training-policy';
import {
  sanitizeAuditErrorMessage,
  sanitizeAuditMetadata,
} from './audit-sanitize';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';

export interface AuditRecordInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  resourceName?: string | null;
  source?: AuditSource;
  httpMethod?: string | null;
  path?: string | null;
  ipAddress?: string | null;
  status?: AuditStatus;
  errorMessage?: string | null;
  metadataJson?: Prisma.InputJsonValue;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const AUDIT_CSV_MAX_ROWS = 5000;

export function extractClientIp(req: {
  headers?: Record<string, string | string[] | undefined>;
  ip?: string;
  socket?: { remoteAddress?: string };
  isTrustedInternalProxy?: boolean;
}): string | null {
  const trustProxy =
    process.env.TRUST_PROXY === 'true' || req.isTrustedInternalProxy === true;
  const forwarded = trustProxy ? req.headers?.['x-forwarded-for'] : undefined;
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === 'string'
      ? forwarded.split(',')[0]
      : req.ip || req.socket?.remoteAddress || null;
  if (!raw) return null;
  return raw.trim().replace(/^::ffff:/, '');
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditRecordInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorId: input.actorId || null,
          actorEmail: input.actorEmail || null,
          action: input.action,
          resourceType: input.resourceType,
          resourceId: input.resourceId || null,
          resourceName: input.resourceName || null,
          source: input.source ?? AuditSource.HTTP,
          httpMethod: input.httpMethod || null,
          path: input.path || null,
          ipAddress: input.ipAddress || null,
          status: input.status ?? AuditStatus.SUCCESS,
          errorMessage: sanitizeAuditErrorMessage(input.errorMessage),
          metadataJson: sanitizeAuditMetadata(input.metadataJson),
        },
      });
    } catch (error) {
      this.logger.warn(
        `Failed to persist audit log (${input.action}): ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async recordInTransaction(
    db: Prisma.TransactionClient,
    input: AuditRecordInput,
  ): Promise<void> {
    await db.auditLog.create({
      data: {
        actorId: input.actorId || null,
        actorEmail: input.actorEmail || null,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId || null,
        resourceName: input.resourceName || null,
        source: input.source ?? AuditSource.HTTP,
        httpMethod: input.httpMethod || null,
        path: input.path || null,
        ipAddress: input.ipAddress || null,
        status: input.status ?? AuditStatus.SUCCESS,
        errorMessage: sanitizeAuditErrorMessage(input.errorMessage),
        metadataJson: sanitizeAuditMetadata(input.metadataJson),
      },
    });
  }

  private buildWhere(query: AuditLogsQueryDto): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    const createdAt: Prisma.DateTimeFilter = {};

    if (query.startDate) {
      const start = new Date(query.startDate);
      if (Number.isNaN(start.getTime())) {
        throw new BadRequestException('Invalid startDate');
      }
      createdAt.gte = start;
    } else if (query.search) {
      createdAt.gte = new Date(Date.now() - SEVEN_DAYS_MS);
    }

    if (query.endDate) {
      const end = new Date(query.endDate);
      if (Number.isNaN(end.getTime())) {
        throw new BadRequestException('Invalid endDate');
      }
      if (query.endDate.length <= 10) {
        end.setUTCHours(23, 59, 59, 999);
      }
      createdAt.lte = end;
    }

    if (
      query.startDate &&
      createdAt.gte instanceof Date &&
      createdAt.lte instanceof Date &&
      createdAt.gte > createdAt.lte
    ) {
      throw new BadRequestException('Invalid date range');
    }

    if (createdAt.gte || createdAt.lte) {
      where.createdAt = createdAt;
    }

    if (query.action && query.action !== 'ALL') {
      where.action = query.action;
    }
    if (query.status && query.status !== 'ALL') {
      where.status = query.status;
    }
    if (query.source && query.source !== 'ALL') {
      where.source = query.source;
    }
    if (query.actorEmail) {
      where.actorEmail = { contains: query.actorEmail, mode: 'insensitive' };
    }
    if (query.resourceType) {
      where.resourceType = {
        contains: query.resourceType,
        mode: 'insensitive',
      };
    }
    if (query.resourceName) {
      where.resourceName = {
        contains: query.resourceName,
        mode: 'insensitive',
      };
    }
    if (query.search) {
      where.OR = [
        { actorEmail: { contains: query.search, mode: 'insensitive' } },
        { resourceName: { contains: query.search, mode: 'insensitive' } },
        { resourceType: { contains: query.search, mode: 'insensitive' } },
        { action: { contains: query.search, mode: 'insensitive' } },
        { errorMessage: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    return where;
  }

  async query(query: AuditLogsQueryDto = {}) {
    const where = this.buildWhere(query);
    const page = Math.max(1, query.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 20));
    const skip = (page - 1) * pageSize;

    const [total, items, actions] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: pageSize,
      }),
      this.prisma.auditLog.findMany({
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
        take: 100,
      }),
    ]);

    return {
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      distinctActions: actions.map((row) => row.action),
    };
  }

  async exportCsv(query: AuditLogsQueryDto = {}): Promise<string> {
    const where = this.buildWhere(query);
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: AUDIT_CSV_MAX_ROWS + 1,
    });
    if (rows.length > AUDIT_CSV_MAX_ROWS) {
      throw new PayloadTooLargeException(
        `CSV export exceeds the ${AUDIT_CSV_MAX_ROWS.toLocaleString()} row limit. Narrow the filters and try again.`,
      );
    }

    const header = [
      'Time',
      'Actor',
      'Action',
      'Resource Type',
      'Resource ID',
      'Resource Name',
      'Source',
      'IP',
      'Status',
      'Error',
    ];
    const lines = [
      header.map(csvCell).join(','),
      ...rows.map((r) =>
        [
          r.createdAt.toISOString(),
          r.actorEmail || '',
          r.action,
          r.resourceType,
          r.resourceId || '',
          r.resourceName || '',
          r.source,
          r.ipAddress || '',
          r.status,
          r.errorMessage || '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ];

    return `\uFEFF${lines.join('\r\n')}`;
  }
}
