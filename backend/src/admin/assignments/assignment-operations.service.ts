import { createHash, randomBytes } from 'crypto';
import { hostname } from 'os';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentOperation,
  AssignmentOperationItemStatus,
  AssignmentOperationStatus,
  AssignmentReconciliationRequest,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  Db,
  hasPermission,
  RbacService,
  SessionActor,
} from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import { academicRules } from '../../enrollments/mandatory-course';
import {
  CreateDeadlineReconcileOperationDto,
  OperationItemsQueryDto,
} from './assignment-operations.dto';
import { EnrollmentTargetsService } from './enrollment-targets.service';

export const ACTIVE_OPERATION_STATUSES: AssignmentOperationStatus[] = [
  'PENDING',
  'READY',
  'PROCESSING',
  'RETRY_PENDING',
  'NEEDS_REVIEW',
];

export const TERMINAL_OPERATION_STATUSES: AssignmentOperationStatus[] = [
  'COMPLETED',
  'FAILED',
  'CANCELLED',
];

const OPERATION_LEASE_MS = 30_000;
const RECONCILIATION_LEASE_MS = 30_000;
const DEFAULT_BATCH_SIZE = 1_000;
const MAX_BACKOFF_MS = 15 * 60 * 1000;

export interface EnqueueReconciliationInput {
  userId: string;
  triggerType: string;
  triggerSource?: string;
  triggerRefId?: string | null;
  eventTimestamp?: Date;
}

export interface BatchProcessResult {
  operationId: string;
  status: AssignmentOperationStatus;
  processedItems: number;
  appliedItems: number;
  skippedItems: number;
  fenced: boolean;
  needsReview: boolean;
  completed: boolean;
}

export interface BatchExecutionHooks {
  beforeEffects?: (
    op: AssignmentOperation,
    itemIds: string[],
  ) => Promise<void> | void;
  afterCommit?: (
    op: AssignmentOperation,
    result: BatchProcessResult,
  ) => Promise<void> | void;
}

@Injectable()
export class AssignmentOperationsService {
  private readonly logger = new Logger(AssignmentOperationsService.name);
  readonly workerId = `${hostname()}-${process.pid}-${randomBytes(4).toString('hex')}`;

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
    private readonly targets: EnrollmentTargetsService,
  ) {}

  private hashPayload(payload: Record<string, unknown>): string {
    return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  }

  private backoffMs(attempts: number): number {
    return Math.min(2_000 * 2 ** Math.max(0, attempts - 1), MAX_BACKOFF_MS);
  }

  private isTransientDbError(error: unknown): boolean {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const pgCode = String(error.meta?.code ?? '');
      return (
        error.code === 'P2034' ||
        error.code === 'P1008' ||
        pgCode === '55P03' ||
        pgCode === '40P01' ||
        pgCode === '40001' ||
        pgCode === '57014'
      );
    }
    if (
      error instanceof Error &&
      /deadlock|lock timeout|could not obtain lock|connection/i.test(
        error.message,
      )
    ) {
      return true;
    }
    return false;
  }

  async assertNoActiveRuleOperation(db: Db, ruleId: string): Promise<void> {
    const active = await db.assignmentOperation.findFirst({
      where: {
        organizationId: academic,
        ruleId,
        status: { in: ACTIVE_OPERATION_STATUSES },
      },
      select: { id: true, status: true, type: true },
    });
    if (active) {
      throw new ConflictException({
        code: 'ASSIGNMENT_OPERATION_ACTIVE',
        message:
          'An active durable operation is already reserving this assignment rule.',
        operationId: active.id,
        operationStatus: active.status,
      });
    }
  }

  async createDeadlineReconcileOperation(
    actor: SessionActor,
    ruleId: string,
    dto: CreateDeadlineReconcileOperationDto,
  ) {
    const normalizedNote =
      dto.note === undefined ? undefined : dto.note?.trim() || null;
    const normalizedDueAt = dto.dueAt
      ? new Date(dto.dueAt).toISOString()
      : null;
    const payloadHash = this.hashPayload({
      type: 'DEADLINE_RECONCILE',
      ruleId,
      expectedRevision: dto.expectedRevision,
      dueAt: normalizedDueAt,
      note: normalizedNote === undefined ? null : normalizedNote,
    });

    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'update',
      async (db) => {
        if (dto.idempotencyKey) {
          const existing = await db.assignmentOperation.findFirst({
            where: {
              organizationId: academic,
              actorId: actor.id,
              idempotencyKey: dto.idempotencyKey,
            },
          });
          if (existing) {
            if (existing.payloadHash !== payloadHash) {
              throw new ConflictException({
                code: 'IDEMPOTENCY_KEY_CONFLICT',
                message:
                  'Idempotency key was already used with a different payload.',
              });
            }
            return this.formatOperation(db, existing);
          }
        }

        const rule = await db.courseAssignmentRule.findFirst({
          where: { id: ruleId, ...academicRules },
          include: {
            program: {
              select: {
                courses: {
                  where: { course: { organizationId: academic } },
                  select: { courseId: true },
                },
              },
            },
          },
        });
        if (!rule) {
          throw new NotFoundException('Assignment rule not found');
        }
        if (rule.policy !== 'AUTO_ENROLL') {
          throw new BadRequestException({
            code: 'UNSUPPORTED_POLICY_FOR_OPERATION',
            message:
              'DEADLINE_RECONCILE is only supported for AUTO_ENROLL rules.',
          });
        }

        await this.assertNoActiveRuleOperation(db, ruleId);

        const nextNote =
          normalizedNote === undefined ? rule.note : normalizedNote;
        const nextDueAt = dto.dueAt ? new Date(dto.dueAt) : null;

        const sameIds = (a: unknown, b: unknown) => {
          const left = Array.isArray(a)
            ? a.filter((v): v is string => typeof v === 'string')
            : [];
          const right = Array.isArray(b)
            ? b.filter((v): v is string => typeof v === 'string')
            : [];
          return (
            left.length === right.length &&
            right.every((item) => left.includes(item))
          );
        };
        const duplicates = await db.courseAssignmentRule.findMany({
          where: {
            id: { not: ruleId },
            courseId: rule.courseId,
            programId: rule.programId,
            targetType: rule.targetType,
            policy: rule.policy,
            dueAt: nextDueAt,
            AND: [
              academicRules,
              nextNote
                ? { note: nextNote }
                : { OR: [{ note: null }, { note: '' }] },
            ],
          },
          select: { orgUnitIds: true, roleIds: true, userIds: true },
        });
        if (
          duplicates.some(
            (candidate) =>
              sameIds(candidate.orgUnitIds, rule.orgUnitIds) &&
              sameIds(candidate.roleIds, rule.roleIds) &&
              sameIds(candidate.userIds, rule.userIds),
          )
        ) {
          throw new ConflictException('Assignment already exists');
        }

        const updated = await db.courseAssignmentRule.updateMany({
          where: { id: ruleId, revision: dto.expectedRevision },
          data: {
            note: nextNote,
            dueAt: nextDueAt,
            revision: { increment: 1 },
          },
        });
        if (updated.count === 0) {
          throw new ConflictException({
            code: 'ASSIGNMENT_REVISION_CONFLICT',
            message:
              'Assignment rule was modified by another administrator. Reload and try again.',
          });
        }

        const courseIds = rule.courseId
          ? [rule.courseId]
          : (rule.program?.courses.map((c) => c.courseId) ?? []);
        const appliedRevision = dto.expectedRevision + 1;

        const created = await db.assignmentOperation.create({
          data: {
            organizationId: academic,
            type: 'DEADLINE_RECONCILE',
            source: 'ADMIN',
            ruleId: rule.id,
            ruleRevision: dto.expectedRevision,
            appliedRevision,
            actorId: actor.id,
            idempotencyKey: dto.idempotencyKey ?? null,
            payloadHash,
            proposedConfig: {
              dueAt: nextDueAt?.toISOString() ?? null,
              note: nextNote,
              expectedRevision: dto.expectedRevision,
              courseIds,
            },
            beforeState: {
              dueAt: rule.dueAt?.toISOString() ?? null,
              note: rule.note,
              revision: rule.revision,
            },
            status: 'PENDING',
          },
        });

        if (courseIds.length > 0) {
          await db.$executeRaw`
            INSERT INTO "AssignmentOperationItem" (
              "id",
              "operationId",
              "organizationId",
              "userId",
              "courseId",
              "enrollmentId",
              "status",
              "previousDueAt",
              "createdAt",
              "updatedAt"
            )
            SELECT
              gen_random_uuid()::text,
              ${created.id},
              ${academic},
              e."userId",
              e."courseId",
              e."id",
              'PENDING'::"AssignmentOperationItemStatus",
              e."dueAt",
              timezone('UTC', CURRENT_TIMESTAMP),
              timezone('UTC', CURRENT_TIMESTAMP)
            FROM "Enrollment" e
            INNER JOIN "Course" c ON c."id" = e."courseId"
            WHERE e."courseId" = ANY(${courseIds}::text[])
              AND e."status" = 'ACTIVE'
              AND c."organizationId" = ${academic}
            ORDER BY e."userId" ASC, e."courseId" ASC
            ON CONFLICT ("operationId", "userId", "courseId") DO NOTHING
          `;
        }

        const totalItems = await db.assignmentOperationItem.count({
          where: { operationId: created.id },
        });

        const sealed = await db.assignmentOperation.update({
          where: { id: created.id },
          data: {
            manifestSealed: true,
            totalItems,
            status: totalItems === 0 ? 'COMPLETED' : 'READY',
            completedAt: totalItems === 0 ? new Date() : null,
          },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: sealed.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.CREATE',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: sealed.id,
              type: sealed.type,
              ruleId: sealed.ruleId,
              ruleRevision: dto.expectedRevision,
              appliedRevision,
              totalItems,
              status: sealed.status,
            },
          },
        });

        return this.formatOperation(db, sealed);
      },
    );
  }

  async getOperation(id: string) {
    const operation = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
    });
    if (!operation) {
      throw new NotFoundException('Assignment operation not found');
    }
    return this.formatOperation(this.db, operation);
  }

  async listOperationItems(id: string, query: OperationItemsQueryDto) {
    const operation = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
      select: { id: true },
    });
    if (!operation) {
      throw new NotFoundException('Assignment operation not found');
    }
    const { page = 1, pageSize = 20, status } = query;
    const where: Prisma.AssignmentOperationItemWhereInput = {
      operationId: id,
      organizationId: academic,
      ...(status ? { status } : {}),
    };
    const [items, total] = await this.db.$transaction([
      this.db.assignmentOperationItem.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          userId: true,
          courseId: true,
          enrollmentId: true,
          status: true,
          reasonCode: true,
          attempts: true,
          previousDueAt: true,
          nextDueAt: true,
          errorCode: true,
          errorMessage: true,
          processedAt: true,
        },
      }),
      this.db.assignmentOperationItem.count({ where }),
    ]);
    return {
      items,
      pagination: pagination(page, pageSize, total),
    };
  }

  async retryOperation(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'update',
      async (db) => {
        const rows = await db.$queryRaw<AssignmentOperation[]>`
          SELECT * FROM "AssignmentOperation"
          WHERE "id" = ${id} AND "organizationId" = ${academic}
          FOR UPDATE
        `;
        const op = rows[0];
        if (!op) throw new NotFoundException('Assignment operation not found');
        if (TERMINAL_OPERATION_STATUSES.includes(op.status)) {
          throw new ConflictException({
            code: 'OPERATION_TERMINAL',
            message: 'Terminal operations cannot be retried.',
          });
        }
        if (
          op.status === 'PROCESSING' &&
          op.leaseExpiresAt &&
          op.leaseExpiresAt.getTime() > Date.now()
        ) {
          throw new ConflictException({
            code: 'OPERATION_IN_PROGRESS',
            message: 'Operation currently holds an active lease.',
          });
        }

        if (!op.ruleId) {
          throw new ConflictException({
            code: 'RULE_DELETED',
            message: 'Referenced assignment rule no longer exists.',
          });
        }
        const rule = await db.courseAssignmentRule.findFirst({
          where: { id: op.ruleId, ...academicRules },
          select: { id: true, revision: true },
        });
        if (!rule) {
          throw new ConflictException({
            code: 'RULE_DELETED',
            message: 'Referenced assignment rule no longer exists.',
          });
        }
        if (
          op.appliedRevision !== null &&
          rule.revision !== op.appliedRevision
        ) {
          throw new ConflictException({
            code: 'ASSIGNMENT_REVISION_CONFLICT',
            message:
              'Assignment rule revision changed after operation creation.',
          });
        }

        await db.assignmentOperationItem.updateMany({
          where: {
            operationId: op.id,
            status: { in: ['FAILED', 'RETRY_PENDING', 'PROCESSING'] },
          },
          data: {
            status: 'PENDING',
            nextRetryAt: null,
            errorCode: null,
            errorMessage: null,
          },
        });

        const counts = await this.recomputeCounts(db, op.id);
        const updated = await db.assignmentOperation.update({
          where: { id: op.id },
          data: {
            status: 'READY',
            nextRetryAt: null,
            leaseOwner: null,
            leaseExpiresAt: null,
            failureCode: null,
            failureMessage: null,
            failureDetails: Prisma.JsonNull,
            appliedCount: counts.applied,
            retainedCount: counts.retained,
            protectedCount: counts.protected,
            skippedCount: counts.skipped,
            failedCount: counts.failed,
          },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: updated.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.RETRY',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: updated.id,
              previousStatus: op.status,
              nextStatus: updated.status,
            },
          },
        });

        return this.formatOperation(db, updated);
      },
    );
  }

  async cancelOperation(actor: SessionActor, id: string) {
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'update',
      async (db) => {
        const rows = await db.$queryRaw<AssignmentOperation[]>`
          SELECT * FROM "AssignmentOperation"
          WHERE "id" = ${id} AND "organizationId" = ${academic}
          FOR UPDATE
        `;
        const op = rows[0];
        if (!op) throw new NotFoundException('Assignment operation not found');
        if (TERMINAL_OPERATION_STATUSES.includes(op.status)) {
          throw new ConflictException({
            code: 'OPERATION_TERMINAL',
            message: 'Operation is already in a terminal state.',
          });
        }
        const effectedCount = await db.assignmentOperationItem.count({
          where: {
            operationId: op.id,
            status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
          },
        });
        if (
          op.status === 'PROCESSING' ||
          op.appliedCount > 0 ||
          effectedCount > 0
        ) {
          throw new ConflictException({
            code: 'OPERATION_CANNOT_CANCEL_AFTER_EFFECTS',
            message:
              'Cannot cancel operation after processing or item effects have begun.',
          });
        }

        if (op.ruleId && op.beforeState && typeof op.beforeState === 'object') {
          const before = op.beforeState as {
            dueAt?: string | null;
            note?: string | null;
            revision?: number;
          };
          if (op.appliedRevision !== null) {
            await db.courseAssignmentRule.updateMany({
              where: { id: op.ruleId, revision: op.appliedRevision },
              data: {
                dueAt: before.dueAt ? new Date(before.dueAt) : null,
                note: before.note ?? null,
                revision: { increment: 1 },
              },
            });
          }
        }

        const cancelled = await db.assignmentOperation.update({
          where: { id: op.id },
          data: {
            status: 'CANCELLED',
            leaseOwner: null,
            leaseExpiresAt: null,
            completedAt: new Date(),
          },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: cancelled.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.CANCEL',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: cancelled.id,
              previousStatus: op.status,
              ruleId: cancelled.ruleId,
            },
          },
        });

        return this.formatOperation(db, cancelled);
      },
    );
  }

  private async recomputeCounts(db: Db, operationId: string) {
    const grouped = await db.assignmentOperationItem.groupBy({
      by: ['status'],
      where: { operationId },
      _count: { _all: true },
    });
    const byStatus = new Map<AssignmentOperationItemStatus, number>();
    for (const row of grouped) {
      byStatus.set(row.status, row._count._all);
    }
    return {
      pending: byStatus.get('PENDING') ?? 0,
      processing: byStatus.get('PROCESSING') ?? 0,
      retrying: byStatus.get('RETRY_PENDING') ?? 0,
      applied: byStatus.get('APPLIED') ?? 0,
      retained: byStatus.get('RETAINED') ?? 0,
      protected: byStatus.get('PROTECTED') ?? 0,
      skipped: byStatus.get('SKIPPED') ?? 0,
      failed: byStatus.get('FAILED') ?? 0,
    };
  }

  private async formatOperation(db: Db, op: AssignmentOperation) {
    const counts = await this.recomputeCounts(db, op.id);
    const resolvedCount =
      counts.applied + counts.retained + counts.protected + counts.skipped;
    return {
      id: op.id,
      organizationId: op.organizationId,
      type: op.type,
      source: op.source,
      ruleId: op.ruleId,
      ruleRevision: op.ruleRevision,
      appliedRevision: op.appliedRevision,
      actorId: op.actorId,
      status: op.status,
      manifestSealed: op.manifestSealed,
      totalItems: op.totalItems,
      progress: {
        totalItems: op.totalItems,
        resolvedItems: resolvedCount,
        pending: counts.pending,
        processing: counts.processing,
        retrying: counts.retrying,
        applied: counts.applied,
        retained: counts.retained,
        protected: counts.protected,
        skipped: counts.skipped,
        failed: counts.failed,
      },
      attempts: op.attempts,
      maxAttempts: op.maxAttempts,
      fenceToken: op.fenceToken,
      leaseOwner: op.leaseOwner,
      leaseExpiresAt: op.leaseExpiresAt,
      failureCode: op.failureCode,
      failureMessage: op.failureMessage,
      startedAt: op.startedAt,
      completedAt: op.completedAt,
      createdAt: op.createdAt,
      updatedAt: op.updatedAt,
    };
  }

  async claimNextOperation(
    workerId = this.workerId,
    leaseMs = OPERATION_LEASE_MS,
  ): Promise<AssignmentOperation | null> {
    const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;
    const rows = await this.db.$queryRaw<AssignmentOperation[]>`
      WITH candidate AS (
        SELECT "id"
        FROM "AssignmentOperation"
        WHERE "organizationId" = ${academic}
          AND (
            "status" = 'READY'::"AssignmentOperationStatus"
            OR (
              "status" = 'RETRY_PENDING'::"AssignmentOperationStatus"
              AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= timezone('UTC', CURRENT_TIMESTAMP))
            )
            OR (
              "status" = 'PROCESSING'::"AssignmentOperationStatus"
              AND "leaseExpiresAt" <= timezone('UTC', CURRENT_TIMESTAMP)
            )
          )
        ORDER BY "createdAt" ASC, "id" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      UPDATE "AssignmentOperation" op
      SET
        "status" = 'PROCESSING'::"AssignmentOperationStatus",
        "leaseOwner" = ${workerId},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
        "fenceToken" = op."fenceToken" + 1,
        "attempts" = op."attempts" + 1,
        "startedAt" = COALESCE(op."startedAt", timezone('UTC', CURRENT_TIMESTAMP)),
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      FROM candidate
      WHERE op."id" = candidate."id"
      RETURNING op.*
    `;
    return rows[0] ?? null;
  }

  async processOperationBatch(
    claimed: AssignmentOperation,
    options?: {
      workerId?: string;
      leaseMs?: number;
      batchSize?: number;
      hooks?: BatchExecutionHooks;
    },
  ): Promise<BatchProcessResult> {
    const workerId = options?.workerId ?? this.workerId;
    const leaseMs = options?.leaseMs ?? OPERATION_LEASE_MS;
    const batchSize = options?.batchSize ?? DEFAULT_BATCH_SIZE;
    const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;

    let result: BatchProcessResult;
    try {
      result = await this.db.$transaction(
        async (tx) => {
          const lockedRows = await tx.$queryRaw<AssignmentOperation[]>`
            SELECT * FROM "AssignmentOperation"
            WHERE "id" = ${claimed.id}
            FOR UPDATE
          `;
          const op = lockedRows[0];
          if (
            !op ||
            op.status !== 'PROCESSING' ||
            op.leaseOwner !== workerId ||
            op.fenceToken !== claimed.fenceToken ||
            !op.leaseExpiresAt ||
            op.leaseExpiresAt.getTime() <= Date.now()
          ) {
            return {
              operationId: claimed.id,
              status: op?.status ?? claimed.status,
              processedItems: 0,
              appliedItems: 0,
              skippedItems: 0,
              fenced: true,
              needsReview: false,
              completed: false,
            };
          }

          const pauseForReview = async (code: string, message: string) => {
            await tx.assignmentOperation.updateMany({
              where: {
                id: op.id,
                leaseOwner: workerId,
                fenceToken: op.fenceToken,
                status: 'PROCESSING',
              },
              data: {
                status: 'NEEDS_REVIEW',
                failureCode: code,
                failureMessage: message,
                leaseOwner: null,
                leaseExpiresAt: null,
              },
            });
            await tx.auditLog.create({
              data: {
                actorId: null,
                resourceId: op.id,
                resourceType: 'AssignmentOperation',
                action: 'COURSE_ASSIGNMENT_OPERATION.NEEDS_REVIEW',
                source: 'SYSTEM',
                auditScope: 'ACADEMIC',
                organizationId: academic,
                metadataJson: {
                  operationId: op.id,
                  failureCode: code,
                  failureMessage: message,
                  fenceToken: op.fenceToken,
                },
              },
            });
            return {
              operationId: op.id,
              status: 'NEEDS_REVIEW' as AssignmentOperationStatus,
              processedItems: 0,
              appliedItems: 0,
              skippedItems: 0,
              fenced: false,
              needsReview: true,
              completed: false,
            };
          };

          if (!op.ruleId) {
            return pauseForReview(
              'RULE_DELETED',
              'Referenced assignment rule was deleted.',
            );
          }
          const rule = await tx.courseAssignmentRule.findFirst({
            where: { id: op.ruleId, ...academicRules },
            select: { id: true, revision: true },
          });
          if (!rule) {
            return pauseForReview(
              'RULE_DELETED',
              'Referenced assignment rule was deleted.',
            );
          }
          if (
            op.appliedRevision !== null &&
            rule.revision !== op.appliedRevision
          ) {
            return pauseForReview(
              'REVISION_DRIFT',
              `Rule revision ${rule.revision} diverged from operation revision ${op.appliedRevision}.`,
            );
          }

          if (op.source === 'ADMIN') {
            if (!op.actorId) {
              return pauseForReview(
                'ACTOR_MISSING',
                'Admin operation has no actor.',
              );
            }
            const actorUser = await tx.user.findFirst({
              where: {
                id: op.actorId,
                active: true,
                memberships: {
                  some: { organizationId: academic, active: true },
                },
              },
              include: {
                userRoles: { include: { role: true } },
              },
            });
            if (
              !actorUser ||
              !hasPermission(actorUser, 'course_assignment', 'update')
            ) {
              return pauseForReview(
                'ACTOR_PERMISSION_REVOKED',
                'Operation actor is inactive, lacks academic membership, or lost course_assignment:update.',
              );
            }
          }

          const batchItems = await tx.$queryRaw<
            Array<{
              id: string;
              userId: string;
              courseId: string;
              enrollmentId: string | null;
            }>
          >`
            SELECT "id", "userId", "courseId", "enrollmentId"
            FROM "AssignmentOperationItem"
            WHERE "operationId" = ${op.id}
              AND (
                "status" = 'PENDING'::"AssignmentOperationItemStatus"
                OR (
                  "status" = 'RETRY_PENDING'::"AssignmentOperationItemStatus"
                  AND ("nextRetryAt" IS NULL OR "nextRetryAt" <= timezone('UTC', CURRENT_TIMESTAMP))
                )
              )
            ORDER BY "userId" ASC, "courseId" ASC, "id" ASC
            LIMIT ${batchSize}
            FOR UPDATE SKIP LOCKED
          `;

          if (batchItems.length === 0) {
            const counts = await this.recomputeCounts(tx, op.id);
            if (
              counts.failed > 0 ||
              counts.processing > 0 ||
              counts.retrying > 0 ||
              counts.pending > 0
            ) {
              const targetStatus: AssignmentOperationStatus =
                counts.failed > 0 ? 'NEEDS_REVIEW' : 'RETRY_PENDING';
              await tx.assignmentOperation.update({
                where: { id: op.id },
                data: {
                  status: targetStatus,
                  appliedCount: counts.applied,
                  retainedCount: counts.retained,
                  protectedCount: counts.protected,
                  skippedCount: counts.skipped,
                  failedCount: counts.failed,
                  leaseOwner: null,
                  leaseExpiresAt: null,
                },
              });
              return {
                operationId: op.id,
                status: targetStatus,
                processedItems: 0,
                appliedItems: 0,
                skippedItems: 0,
                fenced: false,
                needsReview: targetStatus === 'NEEDS_REVIEW',
                completed: false,
              };
            }

            await tx.$executeRaw`
              UPDATE "AssignmentOperation"
              SET
                "status" = 'COMPLETED'::"AssignmentOperationStatus",
                "appliedCount" = ${counts.applied},
                "retainedCount" = ${counts.retained},
                "protectedCount" = ${counts.protected},
                "skippedCount" = ${counts.skipped},
                "failedCount" = ${counts.failed},
                "leaseOwner" = NULL,
                "leaseExpiresAt" = NULL,
                "completedAt" = timezone('UTC', CURRENT_TIMESTAMP),
                "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
              WHERE "id" = ${op.id}
                AND "leaseOwner" = ${workerId}
                AND "fenceToken" = ${op.fenceToken}
                AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
            `;
            await tx.auditLog.create({
              data: {
                actorId: op.actorId,
                resourceId: op.id,
                resourceType: 'AssignmentOperation',
                action: 'COURSE_ASSIGNMENT_OPERATION.COMPLETED',
                source: 'SYSTEM',
                auditScope: 'ACADEMIC',
                organizationId: academic,
                metadataJson: {
                  operationId: op.id,
                  ruleId: op.ruleId,
                  totalItems: op.totalItems,
                  ...counts,
                },
              },
            });
            return {
              operationId: op.id,
              status: 'COMPLETED' as AssignmentOperationStatus,
              processedItems: 0,
              appliedItems: 0,
              skippedItems: 0,
              fenced: false,
              needsReview: false,
              completed: true,
            };
          }

          if (options?.hooks?.beforeEffects) {
            await options.hooks.beforeEffects(
              op,
              batchItems.map((i) => i.id),
            );
          }

          const itemIds = batchItems.map((i) => i.id);
          const itemUserIds = batchItems.map((i) => i.userId);
          const itemCourseIds = batchItems.map((i) => i.courseId);
          const uniqueUserIds = [...new Set(itemUserIds)].sort();
          const uniqueCourseIds = [...new Set(itemCourseIds)].sort();

          const lockedEnrollments = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT e."id"
            FROM "Enrollment" e
            WHERE e."userId" = ANY(${uniqueUserIds}::text[])
              AND e."courseId" = ANY(${uniqueCourseIds}::text[])
            ORDER BY e."userId" ASC, e."courseId" ASC
            FOR UPDATE
          `;
          void lockedEnrollments;

          const outcomes = await tx.$queryRaw<
            Array<{
              item_id: string;
              did_update: boolean;
              enrollment_active: boolean;
              prev_due_at: Date | null;
              next_due_at: Date | null;
            }>
          >`
            WITH RECURSIVE batch_items AS (
              SELECT *
              FROM unnest(
                ${itemIds}::text[],
                ${itemUserIds}::text[],
                ${itemCourseIds}::text[]
              ) AS t(item_id, user_id, course_id)
            ),
            relevant_rules AS MATERIALIZED (
              SELECT r.*
              FROM "CourseAssignmentRule" r
              WHERE r."policy" = 'AUTO_ENROLL'
                AND (
                  r."courseId" = ANY(${uniqueCourseIds}::text[])
                  OR r."programId" IN (
                    SELECT l."programId" FROM "LearningProgramCourse" l
                    JOIN "LearningProgram" p ON p.id = l."programId"
                    WHERE p.status = 'PUBLISHED' AND l."courseId" = ANY(${uniqueCourseIds}::text[])
                      AND NOT EXISTS (
                        SELECT FROM "LearningProgramCourse" x
                        JOIN "Course" c ON c.id = x."courseId"
                        WHERE x."programId" = p.id AND c."organizationId" <> ${academic}
                      )
                  )
                )
            ),
            rule_courses AS MATERIALIZED (
              SELECT id, "courseId" FROM relevant_rules WHERE "courseId" IS NOT NULL
              UNION ALL
              SELECT r.id, l."courseId" FROM relevant_rules r
              JOIN "LearningProgramCourse" l ON l."programId" = r."programId"
            ),
            rule_org_units AS (
              SELECT id AS rule_id, jsonb_array_elements_text("orgUnitIds") AS unit_id
              FROM relevant_rules WHERE "targetType" = 'GROUP' AND jsonb_typeof("orgUnitIds") = 'array'
              UNION
              SELECT rou.rule_id, child.id FROM "OrgUnit" child
              JOIN rule_org_units rou ON child."parentId" = rou.unit_id
            ),
            audience AS MATERIALIZED (
              SELECT id AS rule_id, jsonb_array_elements_text("userIds") AS user_id
              FROM relevant_rules WHERE "targetType" = 'INDIVIDUAL' AND jsonb_typeof("userIds") = 'array'
              UNION
              SELECT rou.rule_id, u.id FROM rule_org_units rou
              JOIN "User" u ON u."orgUnitId" = rou.unit_id
              WHERE u.id = ANY(${uniqueUserIds}::text[])
              UNION
              SELECT roles.id, ur."userId" FROM (
                SELECT id, jsonb_array_elements_text("roleIds") AS role_id
                FROM relevant_rules WHERE "targetType" = 'GROUP' AND jsonb_typeof("roleIds") = 'array'
              ) roles
              JOIN "UserRole" ur ON ur."roleId" = roles.role_id
              WHERE ur."userId" = ANY(${uniqueUserIds}::text[])
            ),
            target_enrollments AS (
              SELECT
                bi.item_id,
                e."id" AS enrollment_id,
                e."userId",
                e."courseId",
                e."status" AS enrollment_status,
                e."dueAt" AS current_due_at,
                c.status AS course_status,
                COALESCE(e."independentDueAt", CASE
                  WHEN e."assignmentRuleId" IS NULL AND e."dueAt" IS NOT NULL
                    AND NOT EXISTS (
                      SELECT FROM "EnrollmentSource" s
                      WHERE s."enrollmentId" = e.id
                        AND s."sourceType" IN ('COURSE_ASSIGNMENT', 'PROGRAM_ASSIGNMENT')
                    )
                  THEN e."dueAt" END) AS computed_independent_due_at
              FROM batch_items bi
              LEFT JOIN "Enrollment" e
                ON e."userId" = bi.user_id
               AND e."courseId" = bi.course_id
              LEFT JOIN "Course" c
                ON c."id" = e."courseId"
               AND c."organizationId" = ${academic}
            ),
            applicable_deadlines AS (
              SELECT
                te.enrollment_id,
                MIN(r."dueAt") AS min_due_at,
                (ARRAY_AGG(r."id" ORDER BY r."dueAt" ASC NULLS LAST, r."createdAt" ASC, r."id" ASC))[1] AS primary_rule_id
              FROM target_enrollments te
              INNER JOIN "User" u ON u."id" = te."userId"
              INNER JOIN "Membership" m ON m."userId" = u."id" AND m."organizationId" = ${academic} AND m."active" = TRUE
              JOIN audience a ON a.user_id = te."userId"
              JOIN rule_courses rc ON rc.id = a.rule_id AND rc."courseId" = te."courseId"
              JOIN relevant_rules r ON r.id = a.rule_id
              WHERE te.enrollment_status = 'ACTIVE'
                AND u.active = TRUE
                AND te.course_status IS NOT NULL
                AND te.course_status <> 'ARCHIVED'
              GROUP BY te.enrollment_id
            ),
            updated_enrollments AS (
              UPDATE "Enrollment" e
              SET
                "independentDueAt" = te.computed_independent_due_at,
                "dueAt" = LEAST(te.computed_independent_due_at, ad.min_due_at),
                "assignmentRuleId" = COALESCE(ad.primary_rule_id, e."assignmentRuleId"),
                "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
              FROM target_enrollments te
              LEFT JOIN applicable_deadlines ad ON ad.enrollment_id = te.enrollment_id
              WHERE e."id" = te.enrollment_id
                AND te.enrollment_status = 'ACTIVE'
                AND te.course_status IS NOT NULL
                AND (
                  e."independentDueAt" IS DISTINCT FROM te.computed_independent_due_at
                  OR e."dueAt" IS DISTINCT FROM LEAST(te.computed_independent_due_at, ad.min_due_at)
                  OR (ad.primary_rule_id IS NOT NULL AND e."assignmentRuleId" IS DISTINCT FROM ad.primary_rule_id)
                )
              RETURNING e."id", e."dueAt" AS new_due_at
            )
            SELECT
              te.item_id,
              (ue."id" IS NOT NULL) AS did_update,
              (te.enrollment_status = 'ACTIVE' AND te.course_status IS NOT NULL) AS enrollment_active,
              te.current_due_at AS prev_due_at,
              COALESCE(ue.new_due_at, te.current_due_at) AS next_due_at
            FROM target_enrollments te
            LEFT JOIN updated_enrollments ue ON ue."id" = te.enrollment_id
          `;

          const appliedIds: string[] = [];
          const skippedActiveIds: string[] = [];
          const skippedInactiveIds: string[] = [];
          const outcomePrevDue: Array<Date | null> = [];
          const outcomeNextDue: Array<Date | null> = [];
          const outcomeIds: string[] = [];

          for (const row of outcomes) {
            outcomeIds.push(row.item_id);
            outcomePrevDue.push(row.prev_due_at);
            outcomeNextDue.push(row.next_due_at);
            if (row.did_update) {
              appliedIds.push(row.item_id);
            } else if (!row.enrollment_active) {
              skippedInactiveIds.push(row.item_id);
            } else {
              skippedActiveIds.push(row.item_id);
            }
          }

          if (outcomeIds.length > 0) {
            await tx.$executeRaw`
              WITH item_outcomes AS (
                SELECT *
                FROM unnest(
                  ${outcomeIds}::text[],
                  ${outcomePrevDue}::timestamp[],
                  ${outcomeNextDue}::timestamp[]
                ) AS o(id, prev_due_at, next_due_at)
              )
              UPDATE "AssignmentOperationItem" item
              SET
                "status" = CASE
                  WHEN item."id" = ANY(${appliedIds}::text[]) THEN 'APPLIED'::"AssignmentOperationItemStatus"
                  ELSE 'SKIPPED'::"AssignmentOperationItemStatus"
                END,
                "reasonCode" = CASE
                  WHEN item."id" = ANY(${appliedIds}::text[]) THEN 'DEADLINE_UPDATED'
                  WHEN item."id" = ANY(${skippedInactiveIds}::text[]) THEN 'ENROLLMENT_NOT_ACTIVE'
                  ELSE 'ALREADY_CURRENT'
                END,
                "previousDueAt" = o.prev_due_at,
                "nextDueAt" = o.next_due_at,
                "attempts" = item."attempts" + 1,
                "lastFenceToken" = ${op.fenceToken},
                "processedAt" = timezone('UTC', CURRENT_TIMESTAMP),
                "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
              FROM item_outcomes o
              WHERE item."id" = o.id
                AND item."operationId" = ${op.id}
                AND item."status" IN ('PENDING'::"AssignmentOperationItemStatus", 'RETRY_PENDING'::"AssignmentOperationItemStatus")
            `;
          }

          const counts = await this.recomputeCounts(tx, op.id);
          const allDone =
            counts.pending === 0 &&
            counts.processing === 0 &&
            counts.retrying === 0 &&
            counts.failed === 0;
          const nextStatus: AssignmentOperationStatus = allDone
            ? 'COMPLETED'
            : 'PROCESSING';
          const lastItemId =
            batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor;

          await tx.$executeRaw`
            UPDATE "AssignmentOperation"
            SET
              "status" = ${nextStatus}::"AssignmentOperationStatus",
              "appliedCount" = ${counts.applied},
              "retainedCount" = ${counts.retained},
              "protectedCount" = ${counts.protected},
              "skippedCount" = ${counts.skipped},
              "failedCount" = ${counts.failed},
              "checkpointCursor" = ${lastItemId},
              "leaseOwner" = CASE WHEN ${allDone} THEN NULL ELSE ${workerId} END,
              "leaseExpiresAt" = CASE WHEN ${allDone} THEN NULL ELSE timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval END,
              "completedAt" = CASE WHEN ${allDone} THEN timezone('UTC', CURRENT_TIMESTAMP) ELSE NULL END,
              "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
            WHERE "id" = ${op.id}
              AND "leaseOwner" = ${workerId}
              AND "fenceToken" = ${op.fenceToken}
              AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
          `;

          if (allDone) {
            await tx.auditLog.create({
              data: {
                actorId: op.actorId,
                resourceId: op.id,
                resourceType: 'AssignmentOperation',
                action: 'COURSE_ASSIGNMENT_OPERATION.COMPLETED',
                source: 'SYSTEM',
                auditScope: 'ACADEMIC',
                organizationId: academic,
                metadataJson: {
                  operationId: op.id,
                  ruleId: op.ruleId,
                  totalItems: op.totalItems,
                  ...counts,
                },
              },
            });
          }

          return {
            operationId: op.id,
            status: nextStatus,
            processedItems: batchItems.length,
            appliedItems: appliedIds.length,
            skippedItems: skippedActiveIds.length + skippedInactiveIds.length,
            fenced: false,
            needsReview: false,
            completed: allDone,
          };
        },
        { timeout: 10_000 },
      );
    } catch (error) {
      const transient = this.isTransientDbError(error);
      const message =
        error instanceof Error ? error.message : 'Operation batch failed';
      const nextStatus: AssignmentOperationStatus =
        transient && claimed.attempts < claimed.maxAttempts
          ? 'RETRY_PENDING'
          : 'NEEDS_REVIEW';
      const delayLiteral = `${this.backoffMs(claimed.attempts)} milliseconds`;

      await this.db.$executeRaw`
        UPDATE "AssignmentOperation"
        SET
          "status" = ${nextStatus}::"AssignmentOperationStatus",
          "nextRetryAt" = CASE
            WHEN ${nextStatus} = 'RETRY_PENDING'
            THEN timezone('UTC', CURRENT_TIMESTAMP) + ${delayLiteral}::interval
            ELSE NULL
          END,
          "leaseOwner" = NULL,
          "leaseExpiresAt" = NULL,
          "failureCode" = ${transient ? 'TRANSIENT_BATCH_ERROR' : 'PERMANENT_BATCH_ERROR'},
          "failureMessage" = ${message.slice(0, 500)},
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ${claimed.id}
          AND "leaseOwner" = ${workerId}
          AND "fenceToken" = ${claimed.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
      `;

      if (nextStatus === 'NEEDS_REVIEW') {
        await this.db.auditLog.create({
          data: {
            actorId: null,
            resourceId: claimed.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.NEEDS_REVIEW',
            source: 'SYSTEM',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: claimed.id,
              failureCode: transient
                ? 'TRANSIENT_BATCH_ERROR'
                : 'PERMANENT_BATCH_ERROR',
              failureMessage: message.slice(0, 500),
              attempts: claimed.attempts,
            },
          },
        });
      }

      return {
        operationId: claimed.id,
        status: nextStatus,
        processedItems: 0,
        appliedItems: 0,
        skippedItems: 0,
        fenced: false,
        needsReview: nextStatus === 'NEEDS_REVIEW',
        completed: false,
      };
    }

    if (options?.hooks?.afterCommit) {
      await options.hooks.afterCommit(claimed, result);
    }
    return result;
  }

  async enqueueReconciliation(
    db: Db,
    input: EnqueueReconciliationInput,
  ): Promise<{ enqueued: boolean; superseded: boolean }> {
    const eventTs = input.eventTimestamp ?? new Date();
    const user = await db.user.findUnique({
      where: { id: input.userId },
      select: { id: true, lastHrMutationAt: true },
    });
    if (!user) return { enqueued: false, superseded: false };

    if (
      user.lastHrMutationAt &&
      eventTs.getTime() < user.lastHrMutationAt.getTime()
    ) {
      await db.assignmentReconciliationRequest.create({
        data: {
          organizationId: academic,
          userId: input.userId,
          triggerType: input.triggerType,
          triggerSource: input.triggerSource ?? 'HR_MUTATION',
          triggerRefId: input.triggerRefId ?? null,
          eventTimestamp: eventTs,
          status: 'SUPERSEDED',
          completedAt: new Date(),
        },
      });
      return { enqueued: false, superseded: true };
    }

    await db.user.update({
      where: { id: input.userId },
      data: { lastHrMutationAt: eventTs },
    });

    await db.$executeRaw`
      INSERT INTO "AssignmentReconciliationRequest" (
        "id",
        "organizationId",
        "userId",
        "triggerType",
        "triggerSource",
        "triggerRefId",
        "eventTimestamp",
        "status",
        "nextAttemptAt",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        gen_random_uuid()::text,
        ${academic},
        ${input.userId},
        ${input.triggerType},
        ${input.triggerSource ?? 'HR_MUTATION'},
        ${input.triggerRefId ?? null},
        ${eventTs},
        'PENDING'::"AssignmentReconciliationStatus",
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      )
      ON CONFLICT ("organizationId", "userId")
      WHERE "status" IN ('PENDING', 'RETRY_PENDING')
      DO UPDATE SET
        "triggerType" = EXCLUDED."triggerType",
        "triggerSource" = EXCLUDED."triggerSource",
        "triggerRefId" = EXCLUDED."triggerRefId",
        "eventTimestamp" = GREATEST("AssignmentReconciliationRequest"."eventTimestamp", EXCLUDED."eventTimestamp"),
        "status" = 'PENDING'::"AssignmentReconciliationStatus",
        "nextAttemptAt" = timezone('UTC', CURRENT_TIMESTAMP),
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
    `;
    return { enqueued: true, superseded: false };
  }

  async claimNextReconciliation(
    workerId = this.workerId,
    leaseMs = RECONCILIATION_LEASE_MS,
    userIdFilter?: string,
  ): Promise<AssignmentReconciliationRequest | null> {
    const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;
    const rows = await this.db.$queryRaw<AssignmentReconciliationRequest[]>`
      WITH candidate AS (
        SELECT "id"
        FROM "AssignmentReconciliationRequest"
        WHERE "organizationId" = ${academic}
          AND (${userIdFilter ?? null}::text IS NULL OR "userId" = ${userIdFilter ?? null}::text)
          AND (
            (
              "status" IN ('PENDING'::"AssignmentReconciliationStatus", 'RETRY_PENDING'::"AssignmentReconciliationStatus")
              AND "nextAttemptAt" <= timezone('UTC', CURRENT_TIMESTAMP)
            )
            OR (
              "status" = 'PROCESSING'::"AssignmentReconciliationStatus"
              AND "leaseExpiresAt" <= timezone('UTC', CURRENT_TIMESTAMP)
            )
          )
        ORDER BY "nextAttemptAt" ASC, "createdAt" ASC, "id" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      UPDATE "AssignmentReconciliationRequest" req
      SET
        "status" = 'PROCESSING'::"AssignmentReconciliationStatus",
        "leaseOwner" = ${workerId},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
        "fenceToken" = req."fenceToken" + 1,
        "attempts" = req."attempts" + 1,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      FROM candidate
      WHERE req."id" = candidate."id"
      RETURNING req.*
    `;
    return rows[0] ?? null;
  }

  async processReconciliation(
    req: AssignmentReconciliationRequest,
    workerId = this.workerId,
  ): Promise<{ completed: boolean; fenced: boolean; reconciledCount: number }> {
    try {
      const reconciledCount = await this.targets.reconcileAutoEnrollForUser(
        req.userId,
      );
      const updated = await this.db.$executeRaw`
        UPDATE "AssignmentReconciliationRequest"
        SET
          "status" = 'COMPLETED'::"AssignmentReconciliationStatus",
          "reconciledCount" = ${reconciledCount},
          "lastError" = NULL,
          "leaseOwner" = NULL,
          "leaseExpiresAt" = NULL,
          "completedAt" = timezone('UTC', CURRENT_TIMESTAMP),
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ${req.id}
          AND "leaseOwner" = ${workerId}
          AND "fenceToken" = ${req.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentReconciliationStatus"
          AND "leaseExpiresAt" > timezone('UTC', CURRENT_TIMESTAMP)
      `;
      if (updated === 0) {
        return { completed: false, fenced: true, reconciledCount: 0 };
      }
      return { completed: true, fenced: false, reconciledCount };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'HR reconciliation failed';
      const exhausted = req.attempts >= req.maxAttempts;
      const nextStatus = exhausted ? 'FAILED' : 'RETRY_PENDING';
      const delayLiteral = `${this.backoffMs(req.attempts)} milliseconds`;
      await this.db.$executeRaw`
        UPDATE "AssignmentReconciliationRequest"
        SET
          "status" = ${nextStatus}::"AssignmentReconciliationStatus",
          "nextAttemptAt" = CASE
            WHEN ${nextStatus} = 'RETRY_PENDING'
            THEN timezone('UTC', CURRENT_TIMESTAMP) + ${delayLiteral}::interval
            ELSE "nextAttemptAt"
          END,
          "lastError" = ${message.slice(0, 500)},
          "leaseOwner" = NULL,
          "leaseExpiresAt" = NULL,
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ${req.id}
          AND "leaseOwner" = ${workerId}
          AND "fenceToken" = ${req.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentReconciliationStatus"
      `;
      if (exhausted) {
        this.logger.error(
          `HR reconciliation permanently failed for user ${req.userId}: ${message}`,
        );
      }
      return { completed: false, fenced: false, reconciledCount: 0 };
    }
  }

  async flushPendingReconciliationsForUsers(
    userIds: Iterable<string>,
  ): Promise<{
    reconciled: number;
    pendingUserIds: string[];
  }> {
    let reconciled = 0;
    const pendingUserIds: string[] = [];
    for (const userId of [...new Set(userIds)]) {
      const claimed = await this.claimNextReconciliation(
        this.workerId,
        RECONCILIATION_LEASE_MS,
        userId,
      );
      if (!claimed) continue;
      const outcome = await this.processReconciliation(claimed, this.workerId);
      if (outcome.completed) {
        reconciled += outcome.reconciledCount;
      } else {
        pendingUserIds.push(userId);
      }
    }
    return { reconciled, pendingUserIds };
  }
}
