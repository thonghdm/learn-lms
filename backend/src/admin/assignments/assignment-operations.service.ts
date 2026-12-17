import { createHash, randomBytes } from 'crypto';
import { hostname } from 'os';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentOperation,
  AssignmentOperationItemStatus,
  AssignmentOperationStatus,
  AssignmentOperationType,
  AssignmentReconciliationRequest,
  EnrollmentCancellationReason,
  EnrollmentStatus,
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
  recalculateEnrollmentDeadlinesForCourses,
  recordEnrollmentSourcesBatch,
} from '../../enrollments/enrollment-sources';
import {
  ConfirmDeleteAssignmentOperationDto,
  CreateDeadlineReconcileOperationDto,
  OperationItemsQueryDto,
} from './assignment-operations.dto';
import {
  EnrollmentTargetsService,
  ReconciliationFencedError,
} from './enrollment-targets.service';
import {
  DeleteAssignmentMode,
  evaluateSmartRevokePairDecision,
  isSourceAuthoritativelyValid,
} from './smart-revoke-decision';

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
const DEFAULT_MANIFEST_CHUNK_SIZE = 2_000;
const MAX_BACKOFF_MS = 15 * 60 * 1000;

export class OperationLeaseExpiredError extends Error {}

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

  private isDeleteOperation(type: AssignmentOperationType): boolean {
    return (
      type === 'DELETE_RULE_KEEP_ENROLLMENTS' ||
      type === 'DELETE_RULE_REVOKE_ELIGIBLE'
    );
  }

  async createDeleteRuleOperation(
    actor: SessionActor,
    ruleId: string,
    dto: ConfirmDeleteAssignmentOperationDto,
  ) {
    const canonicalDeleteHash = this.hashPayload({ action: 'DELETE' });
    if (
      dto.proposedPayload !== undefined &&
      this.hashPayload(dto.proposedPayload) !== canonicalDeleteHash
    ) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PAYLOAD_MISMATCH',
        message: 'Proposed payload differs from canonical delete action.',
      });
    }

    const preview = await this.db.assignmentChangePreview.findFirst({
      where: { id: dto.previewId, organizationId: academic },
    });
    if (!preview) {
      throw new NotFoundException('Assignment change preview not found');
    }
    if (preview.actorId !== actor.id) {
      throw new ForbiddenException('Preview belongs to another administrator.');
    }
    if (preview.targetRuleId !== ruleId || preview.actionType !== 'DELETE') {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_TARGET_MISMATCH',
        message: 'Preview does not match the target assignment rule.',
      });
    }
    if (preview.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_EXPIRED',
        message: 'Assignment preview has expired. Please refresh the preview.',
      });
    }
    if (preview.previewHash !== dto.previewHash) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_HASH_MISMATCH',
        message: 'Preview hash does not match the server snapshot.',
      });
    }
    if (preview.ruleRevision !== dto.expectedRevision) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'RULE_REVISION_CHANGED',
        message: 'Assignment rule revision has changed since preview.',
      });
    }

    const previewSummary = (preview.summaryJson ?? {}) as {
      offlineImpact?: { registeredSeatPairs?: number };
    };
    const registeredSeatPairs =
      previewSummary.offlineImpact?.registeredSeatPairs ?? 0;
    if (
      dto.actionMode === 'DELETE_RULE_REVOKE_ELIGIBLE' &&
      registeredSeatPairs > 0 &&
      dto.offlineSeatConsent !== true
    ) {
      throw new BadRequestException({
        code: 'OFFLINE_SEAT_CONSENT_REQUIRED',
        message:
          'Explicit offline seat consent is required to release registered offline seats.',
      });
    }

    const precheckRule = await this.db.courseAssignmentRule.findFirst({
      where: { id: ruleId, ...academicRules },
      select: {
        id: true,
        revision: true,
        courseId: true,
        programId: true,
      },
    });
    if (!precheckRule) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'RULE_DELETED',
        message: 'Assignment rule no longer exists.',
      });
    }
    if (precheckRule.revision !== dto.expectedRevision) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'RULE_REVISION_CHANGED',
        message: 'Assignment rule revision has changed since preview.',
      });
    }

    const precheckCourseIds = await this.targets.courses(
      this.db,
      precheckRule.courseId,
      precheckRule.programId,
    );
    if (precheckCourseIds.length > 0) {
      const [
        driftedCourse,
        driftedEnrollment,
        driftedAttendance,
        driftedOtherRule,
      ] = await Promise.all([
        this.db.course.findFirst({
          where: {
            id: { in: precheckCourseIds },
            updatedAt: { gt: preview.createdAt },
          },
          select: { id: true },
        }),
        this.db.enrollment.findFirst({
          where: {
            courseId: { in: precheckCourseIds },
            updatedAt: { gt: preview.createdAt },
          },
          select: { id: true },
        }),
        this.db.offlineAttendance.findFirst({
          where: {
            session: { courseId: { in: precheckCourseIds } },
            updatedAt: { gt: preview.createdAt },
          },
          select: { id: true },
        }),
        this.db.courseAssignmentRule.findFirst({
          where: {
            updatedAt: { gt: preview.createdAt },
            OR: [
              { courseId: { in: precheckCourseIds } },
              {
                program: {
                  courses: { some: { courseId: { in: precheckCourseIds } } },
                },
              },
            ],
          },
          select: { id: true },
        }),
      ]);
      if (
        driftedCourse ||
        driftedEnrollment ||
        driftedAttendance ||
        driftedOtherRule
      ) {
        throw new ConflictException({
          code: 'PREVIEW_STALE',
          reason: 'PREVIEW_DRIFT_DETECTED',
          message:
            'Affected courses, enrollments, or rules changed since preview creation.',
        });
      }
    }

    const payloadHash = this.hashPayload({
      type: dto.actionMode,
      ruleId,
      expectedRevision: dto.expectedRevision,
      previewId: dto.previewId,
      previewHash: dto.previewHash,
      offlineSeatConsent: Boolean(dto.offlineSeatConsent),
    });

    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'delete',
      async (db) => {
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

        const lockedRuleRows = await db.$queryRaw<
          Array<{
            id: string;
            revision: number;
            note: string | null;
            dueAt: Date | null;
            policy: string;
            targetType: string;
            courseId: string | null;
            programId: string | null;
          }>
        >`
          SELECT "id", "revision", "note", "dueAt", "policy"::text, "targetType"::text, "courseId", "programId"
          FROM "CourseAssignmentRule"
          WHERE "id" = ${ruleId}
          FOR UPDATE
        `;
        const rule = lockedRuleRows[0];
        if (!rule) {
          throw new NotFoundException('Assignment rule not found');
        }
        const academicCheck = await db.courseAssignmentRule.findFirst({
          where: { id: ruleId, ...academicRules },
          select: { id: true },
        });
        if (!academicCheck) {
          throw new NotFoundException('Assignment rule not found');
        }
        if (rule.revision !== dto.expectedRevision) {
          throw new ConflictException({
            code: 'PREVIEW_STALE',
            reason: 'RULE_REVISION_CHANGED',
            message: 'Assignment rule revision has changed since preview.',
            currentRevision: rule.revision,
          });
        }

        await this.assertNoActiveRuleOperation(db, ruleId);

        const lockedPreviewRows = await db.$queryRaw<
          Array<{
            id: string;
            consumedAt: Date | null;
            operationId: string | null;
            expired: boolean;
          }>
        >`
          SELECT
            "id",
            "consumedAt",
            "operationId",
            ("expiresAt" <= timezone('UTC', CURRENT_TIMESTAMP)) AS expired
          FROM "AssignmentChangePreview"
          WHERE "id" = ${dto.previewId}
          FOR UPDATE
        `;
        const lockedPreview = lockedPreviewRows[0];
        if (
          !lockedPreview ||
          lockedPreview.consumedAt ||
          lockedPreview.operationId ||
          lockedPreview.expired
        ) {
          throw new ConflictException({
            code: 'PREVIEW_STALE',
            reason: lockedPreview?.expired
              ? 'PREVIEW_EXPIRED'
              : 'PREVIEW_ALREADY_CONSUMED',
            message:
              'Assignment preview is expired or already consumed. Please refresh.',
          });
        }

        const courseIds = await this.targets.courses(
          db,
          rule.courseId,
          rule.programId,
        );

        const operation = await db.assignmentOperation.create({
          data: {
            organizationId: academic,
            type: dto.actionMode,
            source: 'ADMIN',
            ruleId: rule.id,
            targetRuleId: rule.id,
            ruleRevision: rule.revision,
            actorId: actor.id,
            authorizedById: actor.id,
            previewId: preview.id,
            previewHash: preview.previewHash,
            actionMode: dto.actionMode,
            offlineSeatConsent: Boolean(dto.offlineSeatConsent),
            idempotencyKey: dto.idempotencyKey,
            payloadHash,
            proposedConfig: {
              action: 'DELETE',
              actionMode: dto.actionMode,
              offlineSeatConsent: Boolean(dto.offlineSeatConsent),
              previewId: preview.id,
              previewHash: preview.previewHash,
              courseIds,
            },
            beforeState: {
              note: rule.note,
              dueAt: rule.dueAt?.toISOString() ?? null,
              revision: rule.revision,
              policy: rule.policy,
              targetType: rule.targetType,
              courseId: rule.courseId,
              programId: rule.programId,
            },
            status: 'PENDING',
            manifestSealed: false,
          },
        });

        await db.$executeRaw`
          UPDATE "AssignmentChangePreview"
          SET
            "consumedAt" = timezone('UTC', CURRENT_TIMESTAMP),
            "operationId" = ${operation.id}
          WHERE "id" = ${preview.id}
        `;

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: operation.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.CREATE',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: operation.id,
              type: dto.actionMode,
              ruleId: rule.id,
              ruleRevision: rule.revision,
              previewId: preview.id,
              previewHash: preview.previewHash,
              offlineSeatConsent: Boolean(dto.offlineSeatConsent),
              idempotencyKey: dto.idempotencyKey,
            },
          },
        });

        return this.formatOperation(db, operation);
      },
    );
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

        if (rule.revision !== dto.expectedRevision) {
          throw new ConflictException({
            code: 'ASSIGNMENT_REVISION_CONFLICT',
            message:
              'Assignment rule was modified by another administrator. Reload and try again.',
          });
        }

        const courseIds = rule.courseId
          ? [rule.courseId]
          : (rule.program?.courses.map((c) => c.courseId) ?? []);

        const created = await db.assignmentOperation.create({
          data: {
            organizationId: academic,
            type: 'DEADLINE_RECONCILE',
            source: 'ADMIN',
            ruleId: rule.id,
            ruleRevision: dto.expectedRevision,
            appliedRevision: null,
            actorId: actor.id,
            authorizedById: actor.id,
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
            manifestSealed: false,
            totalItems: 0,
          },
        });

        await db.auditLog.create({
          data: {
            actorId: actor.id,
            resourceId: created.id,
            resourceType: 'AssignmentOperation',
            action: 'COURSE_ASSIGNMENT_OPERATION.CREATE',
            source: 'HTTP',
            auditScope: 'ACADEMIC',
            organizationId: academic,
            metadataJson: {
              operationId: created.id,
              type: created.type,
              ruleId: created.ruleId,
              ruleRevision: dto.expectedRevision,
              appliedRevision: null,
              totalItems: 0,
              status: created.status,
            },
          },
        });

        return this.formatOperation(db, created);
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
    const existingMeta = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
      select: { type: true },
    });
    const requiredAction =
      existingMeta && this.isDeleteOperation(existingMeta.type)
        ? 'delete'
        : 'update';
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      requiredAction,
      async (db) => {
        const rows = await db.$queryRaw<
          Array<AssignmentOperation & { lease_valid: boolean }>
        >`
          SELECT *,
            ("leaseExpiresAt" IS NOT NULL AND "leaseExpiresAt" > timezone('UTC', CURRENT_TIMESTAMP)) AS lease_valid
          FROM "AssignmentOperation"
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
        if (op.status === 'PROCESSING' && op.lease_valid) {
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
        if (op.ruleRevision !== null && rule.revision !== op.ruleRevision) {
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
        const nextStatus: AssignmentOperationStatus = op.manifestSealed
          ? 'READY'
          : 'PENDING';
        const updated = await db.assignmentOperation.update({
          where: { id: op.id },
          data: {
            status: nextStatus,
            authorizedById: actor.id,
            attempts: 0,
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
              originalActorId: op.actorId,
              previousAuthorizedById: op.authorizedById,
              nextAuthorizedById: actor.id,
            },
          },
        });

        return this.formatOperation(db, updated);
      },
    );
  }

  async cancelOperation(actor: SessionActor, id: string) {
    const existingMeta = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
      select: { type: true },
    });
    const requiredAction =
      existingMeta && this.isDeleteOperation(existingMeta.type)
        ? 'delete'
        : 'update';
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      requiredAction,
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
          op.retainedCount > 0 ||
          op.protectedCount > 0 ||
          effectedCount > 0
        ) {
          throw new ConflictException({
            code: 'OPERATION_CANNOT_CANCEL_AFTER_EFFECTS',
            message:
              'Cannot cancel operation after processing or item effects have begun.',
          });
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
              originalActorId: op.actorId,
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
      targetRuleId: op.targetRuleId ?? op.ruleId,
      previewId: op.previewId,
      previewHash: op.previewHash,
      actionMode: op.actionMode,
      offlineSeatConsent: op.offlineSeatConsent,
      ruleRevision: op.ruleRevision,
      appliedRevision: op.appliedRevision,
      actorId: op.actorId,
      authorizedById: op.authorizedById,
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
            (
              "status" = 'PENDING'::"AssignmentOperationStatus"
              AND "manifestSealed" = FALSE
            )
            OR "status" = 'READY'::"AssignmentOperationStatus"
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

  private async verifyAndLockAuthorizingActor(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
  ): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
    if (op.source !== 'ADMIN') return { ok: true };
    const effectiveActorId = op.authorizedById ?? op.actorId;
    if (!effectiveActorId) {
      return {
        ok: false,
        code: 'ACTOR_MISSING',
        message: 'Admin operation has no actor.',
      };
    }
    const lockedUser = await tx.$queryRaw<
      Array<{ id: string; active: boolean }>
    >`
      SELECT "id", "active" FROM "User"
      WHERE "id" = ${effectiveActorId}
      FOR SHARE
    `;
    if (!lockedUser[0] || !lockedUser[0].active) {
      return {
        ok: false,
        code: 'ACTOR_PERMISSION_REVOKED',
        message:
          'Operation actor is inactive, lacks academic membership, or lost course_assignment:update.',
      };
    }
    const lockedMemberships = await tx.$queryRaw<
      Array<{ id: string; active: boolean }>
    >`
      SELECT "id", "active" FROM "Membership"
      WHERE "userId" = ${effectiveActorId}
        AND "organizationId" = ${academic}
      ORDER BY "id" ASC
      FOR SHARE
    `;
    if (!lockedMemberships.some((m) => m.active)) {
      return {
        ok: false,
        code: 'ACTOR_PERMISSION_REVOKED',
        message:
          'Operation actor is inactive, lacks academic membership, or lost course_assignment:update.',
      };
    }
    const lockedUserRoles = await tx.$queryRaw<Array<{ roleId: string }>>`
      SELECT "roleId" FROM "UserRole"
      WHERE "userId" = ${effectiveActorId}
      ORDER BY "roleId" ASC
      FOR SHARE
    `;
    const roleIds = [...new Set(lockedUserRoles.map((r) => r.roleId))].sort();
    if (roleIds.length > 0) {
      await tx.$queryRaw`
        SELECT "id" FROM "Role"
        WHERE "id" = ANY(${roleIds}::text[])
        ORDER BY "id" ASC
        FOR SHARE
      `;
    }
    const actorUser = await tx.user.findFirst({
      where: {
        id: effectiveActorId,
        active: true,
        memberships: {
          some: { organizationId: academic, active: true },
        },
      },
      include: {
        userRoles: { include: { role: true } },
      },
    });
    const requiredAction = this.isDeleteOperation(op.type)
      ? 'delete'
      : 'update';
    if (
      !actorUser ||
      !hasPermission(actorUser, 'course_assignment', requiredAction)
    ) {
      return {
        ok: false,
        code: 'ACTOR_PERMISSION_REVOKED',
        message: `Operation actor is inactive, lacks academic membership, or lost course_assignment:${requiredAction}.`,
      };
    }
    return { ok: true };
  }

  private async assertLeaseStillValidInTx(
    tx: Prisma.TransactionClient,
    operationId: string,
    workerId: string,
    fenceToken: number,
  ): Promise<void> {
    const rows = await tx.$queryRaw<Array<{ lease_valid: boolean }>>`
      SELECT
        ("leaseExpiresAt" IS NOT NULL AND "leaseExpiresAt" > timezone('UTC', clock_timestamp())) AS lease_valid
      FROM "AssignmentOperation"
      WHERE "id" = ${operationId}
        AND "leaseOwner" = ${workerId}
        AND "fenceToken" = ${fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;
    if (!rows[0]?.lease_valid) {
      throw new OperationLeaseExpiredError(
        'Operation lease expired before committing effects.',
      );
    }
  }

  private async pauseForReviewInTx(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    code: string,
    message: string,
  ): Promise<BatchProcessResult> {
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
      status: 'NEEDS_REVIEW',
      processedItems: 0,
      appliedItems: 0,
      skippedItems: 0,
      fenced: false,
      needsReview: true,
      completed: false,
    };
  }

  private async finalizeOperationInTx(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    counts: {
      applied: number;
      retained: number;
      protected: number;
      skipped: number;
      failed: number;
    },
  ): Promise<BatchProcessResult> {
    if (!op.ruleId) {
      return this.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'RULE_DELETED',
        'Referenced assignment rule was deleted.',
      );
    }
    const lockedRuleRows = await tx.$queryRaw<
      Array<{ id: string; revision: number }>
    >`
      SELECT "id", "revision" FROM "CourseAssignmentRule"
      WHERE "id" = ${op.ruleId}
      FOR UPDATE
    `;
    const rule = lockedRuleRows[0];
    if (!rule) {
      return this.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'RULE_DELETED',
        'Referenced assignment rule was deleted.',
      );
    }
    if (op.ruleRevision !== null && rule.revision !== op.ruleRevision) {
      return this.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'REVISION_DRIFT',
        `Rule revision ${rule.revision} diverged from operation revision ${op.ruleRevision}.`,
      );
    }

    const proposed = (op.proposedConfig ?? {}) as {
      dueAt?: string | null;
      note?: string | null;
      courseIds?: string[];
    };
    const opCourseIds = Array.isArray(proposed.courseIds)
      ? proposed.courseIds
      : [];
    if (opCourseIds.length > 0) {
      const missingInserted = await tx.$executeRaw`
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
          ${op.id},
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
        WHERE e."courseId" = ANY(${opCourseIds}::text[])
          AND e."status" = 'ACTIVE'
          AND c."organizationId" = ${academic}
          AND NOT EXISTS (
            SELECT 1 FROM "AssignmentOperationItem" existing
            WHERE existing."operationId" = ${op.id}
              AND existing."userId" = e."userId"
              AND existing."courseId" = e."courseId"
          )
        ORDER BY e."userId" ASC, e."courseId" ASC
        LIMIT ${DEFAULT_BATCH_SIZE}
        ON CONFLICT ("operationId", "userId", "courseId") DO NOTHING
      `;
      if (missingInserted > 0) {
        await this.assertLeaseStillValidInTx(
          tx,
          op.id,
          workerId,
          op.fenceToken,
        );
        const newTotal = await tx.assignmentOperationItem.count({
          where: { operationId: op.id },
        });
        const intervalLiteral = `${OPERATION_LEASE_MS} milliseconds`;
        await tx.$executeRaw`
          UPDATE "AssignmentOperation"
          SET
            "totalItems" = ${newTotal},
            "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
            "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
          WHERE "id" = ${op.id}
            AND "leaseOwner" = ${workerId}
            AND "fenceToken" = ${op.fenceToken}
            AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
        `;
        return {
          operationId: op.id,
          status: 'PROCESSING' as AssignmentOperationStatus,
          processedItems: 0,
          appliedItems: 0,
          skippedItems: 0,
          fenced: false,
          needsReview: false,
          completed: false,
        };
      }
    }

    await this.assertLeaseStillValidInTx(tx, op.id, workerId, op.fenceToken);

    const isDelete = this.isDeleteOperation(op.type);
    const nextDueAt = proposed.dueAt ? new Date(proposed.dueAt) : null;
    const nextNote = proposed.note ?? null;
    const nextRevision = isDelete ? rule.revision : rule.revision + 1;

    if (isDelete) {
      await tx.courseAssignmentRule.deleteMany({
        where: { id: op.ruleId, revision: rule.revision },
      });
    } else {
      await tx.courseAssignmentRule.updateMany({
        where: { id: op.ruleId, revision: rule.revision },
        data: {
          dueAt: nextDueAt,
          note: nextNote,
          revision: { increment: 1 },
        },
      });
    }

    await tx.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "status" = 'COMPLETED'::"AssignmentOperationStatus",
        "appliedRevision" = ${nextRevision},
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
          type: op.type,
          ruleId: op.targetRuleId ?? op.ruleId,
          previewId: op.previewId,
          previewHash: op.previewHash,
          actionMode: op.actionMode,
          offlineSeatConsent: op.offlineSeatConsent,
          totalItems: op.totalItems,
          originalActorId: op.actorId,
          authorizedById: op.authorizedById,
          ruleRevision: rule.revision,
          appliedRevision: nextRevision,
          ...counts,
        },
      },
    });
    return {
      operationId: op.id,
      status: 'COMPLETED',
      processedItems: 0,
      appliedItems: 0,
      skippedItems: 0,
      fenced: false,
      needsReview: false,
      completed: true,
    };
  }

  async prepareOperationManifest(
    claimed: AssignmentOperation,
    options?: {
      workerId?: string;
      leaseMs?: number;
      chunkSize?: number;
    },
  ): Promise<{
    operationId: string;
    status: AssignmentOperationStatus;
    manifestSealed: boolean;
    totalItems: number;
    insertedItems: number;
    fenced: boolean;
    needsReview: boolean;
    completed: boolean;
  }> {
    const workerId = options?.workerId ?? this.workerId;
    const leaseMs = options?.leaseMs ?? OPERATION_LEASE_MS;
    const chunkSize = options?.chunkSize ?? DEFAULT_MANIFEST_CHUNK_SIZE;
    const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;

    try {
      return await this.db.$transaction(
        async (tx) => {
          const lockedRows = await tx.$queryRaw<
            Array<AssignmentOperation & { lease_valid: boolean }>
          >`
            SELECT *,
              ("leaseExpiresAt" IS NOT NULL AND "leaseExpiresAt" > timezone('UTC', CURRENT_TIMESTAMP)) AS lease_valid
            FROM "AssignmentOperation"
            WHERE "id" = ${claimed.id}
            FOR UPDATE
          `;
          const op = lockedRows[0];
          if (
            !op ||
            op.status !== 'PROCESSING' ||
            op.leaseOwner !== workerId ||
            op.fenceToken !== claimed.fenceToken ||
            !op.lease_valid
          ) {
            return {
              operationId: claimed.id,
              status: op?.status ?? claimed.status,
              manifestSealed: op?.manifestSealed ?? claimed.manifestSealed,
              totalItems: op?.totalItems ?? claimed.totalItems,
              insertedItems: 0,
              fenced: true,
              needsReview: false,
              completed: false,
            };
          }
          if (op.manifestSealed) {
            return {
              operationId: op.id,
              status: op.status,
              manifestSealed: true,
              totalItems: op.totalItems,
              insertedItems: 0,
              fenced: false,
              needsReview: false,
              completed: false,
            };
          }

          if (!op.ruleId) {
            const paused = await this.pauseForReviewInTx(
              tx,
              op,
              workerId,
              'RULE_DELETED',
              'Referenced assignment rule was deleted.',
            );
            return {
              operationId: paused.operationId,
              status: paused.status,
              manifestSealed: false,
              totalItems: op.totalItems,
              insertedItems: 0,
              fenced: false,
              needsReview: true,
              completed: false,
            };
          }
          const rule = await tx.courseAssignmentRule.findFirst({
            where: { id: op.ruleId, ...academicRules },
            select: { id: true, revision: true },
          });
          if (!rule) {
            const paused = await this.pauseForReviewInTx(
              tx,
              op,
              workerId,
              'RULE_DELETED',
              'Referenced assignment rule was deleted.',
            );
            return {
              operationId: paused.operationId,
              status: paused.status,
              manifestSealed: false,
              totalItems: op.totalItems,
              insertedItems: 0,
              fenced: false,
              needsReview: true,
              completed: false,
            };
          }
          if (op.ruleRevision !== null && rule.revision !== op.ruleRevision) {
            const paused = await this.pauseForReviewInTx(
              tx,
              op,
              workerId,
              'REVISION_DRIFT',
              `Rule revision ${rule.revision} diverged from operation revision ${op.ruleRevision}.`,
            );
            return {
              operationId: paused.operationId,
              status: paused.status,
              manifestSealed: false,
              totalItems: op.totalItems,
              insertedItems: 0,
              fenced: false,
              needsReview: true,
              completed: false,
            };
          }

          const authCheck = await this.verifyAndLockAuthorizingActor(tx, op);
          if ('code' in authCheck) {
            const paused = await this.pauseForReviewInTx(
              tx,
              op,
              workerId,
              authCheck.code,
              authCheck.message,
            );
            return {
              operationId: paused.operationId,
              status: paused.status,
              manifestSealed: false,
              totalItems: op.totalItems,
              insertedItems: 0,
              fenced: false,
              needsReview: true,
              completed: false,
            };
          }

          const proposed = (op.proposedConfig ?? {}) as {
            courseIds?: string[];
          };
          const courseIds = Array.isArray(proposed.courseIds)
            ? proposed.courseIds
            : [];
          const [cursorUserId, cursorCourseId] = op.checkpointCursor
            ? op.checkpointCursor.split('|')
            : [null, null];

          const candidates =
            courseIds.length > 0
              ? await tx.$queryRaw<
                  Array<{
                    id: string;
                    userId: string;
                    courseId: string;
                    dueAt: Date | null;
                  }>
                >`
                  SELECT e."id", e."userId", e."courseId", e."dueAt"
                  FROM "Enrollment" e
                  INNER JOIN "Course" c ON c."id" = e."courseId"
                  WHERE e."courseId" = ANY(${courseIds}::text[])
                    AND e."status" = 'ACTIVE'
                    AND c."organizationId" = ${academic}
                    AND (
                      ${cursorUserId ?? null}::text IS NULL
                      OR (e."userId", e."courseId") > (${cursorUserId ?? ''}, ${cursorCourseId ?? ''})
                    )
                  ORDER BY e."userId" ASC, e."courseId" ASC
                  LIMIT ${chunkSize}
                `
              : [];

          if (candidates.length > 0) {
            const candUserIds = candidates.map((c) => c.userId);
            const candCourseIds = candidates.map((c) => c.courseId);
            const candEnrollmentIds = candidates.map((c) => c.id);
            const candDueAts = candidates.map((c) =>
              c.dueAt ? c.dueAt.toISOString() : null,
            );

            await tx.$executeRaw`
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
                ${op.id},
                ${academic},
                t.user_id,
                t.course_id,
                t.enrollment_id,
                'PENDING'::"AssignmentOperationItemStatus",
                t.due_at::timestamptz,
                timezone('UTC', CURRENT_TIMESTAMP),
                timezone('UTC', CURRENT_TIMESTAMP)
              FROM unnest(
                ${candUserIds}::text[],
                ${candCourseIds}::text[],
                ${candEnrollmentIds}::text[],
                ${candDueAts}::text[]
              ) AS t(user_id, course_id, enrollment_id, due_at)
              ON CONFLICT ("operationId", "userId", "courseId") DO NOTHING
            `;
          }

          const hasMore = candidates.length === chunkSize;
          if (hasMore) {
            const last = candidates[candidates.length - 1];
            const nextCursor = `${last.userId}|${last.courseId}`;
            const currentTotal = await tx.assignmentOperationItem.count({
              where: { operationId: op.id },
            });
            await tx.$executeRaw`
              UPDATE "AssignmentOperation"
              SET
                "checkpointCursor" = ${nextCursor},
                "totalItems" = ${currentTotal},
                "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
                "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
              WHERE "id" = ${op.id}
                AND "leaseOwner" = ${workerId}
                AND "fenceToken" = ${op.fenceToken}
                AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
            `;
            return {
              operationId: op.id,
              status: 'PROCESSING' as AssignmentOperationStatus,
              manifestSealed: false,
              totalItems: currentTotal,
              insertedItems: candidates.length,
              fenced: false,
              needsReview: false,
              completed: false,
            };
          }

          const totalItems = await tx.assignmentOperationItem.count({
            where: { operationId: op.id },
          });
          if (totalItems === 0) {
            await tx.assignmentOperation.update({
              where: { id: op.id },
              data: {
                manifestSealed: true,
                totalItems: 0,
                checkpointCursor: null,
              },
            });
            const fin = await this.finalizeOperationInTx(
              tx,
              { ...op, manifestSealed: true, totalItems: 0 },
              workerId,
              { applied: 0, retained: 0, protected: 0, skipped: 0, failed: 0 },
            );
            return {
              operationId: op.id,
              status: fin.status,
              manifestSealed: true,
              totalItems: 0,
              insertedItems: candidates.length,
              fenced: fin.fenced,
              needsReview: fin.needsReview,
              completed: fin.completed,
            };
          }

          await tx.$executeRaw`
            UPDATE "AssignmentOperation"
            SET
              "manifestSealed" = TRUE,
              "totalItems" = ${totalItems},
              "checkpointCursor" = NULL,
              "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
              "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
            WHERE "id" = ${op.id}
              AND "leaseOwner" = ${workerId}
              AND "fenceToken" = ${op.fenceToken}
              AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
          `;

          return {
            operationId: op.id,
            status: 'PROCESSING' as AssignmentOperationStatus,
            manifestSealed: true,
            totalItems,
            insertedItems: candidates.length,
            fenced: false,
            needsReview: false,
            completed: false,
          };
        },
        { timeout: 10_000 },
      );
    } catch (error) {
      if (error instanceof OperationLeaseExpiredError) {
        return {
          operationId: claimed.id,
          status: claimed.status,
          manifestSealed: claimed.manifestSealed,
          totalItems: claimed.totalItems,
          insertedItems: 0,
          fenced: true,
          needsReview: false,
          completed: false,
        };
      }
      const transient = this.isTransientDbError(error);
      const message =
        error instanceof Error ? error.message : 'Manifest preparation failed';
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
          "failureCode" = ${transient ? 'TRANSIENT_MANIFEST_ERROR' : 'PERMANENT_MANIFEST_ERROR'},
          "failureMessage" = ${message.slice(0, 500)},
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ${claimed.id}
          AND "leaseOwner" = ${workerId}
          AND "fenceToken" = ${claimed.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
      `;
      return {
        operationId: claimed.id,
        status: nextStatus,
        manifestSealed: false,
        totalItems: claimed.totalItems,
        insertedItems: 0,
        fenced: false,
        needsReview: nextStatus === 'NEEDS_REVIEW',
        completed: false,
      };
    }
  }

  async releaseLeaseOnShutdown(
    claimed: AssignmentOperation,
    workerId = this.workerId,
  ): Promise<void> {
    await this.db.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "status" = CASE
          WHEN "manifestSealed" = TRUE THEN 'READY'::"AssignmentOperationStatus"
          ELSE 'PENDING'::"AssignmentOperationStatus"
        END,
        "leaseOwner" = NULL,
        "leaseExpiresAt" = NULL,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "id" = ${claimed.id}
        AND "leaseOwner" = ${workerId}
        AND "fenceToken" = ${claimed.fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;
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
          const lockedRows = await tx.$queryRaw<
            Array<AssignmentOperation & { lease_valid: boolean }>
          >`
            SELECT *,
              ("leaseExpiresAt" IS NOT NULL AND "leaseExpiresAt" > timezone('UTC', CURRENT_TIMESTAMP)) AS lease_valid
            FROM "AssignmentOperation"
            WHERE "id" = ${claimed.id}
            FOR UPDATE
          `;
          const op = lockedRows[0];
          if (
            !op ||
            op.status !== 'PROCESSING' ||
            op.leaseOwner !== workerId ||
            op.fenceToken !== claimed.fenceToken ||
            !op.lease_valid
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

          const pauseForReview = (code: string, message: string) =>
            this.pauseForReviewInTx(tx, op, workerId, code, message);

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
          if (op.ruleRevision !== null && rule.revision !== op.ruleRevision) {
            return pauseForReview(
              'REVISION_DRIFT',
              `Rule revision ${rule.revision} diverged from operation revision ${op.ruleRevision}.`,
            );
          }

          const initialAuthCheck = await this.verifyAndLockAuthorizingActor(
            tx,
            op,
          );
          if ('code' in initialAuthCheck) {
            return pauseForReview(
              initialAuthCheck.code,
              initialAuthCheck.message,
            );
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
            const proposed = (op.proposedConfig ?? {}) as {
              courseIds?: string[];
            };
            const opCourseIds = Array.isArray(proposed.courseIds)
              ? proposed.courseIds
              : [];
            if (opCourseIds.length > 0) {
              const insertedNew = await tx.$executeRaw`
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
                  ${op.id},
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
                WHERE e."courseId" = ANY(${opCourseIds}::text[])
                  AND e."status" = 'ACTIVE'
                  AND c."organizationId" = ${academic}
                  AND NOT EXISTS (
                    SELECT 1 FROM "AssignmentOperationItem" existing
                    WHERE existing."operationId" = ${op.id}
                      AND existing."userId" = e."userId"
                      AND existing."courseId" = e."courseId"
                  )
                ORDER BY e."userId" ASC, e."courseId" ASC
                LIMIT ${batchSize}
                ON CONFLICT ("operationId", "userId", "courseId") DO NOTHING
              `;
              if (insertedNew > 0) {
                const newTotal = await tx.assignmentOperationItem.count({
                  where: { operationId: op.id },
                });
                await tx.$executeRaw`
                  UPDATE "AssignmentOperation"
                  SET
                    "totalItems" = ${newTotal},
                    "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
                    "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
                  WHERE "id" = ${op.id}
                    AND "leaseOwner" = ${workerId}
                    AND "fenceToken" = ${op.fenceToken}
                    AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
                `;
                return {
                  operationId: op.id,
                  status: 'PROCESSING' as AssignmentOperationStatus,
                  processedItems: 0,
                  appliedItems: 0,
                  skippedItems: 0,
                  fenced: false,
                  needsReview: false,
                  completed: false,
                };
              }
            }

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

            return this.finalizeOperationInTx(tx, op, workerId, counts);
          }

          if (options?.hooks?.beforeEffects) {
            await options.hooks.beforeEffects(
              op,
              batchItems.map((i) => i.id),
            );
          }

          const finalAuthCheck = await this.verifyAndLockAuthorizingActor(
            tx,
            op,
          );
          if ('code' in finalAuthCheck) {
            return pauseForReview(finalAuthCheck.code, finalAuthCheck.message);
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

          await this.assertLeaseStillValidInTx(
            tx,
            op.id,
            workerId,
            op.fenceToken,
          );

          if (this.isDeleteOperation(op.type)) {
            return this.processDeleteRuleBatchInTx(
              tx,
              op,
              workerId,
              batchItems,
              intervalLiteral,
            );
          }

          const proposedConfig = (op.proposedConfig ?? {}) as {
            dueAt?: string | null;
            courseIds?: string[];
          };
          const proposedDueAt = proposedConfig.dueAt
            ? new Date(proposedConfig.dueAt)
            : null;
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
                MIN(
                  CASE
                    WHEN r."id" = ${op.ruleId} THEN ${proposedDueAt}::timestamptz
                    WHEN other_aoi."id" IS NOT NULL THEN (other_op."proposedConfig"->>'dueAt')::timestamptz
                    ELSE r."dueAt"
                  END
                ) AS min_due_at,
                (ARRAY_AGG(
                  r."id"
                  ORDER BY
                    CASE
                      WHEN r."id" = ${op.ruleId} THEN ${proposedDueAt}::timestamptz
                      WHEN other_aoi."id" IS NOT NULL THEN (other_op."proposedConfig"->>'dueAt')::timestamptz
                      ELSE r."dueAt"
                    END ASC NULLS LAST,
                    r."createdAt" ASC,
                    r."id" ASC
                ))[1] AS primary_rule_id
              FROM target_enrollments te
              INNER JOIN "User" u ON u."id" = te."userId"
              INNER JOIN "Membership" m ON m."userId" = u."id" AND m."organizationId" = ${academic} AND m."active" = TRUE
              JOIN audience a ON a.user_id = te."userId"
              JOIN rule_courses rc ON rc.id = a.rule_id AND rc."courseId" = te."courseId"
              JOIN relevant_rules r ON r.id = a.rule_id
              LEFT JOIN "AssignmentOperation" other_op
                ON other_op."ruleId" = r."id"
               AND other_op."id" <> ${op.id}
               AND other_op."organizationId" = ${academic}
               AND other_op."status" IN ('PENDING', 'READY', 'PROCESSING', 'RETRY_PENDING', 'NEEDS_REVIEW')
              LEFT JOIN "AssignmentOperationItem" other_aoi
                ON other_aoi."operationId" = other_op."id"
               AND other_aoi."userId" = te."userId"
               AND other_aoi."courseId" = te."courseId"
               AND other_aoi."status" = 'APPLIED'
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
          const allItemsResolved =
            counts.pending === 0 &&
            counts.processing === 0 &&
            counts.retrying === 0 &&
            counts.failed === 0;
          const lastItemId =
            batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor;

          if (allItemsResolved) {
            const opCourseIds = Array.isArray(proposedConfig.courseIds)
              ? proposedConfig.courseIds
              : [];
            const missingCount =
              opCourseIds.length > 0
                ? await tx.$queryRaw<Array<{ id: string }>>`
                    SELECT e."id"
                    FROM "Enrollment" e
                    INNER JOIN "Course" c ON c."id" = e."courseId"
                    WHERE e."courseId" = ANY(${opCourseIds}::text[])
                      AND e."status" = 'ACTIVE'
                      AND c."organizationId" = ${academic}
                      AND NOT EXISTS (
                        SELECT 1 FROM "AssignmentOperationItem" existing
                        WHERE existing."operationId" = ${op.id}
                          AND existing."userId" = e."userId"
                          AND existing."courseId" = e."courseId"
                      )
                    LIMIT 1
                  `
                : [];
            if (missingCount.length === 0) {
              const fin = await this.finalizeOperationInTx(
                tx,
                op,
                workerId,
                counts,
              );
              return {
                operationId: op.id,
                status: fin.status,
                processedItems: batchItems.length,
                appliedItems: appliedIds.length,
                skippedItems:
                  skippedActiveIds.length + skippedInactiveIds.length,
                fenced: fin.fenced,
                needsReview: fin.needsReview,
                completed: fin.completed,
              };
            }
          }

          await tx.$executeRaw`
            UPDATE "AssignmentOperation"
            SET
              "status" = 'PROCESSING'::"AssignmentOperationStatus",
              "appliedCount" = ${counts.applied},
              "retainedCount" = ${counts.retained},
              "protectedCount" = ${counts.protected},
              "skippedCount" = ${counts.skipped},
              "failedCount" = ${counts.failed},
              "checkpointCursor" = ${lastItemId},
              "leaseOwner" = ${workerId},
              "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
              "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
            WHERE "id" = ${op.id}
              AND "leaseOwner" = ${workerId}
              AND "fenceToken" = ${op.fenceToken}
              AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
          `;

          return {
            operationId: op.id,
            status: 'PROCESSING' as AssignmentOperationStatus,
            processedItems: batchItems.length,
            appliedItems: appliedIds.length,
            skippedItems: skippedActiveIds.length + skippedInactiveIds.length,
            fenced: false,
            needsReview: false,
            completed: false,
          };
        },
        { timeout: 10_000 },
      );
    } catch (error) {
      if (error instanceof OperationLeaseExpiredError) {
        return {
          operationId: claimed.id,
          status: claimed.status,
          processedItems: 0,
          appliedItems: 0,
          skippedItems: 0,
          fenced: true,
          needsReview: false,
          completed: false,
        };
      }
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

  private async processDeleteRuleBatchInTx(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    batchItems: Array<{
      id: string;
      userId: string;
      courseId: string;
      enrollmentId: string | null;
    }>,
    intervalLiteral: string,
  ): Promise<BatchProcessResult> {
    const actionMode: DeleteAssignmentMode =
      op.type === 'DELETE_RULE_REVOKE_ELIGIBLE'
        ? 'DELETE_RULE_REVOKE_ELIGIBLE'
        : 'DELETE_RULE_KEEP_ENROLLMENTS';
    const actingAdminId = op.authorizedById ?? op.actorId;
    const rule = op.ruleId
      ? await tx.courseAssignmentRule.findFirst({
          where: { id: op.ruleId, ...academicRules },
          select: { id: true, programId: true },
        })
      : null;
    if (!rule) {
      return this.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'RULE_DELETED',
        'Referenced assignment rule was deleted.',
      );
    }

    const uniqueUserIds = [...new Set(batchItems.map((i) => i.userId))].sort();
    const uniqueCourseIds = [
      ...new Set(batchItems.map((i) => i.courseId)),
    ].sort();
    const now = new Date();

    const [
      enrollments,
      sources,
      users,
      allUnits,
      certs,
      videos,
      homeworks,
      attempts,
      timers,
      offlineAttendances,
      previewItems,
      otherActiveWithdrawnItems,
    ] = await Promise.all([
      tx.enrollment.findMany({
        where: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
        },
        include: {
          course: {
            select: { id: true, status: true, enrollmentMode: true },
          },
        },
      }),
      tx.enrollmentSource.findMany({
        where: {
          organizationId: academic,
          status: 'ACTIVE',
          enrollment: {
            userId: { in: uniqueUserIds },
            courseId: { in: uniqueCourseIds },
          },
        },
        include: {
          assignmentRule: {
            select: {
              id: true,
              policy: true,
              courseId: true,
              programId: true,
              targetType: true,
              orgUnitIds: true,
              roleIds: true,
              userIds: true,
              course: { select: { organizationId: true, status: true } },
              program: {
                select: {
                  status: true,
                  courses: { select: { courseId: true } },
                },
              },
            },
          },
          enrollmentRequest: {
            select: {
              id: true,
              userId: true,
              courseId: true,
              programId: true,
              status: true,
            },
          },
        },
      }),
      tx.user.findMany({
        where: { id: { in: uniqueUserIds } },
        select: {
          id: true,
          active: true,
          orgUnitId: true,
          memberships: {
            where: { organizationId: academic, active: true },
            select: { id: true },
          },
          userRoles: { select: { roleId: true } },
        },
      }),
      tx.orgUnit.findMany({ select: { id: true, parentId: true } }),
      tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
        SELECT DISTINCT "userId", "courseId"
        FROM "Certificate"
        WHERE "organizationId" = ${academic}
          AND "userId" = ANY(${uniqueUserIds}::text[])
          AND "courseId" = ANY(${uniqueCourseIds}::text[])
          AND "source" = 'COURSE'::"CertificateSource"
          AND "approvalStatus" = 'APPROVED'::"CertificateApprovalStatus"
      `,
      tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
        SELECT DISTINCT "userId", "courseId"
        FROM "VideoProgress"
        WHERE "userId" = ANY(${uniqueUserIds}::text[])
          AND "courseId" = ANY(${uniqueCourseIds}::text[])
          AND ("watchTime" > 0 OR "completed" = TRUE OR "viewCount" > 0)
      `,
      tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
        SELECT DISTINCT hs."userId", ha."courseId"
        FROM "HomeworkSubmission" hs
        INNER JOIN "HomeworkAssignment" ha ON ha."id" = hs."assignmentId"
        WHERE hs."userId" = ANY(${uniqueUserIds}::text[])
          AND ha."courseId" = ANY(${uniqueCourseIds}::text[])
      `,
      tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
        SELECT DISTINCT aa."userId", cal."courseId"
        FROM "AssessmentAttempt" aa
        INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = aa."assessmentId"
        WHERE aa."userId" = ANY(${uniqueUserIds}::text[])
          AND cal."courseId" = ANY(${uniqueCourseIds}::text[])
      `,
      tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
        SELECT DISTINCT at."userId", cal."courseId"
        FROM "AssessmentTimer" at
        INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = at."assessmentId"
        WHERE at."userId" = ANY(${uniqueUserIds}::text[])
          AND cal."courseId" = ANY(${uniqueCourseIds}::text[])
          AND (at."expiresAt" > ${now} OR (at."startedAt" IS NOT NULL AND at."expiresAt" IS NULL))
      `,
      tx.$queryRaw<
        Array<{
          id: string;
          userId: string;
          status: string;
          checkedInAt: Date | null;
          checkedOutAt: Date | null;
          learnerSignatureKey: string | null;
          sessionId: string;
          courseId: string;
          sessionStatus: string;
        }>
      >`
        SELECT
          oa."id",
          oa."userId",
          oa."status"::text AS "status",
          oa."checkedInAt",
          oa."checkedOutAt",
          oa."learnerSignatureKey",
          os."id" AS "sessionId",
          os."courseId",
          os."status"::text AS "sessionStatus"
        FROM "OfflineAttendance" oa
        INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
        WHERE oa."userId" = ANY(${uniqueUserIds}::text[])
          AND os."courseId" = ANY(${uniqueCourseIds}::text[])
      `,
      op.previewId
        ? tx.assignmentChangePreviewItem.findMany({
            where: {
              previewId: op.previewId,
              userId: { in: uniqueUserIds },
              courseId: { in: uniqueCourseIds },
            },
            select: {
              userId: true,
              courseId: true,
              pairOutcome: true,
              primaryProtectionCategory: true,
            },
          })
        : Promise.resolve([]),
      tx.assignmentOperationItem.findMany({
        where: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
          status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
          operation: {
            id: { not: op.id },
            organizationId: academic,
            type: {
              in: ['DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE'],
            },
            status: { in: ACTIVE_OPERATION_STATUSES },
          },
        },
        select: {
          userId: true,
          courseId: true,
          operation: { select: { ruleId: true } },
        },
      }),
    ]);

    const pair = (u: string, c: string) => `${u}:${c}`;
    const enrollmentMap = new Map(
      enrollments.map((e) => [pair(e.userId, e.courseId), e]),
    );
    const sourcesByEnrollmentId = new Map<string, typeof sources>();
    for (const s of sources) {
      const list = sourcesByEnrollmentId.get(s.enrollmentId) ?? [];
      list.push(s);
      sourcesByEnrollmentId.set(s.enrollmentId, list);
    }
    const userMetaMap = new Map(
      users.map((u) => [
        u.id,
        {
          activeAcademic: u.active && u.memberships.length > 0,
          orgUnitId: u.orgUnitId,
          roleIds: new Set(u.userRoles.map((r) => r.roleId)),
        },
      ]),
    );
    const certSet = new Set(certs.map((r) => pair(r.userId, r.courseId)));
    const videoSet = new Set(videos.map((r) => pair(r.userId, r.courseId)));
    const homeworkSet = new Set(
      homeworks.map((r) => pair(r.userId, r.courseId)),
    );
    const attemptSet = new Set(attempts.map((r) => pair(r.userId, r.courseId)));
    const timerSet = new Set(timers.map((r) => pair(r.userId, r.courseId)));
    const previewOutcomeMap = new Map(
      previewItems.map((p) => [pair(p.userId, p.courseId), p]),
    );

    const withdrawnOtherRulePairs = new Set<string>();
    for (const item of otherActiveWithdrawnItems) {
      if (item.operation.ruleId) {
        withdrawnOtherRulePairs.add(
          `${item.operation.ruleId}:${item.userId}:${item.courseId}`,
        );
      }
    }

    const offlineActiveSet = new Set<string>();
    const offlineRegisteredSessionsMap = new Map<string, string[]>();
    for (const oa of offlineAttendances) {
      const pk = pair(oa.userId, oa.courseId);
      const hasEvidence =
        oa.checkedInAt !== null ||
        oa.checkedOutAt !== null ||
        oa.learnerSignatureKey !== null ||
        ['CHECKED_IN', 'CHECKED_OUT', 'ABSENT', 'EXCUSED'].includes(
          oa.status,
        ) ||
        ['IN_PROGRESS', 'CLOSED'].includes(oa.sessionStatus);
      if (hasEvidence) {
        offlineActiveSet.add(pk);
      } else if (oa.status === 'REGISTERED' && oa.sessionStatus === 'SCHEDULED') {
        const list = offlineRegisteredSessionsMap.get(pk) ?? [];
        list.push(oa.sessionId);
        offlineRegisteredSessionsMap.set(pk, list);
      }
    }

    const decisions: Array<{
      item: (typeof batchItems)[number];
      enrollment: (typeof enrollments)[number] | undefined;
      decision: ReturnType<typeof evaluateSmartRevokePairDecision>;
    }> = [];

    for (const item of batchItems) {
      const pk = pair(item.userId, item.courseId);
      const enrollment = enrollmentMap.get(pk);
      if (!enrollment) {
        decisions.push({
          item,
          enrollment: undefined,
          decision: {
            itemStatus: 'SKIPPED',
            actionTaken: 'SKIPPED_NOT_ACTIVE',
            reasonCode: 'ENROLLMENT_NOT_FOUND',
            primaryProtectionCategory: null,
            protectionReasons: [],
            needsManualRetention: false,
            releaseOfflineSessionIds: [],
            requiresFreshConsent: false,
          },
        });
        continue;
      }

      const enrSources = sourcesByEnrollmentId.get(enrollment.id) ?? [];
      const userMeta = userMetaMap.get(item.userId);
      const validOtherSources: string[] = [];
      let hasLegacyUnknown = false;

      for (const src of enrSources) {
        if (src.assignmentRuleId === op.ruleId) continue;
        if (
          src.assignmentRuleId &&
          withdrawnOtherRulePairs.has(
            `${src.assignmentRuleId}:${item.userId}:${item.courseId}`,
          )
        ) {
          continue;
        }
        if (src.sourceType === 'LEGACY_UNKNOWN') {
          hasLegacyUnknown = true;
          continue;
        }
        if (
          isSourceAuthoritativelyValid(
            src,
            item.userId,
            enrollment.course,
            userMeta,
            allUnits,
          )
        ) {
          validOtherSources.push(src.sourceKey);
        }
      }

      let decision = evaluateSmartRevokePairDecision({
        enrollmentStatus: enrollment.status as EnrollmentStatus,
        cancellationReason:
          enrollment.cancellationReason as EnrollmentCancellationReason | null,
        actionMode,
        offlineSeatConsent: op.offlineSeatConsent,
        validOtherSources,
        hasLegacyUnknown,
        hasCompletedOrCertified:
          certSet.has(pk) || enrollment.progress >= 100,
        hasOfflineActiveOrAttended: offlineActiveSet.has(pk),
        registeredOfflineSessionIds:
          offlineRegisteredSessionsMap.get(pk) ?? [],
        hasActiveAssessmentTimer: timerSet.has(pk),
        hasAssessmentAttempt: attemptSet.has(pk),
        hasHomeworkSubmission: homeworkSet.has(pk),
        hasInProgressLearning:
          videoSet.has(pk) || enrollment.progress > 0,
      });

      if (decision.requiresFreshConsent) {
        return this.pauseForReviewInTx(
          tx,
          op,
          workerId,
          'OFFLINE_SEAT_CONSENT_REQUIRED',
          'An offline session seat registration was detected after preview; fresh confirmation with offline seat consent is required.',
        );
      }

      const previewItem = previewOutcomeMap.get(pk);
      const inApprovedDestructiveScope =
        previewItem?.pairOutcome === 'REVOKE_CANDIDATE' ||
        (op.offlineSeatConsent &&
          previewItem?.primaryProtectionCategory === 'OFFLINE_REGISTERED_SEAT');
      if (
        decision.itemStatus === 'APPLIED' &&
        op.previewId &&
        !inApprovedDestructiveScope
      ) {
        decision = {
          itemStatus: 'RETAINED',
          actionTaken: 'CREATED_MANUAL_RETENTION',
          reasonCode: 'OUTSIDE_APPROVED_PREVIEW_SCOPE',
          primaryProtectionCategory: decision.primaryProtectionCategory,
          protectionReasons: decision.protectionReasons,
          needsManualRetention: true,
          releaseOfflineSessionIds: [],
          requiresFreshConsent: false,
        };
      }

      decisions.push({ item, enrollment, decision });
    }

    const sessionIdsToLock = [
      ...new Set(
        decisions.flatMap((d) => d.decision.releaseOfflineSessionIds),
      ),
    ].sort();
    if (sessionIdsToLock.length > 0) {
      await tx.$queryRaw`
        SELECT "id" FROM "OfflineSession"
        WHERE "id" = ANY(${sessionIdsToLock}::text[])
        ORDER BY "id" ASC
        FOR UPDATE
      `;
    }

    let appliedCount = 0;
    let skippedCount = 0;
    const retainedEnrollmentIds: string[] = [];
    const revokedEnrollmentIds: string[] = [];
    const retentionEnrollmentIds: string[] = [];
    const sourceRevokeEnrollmentIds: string[] = [];
    const sourceRevokeReasons: string[] = [];
    const seatsReleasedByItemId = new Map<string, number>();

    for (const { item, enrollment, decision } of decisions) {
      let offlineSeatsReleased = 0;
      if (enrollment) {
        sourceRevokeEnrollmentIds.push(enrollment.id);
        sourceRevokeReasons.push(decision.actionTaken);

        if (
          decision.itemStatus === 'APPLIED' &&
          decision.releaseOfflineSessionIds.length > 0
        ) {
          const liveAttendances = await tx.offlineAttendance.findMany({
            where: {
              sessionId: { in: decision.releaseOfflineSessionIds },
              userId: enrollment.userId,
            },
            select: {
              id: true,
              status: true,
              checkedInAt: true,
              checkedOutAt: true,
              learnerSignatureKey: true,
            },
          });
          const hasChangedToProtected = liveAttendances.some(
            (oa) =>
              oa.status !== 'REGISTERED' ||
              oa.checkedInAt !== null ||
              oa.checkedOutAt !== null ||
              oa.learnerSignatureKey !== null,
          );
          if (hasChangedToProtected) {
            return this.pauseForReviewInTx(
              tx,
              op,
              workerId,
              'OFFLINE_ATTENDANCE_DRIFT',
              'Learner checked in or signed attendance after preview; operation paused for review.',
            );
          }
          const cancelledSeats = await tx.offlineAttendance.updateMany({
            where: {
              sessionId: { in: decision.releaseOfflineSessionIds },
              userId: enrollment.userId,
              status: 'REGISTERED',
              checkedInAt: null,
              checkedOutAt: null,
              learnerSignatureKey: null,
            },
            data: {
              status: 'CANCELLED',
              updatedById: actingAdminId,
              note: 'Cancelled by Smart Revoke',
            },
          });
          offlineSeatsReleased = cancelledSeats.count;
        }

        if (decision.needsManualRetention) {
          retentionEnrollmentIds.push(enrollment.id);
        }

        if (decision.itemStatus === 'APPLIED') {
          revokedEnrollmentIds.push(enrollment.id);
          appliedCount += 1;
        } else {
          if (enrollment.status === 'ACTIVE') {
            retainedEnrollmentIds.push(enrollment.id);
          }
          if (decision.itemStatus === 'SKIPPED') {
            skippedCount += 1;
          }
        }
      } else {
        skippedCount += 1;
      }
      seatsReleasedByItemId.set(item.id, offlineSeatsReleased);
    }

    if (sourceRevokeEnrollmentIds.length > 0 && op.ruleId) {
      await tx.$executeRaw`
        WITH target_sources AS (
          SELECT * FROM unnest(
            ${sourceRevokeEnrollmentIds}::text[],
            ${sourceRevokeReasons}::text[]
          ) AS t(enrollment_id, revoke_reason)
        )
        UPDATE "EnrollmentSource" es
        SET
          "status" = 'REVOKED'::"EnrollmentSourceStatus",
          "revokedById" = ${actingAdminId ?? null}::text,
          "revokedAt" = ${now},
          "revokeReason" = ts.revoke_reason,
          "updatedAt" = ${now}
        FROM target_sources ts
        WHERE es."enrollmentId" = ts.enrollment_id
          AND es."assignmentRuleId" = ${op.ruleId}
          AND es."status" = 'ACTIVE'::"EnrollmentSourceStatus"
          AND es."organizationId" = ${academic}
      `;
    }

    if (retentionEnrollmentIds.length > 0) {
      const uniqueRetentionIds = [...new Set(retentionEnrollmentIds)].sort();
      const retentionKey = `MANUAL_RETENTION:${op.id}`;
      await tx.$executeRaw`
        INSERT INTO "EnrollmentSource" (
          "id",
          "enrollmentId",
          "organizationId",
          "sourceType",
          "status",
          "sourceKey",
          "programId",
          "grantedById",
          "grantedAt",
          "createdAt",
          "updatedAt"
        )
        SELECT
          gen_random_uuid()::text,
          eid,
          ${academic},
          'MANUAL_RETENTION'::"EnrollmentSourceType",
          'ACTIVE'::"EnrollmentSourceStatus",
          ${retentionKey},
          ${rule.programId ?? null}::text,
          ${actingAdminId ?? null}::text,
          ${now},
          ${now},
          ${now}
        FROM unnest(${uniqueRetentionIds}::text[]) AS eid
        ON CONFLICT ("enrollmentId", "sourceKey") DO UPDATE SET
          "status" = 'ACTIVE'::"EnrollmentSourceStatus",
          "programId" = COALESCE(EXCLUDED."programId", "EnrollmentSource"."programId"),
          "grantedById" = COALESCE(EXCLUDED."grantedById", "EnrollmentSource"."grantedById"),
          "revokedAt" = NULL,
          "revokedById" = NULL,
          "revokeReason" = NULL,
          "updatedAt" = EXCLUDED."updatedAt"
      `;
    }

    if (revokedEnrollmentIds.length > 0) {
      const uniqueRevokedIds = [...new Set(revokedEnrollmentIds)].sort();
      await tx.$executeRaw`
        UPDATE "Enrollment"
        SET
          "status" = 'CANCELLED'::"EnrollmentStatus",
          "cancellationReason" = 'SMART_REVOKE'::"EnrollmentCancellationReason",
          "cancelledAt" = ${now},
          "cancelledById" = ${actingAdminId ?? null}::text,
          "assignmentRuleId" = CASE
            WHEN "assignmentRuleId" = ${op.ruleId} THEN NULL
            ELSE "assignmentRuleId"
          END,
          "updatedAt" = ${now}
        WHERE "id" = ANY(${uniqueRevokedIds}::text[])
      `;
    }

    const dueByPair = new Map<string, Date | null>();
    if (retainedEnrollmentIds.length > 0) {
      const retainedSet = new Set(retainedEnrollmentIds);
      const retainedEnrollments = enrollments.filter((e) =>
        retainedSet.has(e.id),
      );
      const retainedCourseIds = [
        ...new Set(retainedEnrollments.map((e) => e.courseId)),
      ].sort();
      const retainedUserIds = [
        ...new Set(retainedEnrollments.map((e) => e.userId)),
      ].sort();
      await tx.enrollment.updateMany({
        where: {
          id: { in: retainedEnrollmentIds },
          assignmentRuleId: op.ruleId,
        },
        data: { assignmentRuleId: null },
      });
      await recalculateEnrollmentDeadlinesForCourses(
        tx,
        retainedCourseIds,
        retainedUserIds,
      );
      const updatedDues = await tx.enrollment.findMany({
        where: { id: { in: retainedEnrollmentIds } },
        select: { userId: true, courseId: true, dueAt: true },
      });
      for (const u of updatedDues) {
        dueByPair.set(pair(u.userId, u.courseId), u.dueAt);
      }
    }

    if (decisions.length > 0) {
      const bulkItemIds = decisions.map((d) => d.item.id);
      const bulkStatuses = decisions.map((d) => d.decision.itemStatus);
      const bulkActions = decisions.map((d) => d.decision.actionTaken);
      const bulkReasons = decisions.map((d) => d.decision.reasonCode);
      const bulkSeats = decisions.map(
        (d) => seatsReleasedByItemId.get(d.item.id) ?? 0,
      );
      const bulkPrevDue = decisions.map((d) =>
        d.enrollment?.dueAt ? d.enrollment.dueAt.toISOString() : null,
      );
      const bulkNextDue = decisions.map((d) => {
        if (d.decision.itemStatus === 'APPLIED') return null;
        const pk = pair(d.item.userId, d.item.courseId);
        const nextDue = dueByPair.has(pk)
          ? dueByPair.get(pk)
          : (d.enrollment?.dueAt ?? null);
        return nextDue ? nextDue.toISOString() : null;
      });

      await tx.$executeRaw`
        WITH bulk_items AS (
          SELECT * FROM unnest(
            ${bulkItemIds}::text[],
            ${bulkStatuses}::text[],
            ${bulkActions}::text[],
            ${bulkReasons}::text[],
            ${bulkSeats}::integer[],
            ${bulkPrevDue}::text[],
            ${bulkNextDue}::text[]
          ) AS t(id, status, action_taken, reason_code, seats_released, prev_due, next_due)
        )
        UPDATE "AssignmentOperationItem" item
        SET
          "status" = b.status::"AssignmentOperationItemStatus",
          "actionTaken" = b.action_taken,
          "reasonCode" = b.reason_code,
          "offlineSeatsReleased" = b.seats_released,
          "previousDueAt" = b.prev_due::timestamptz,
          "nextDueAt" = b.next_due::timestamptz,
          "attempts" = item."attempts" + 1,
          "lastFenceToken" = ${op.fenceToken},
          "processedAt" = ${now},
          "updatedAt" = ${now}
        FROM bulk_items b
        WHERE item."id" = b.id
          AND item."operationId" = ${op.id}
      `;
    }

    const counts = await this.recomputeCounts(tx, op.id);
    const allItemsResolved =
      counts.pending === 0 &&
      counts.processing === 0 &&
      counts.retrying === 0 &&
      counts.failed === 0;
    const lastItemId =
      batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor;

    if (allItemsResolved) {
      const proposedConfig = (op.proposedConfig ?? {}) as {
        courseIds?: string[];
      };
      const opCourseIds = Array.isArray(proposedConfig.courseIds)
        ? proposedConfig.courseIds
        : [];
      const missingCount =
        opCourseIds.length > 0
          ? await tx.$queryRaw<Array<{ id: string }>>`
              SELECT e."id"
              FROM "Enrollment" e
              INNER JOIN "Course" c ON c."id" = e."courseId"
              WHERE e."courseId" = ANY(${opCourseIds}::text[])
                AND e."status" = 'ACTIVE'
                AND c."organizationId" = ${academic}
                AND NOT EXISTS (
                  SELECT 1 FROM "AssignmentOperationItem" existing
                  WHERE existing."operationId" = ${op.id}
                    AND existing."userId" = e."userId"
                    AND existing."courseId" = e."courseId"
                )
              LIMIT 1
            `
          : [];
      if (missingCount.length === 0) {
        const fin = await this.finalizeOperationInTx(
          tx,
          op,
          workerId,
          counts,
        );
        return {
          operationId: op.id,
          status: fin.status,
          processedItems: batchItems.length,
          appliedItems: appliedCount,
          skippedItems: skippedCount,
          fenced: fin.fenced,
          needsReview: fin.needsReview,
          completed: fin.completed,
        };
      }
    }

    await tx.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "status" = 'PROCESSING'::"AssignmentOperationStatus",
        "appliedCount" = ${counts.applied},
        "retainedCount" = ${counts.retained},
        "protectedCount" = ${counts.protected},
        "skippedCount" = ${counts.skipped},
        "failedCount" = ${counts.failed},
        "checkpointCursor" = ${lastItemId},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "id" = ${op.id}
        AND "leaseOwner" = ${workerId}
        AND "fenceToken" = ${op.fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;

    return {
      operationId: op.id,
      status: 'PROCESSING',
      processedItems: batchItems.length,
      appliedItems: appliedCount,
      skippedItems: skippedCount,
      fenced: false,
      needsReview: false,
      completed: false,
    };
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
        {
          requestId: req.id,
          workerId,
          fenceToken: req.fenceToken,
        },
      );
      return { completed: true, fenced: false, reconciledCount };
    } catch (error) {
      if (error instanceof ReconciliationFencedError) {
        return { completed: false, fenced: true, reconciledCount: 0 };
      }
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
