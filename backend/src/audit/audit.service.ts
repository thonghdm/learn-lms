import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  PayloadTooLargeException,
} from '@nestjs/common';
import { AuditScope, AuditSource, AuditStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { csvCell } from '../organizations/training-policy';
import {
  BUSINESS_TIMEZONE,
  formatBusinessDateTime,
  parseBusinessDateRange,
} from '../common/business-timezone';
import { roleInclude } from '../rbac/rbac.service';
import { activeAcademicUser } from '../team-center/team-scope.service';
import {
  sanitizeAuditErrorMessage,
  sanitizeAuditMetadata,
} from './audit-sanitize';
import { AuditLogsQueryDto } from './dto/audit-logs-query.dto';

export const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export type AuditViewerScope =
  | { kind: 'SYSTEM_ADMIN' }
  | { kind: 'ACADEMIC'; organizationId: string }
  | { kind: 'ORG'; organizationId: string };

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
  auditScope?: AuditScope | null;
  organizationId?: string | null;
  errorMessage?: string | null;
  metadataJson?: Prisma.InputJsonValue;
}

export function resolveAuditClassification(input: {
  auditScope?: AuditScope | null;
  organizationId?: string | null;
}): { auditScope: AuditScope | null; organizationId: string | null } {
  if (input.auditScope === AuditScope.PLATFORM) {
    return { auditScope: AuditScope.PLATFORM, organizationId: null };
  }
  if (input.auditScope === AuditScope.ACADEMIC) {
    return {
      auditScope: AuditScope.ACADEMIC,
      organizationId: input.organizationId ?? ACADEMIC_ORGANIZATION_ID,
    };
  }
  if (input.auditScope === AuditScope.ORG) {
    if (input.organizationId === ACADEMIC_ORGANIZATION_ID) {
      return {
        auditScope: AuditScope.ACADEMIC,
        organizationId: ACADEMIC_ORGANIZATION_ID,
      };
    }
    return {
      auditScope: AuditScope.ORG,
      organizationId: input.organizationId ?? null,
    };
  }
  if (input.organizationId === ACADEMIC_ORGANIZATION_ID) {
    return {
      auditScope: AuditScope.ACADEMIC,
      organizationId: ACADEMIC_ORGANIZATION_ID,
    };
  }
  if (input.organizationId) {
    return {
      auditScope: AuditScope.ORG,
      organizationId: input.organizationId,
    };
  }
  return { auditScope: null, organizationId: null };
}

export function buildAuditScopeWhere(
  scope: AuditViewerScope,
): Prisma.AuditLogWhereInput {
  if (scope.kind === 'SYSTEM_ADMIN') return {};
  if (scope.kind === 'ACADEMIC') {
    return {
      auditScope: AuditScope.ACADEMIC,
      organizationId: scope.organizationId,
    };
  }
  return {
    auditScope: AuditScope.ORG,
    organizationId: scope.organizationId,
  };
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
    const classification = resolveAuditClassification(input);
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
          auditScope: classification.auditScope,
          organizationId: classification.organizationId,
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
    const classification = resolveAuditClassification(input);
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
        auditScope: classification.auditScope,
        organizationId: classification.organizationId,
        errorMessage: sanitizeAuditErrorMessage(input.errorMessage),
        metadataJson: sanitizeAuditMetadata(input.metadataJson),
      },
    });
  }

  async resolveAuditViewerScope(actorId: string): Promise<AuditViewerScope> {
    const actor = await this.prisma.user.findFirst({
      where: { id: actorId, ...activeAcademicUser },
      include: roleInclude,
    });
    if (!actor) {
      throw new ForbiddenException('Permission denied');
    }
    if (actor.userRoles.some(({ role }) => role.isSystemAdmin)) {
      return { kind: 'SYSTEM_ADMIN' };
    }
    if (
      actor.canAccessConsole &&
      actor.userRoles.some(
        ({ role }) => role.permissions?.['audit_log']?.['view'] === true,
      )
    ) {
      return { kind: 'ACADEMIC', organizationId: ACADEMIC_ORGANIZATION_ID };
    }
    throw new ForbiddenException('Permission denied');
  }

  private sanitizeRow<
    T extends { errorMessage: string | null; metadataJson?: Prisma.JsonValue | null },
  >(row: T): T {
    return {
      ...row,
      errorMessage: sanitizeAuditErrorMessage(row.errorMessage),
      ...(row.metadataJson !== undefined
        ? {
            metadataJson:
              row.metadataJson === null
                ? null
                : (sanitizeAuditMetadata(row.metadataJson) as Prisma.JsonValue),
          }
        : {}),
    };
  }

  private buildWhere(query: AuditLogsQueryDto): Prisma.AuditLogWhereInput {
    const where: Prisma.AuditLogWhereInput = {};
    const createdAt: Prisma.DateTimeFilter = {};
    const range = parseBusinessDateRange(query.startDate, query.endDate);

    if (range.gte) {
      createdAt.gte = range.gte;
    } else if (query.search) {
      createdAt.gte = new Date(Date.now() - SEVEN_DAYS_MS);
    }

    if (range.lt) {
      createdAt.lt = range.lt;
    } else if (range.lte) {
      createdAt.lte = range.lte;
    }

    if (createdAt.gte || createdAt.lt || createdAt.lte) {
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

  async query(actorId: string, query: AuditLogsQueryDto = {}) {
    const viewerScope = await this.resolveAuditViewerScope(actorId);
    const scopeWhere = buildAuditScopeWhere(viewerScope);
    const filterWhere = this.buildWhere(query);
    const where: Prisma.AuditLogWhereInput = Object.keys(scopeWhere).length
      ? { AND: [scopeWhere, filterWhere] }
      : filterWhere;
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
        where: scopeWhere,
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
        take: 100,
      }),
    ]);

    return {
      items: items.map((row) => this.sanitizeRow(row)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      distinctActions: actions.map((row) => row.action),
    };
  }

  async exportCsv(
    actorId: string,
    query: AuditLogsQueryDto = {},
  ): Promise<string> {
    const viewerScope = await this.resolveAuditViewerScope(actorId);
    const scopeWhere = buildAuditScopeWhere(viewerScope);
    const filterWhere = this.buildWhere(query);
    const where: Prisma.AuditLogWhereInput = Object.keys(scopeWhere).length
      ? { AND: [scopeWhere, filterWhere] }
      : filterWhere;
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
      `Business Time (${BUSINESS_TIMEZONE})`,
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
          formatBusinessDateTime(r.createdAt),
          r.actorEmail || '',
          r.action,
          r.resourceType,
          r.resourceId || '',
          r.resourceName || '',
          r.source,
          r.ipAddress || '',
          r.status,
          sanitizeAuditErrorMessage(r.errorMessage) || '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ];

    return `\uFEFF${lines.join('\r\n')}`;
  }
}
