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
  AssignmentPolicy,
  AssignmentReconciliationRequest,
  AssignmentTargetType,
  EnrollmentCancellationReason,
  EnrollmentSourceType,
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
  ruleSourceMeta,
} from '../../enrollments/enrollment-sources';
import {
  ConfirmDeleteAssignmentOperationDto,
  ConfirmEditAssignmentOperationDto,
  CreateDeadlineReconcileOperationDto,
  OperationItemsQueryDto,
  RetryAssignmentOperationDto,
} from './assignment-operations.dto';
import {
  EnrollmentTargetsService,
  ReconciliationFencedError,
} from './enrollment-targets.service';
import {
  DeleteAssignmentMode,
  evaluateSmartRevokePairDecision,
  expandOrgUnitTree,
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

        const consentedOfflineSeats = dto.offlineSeatConsent
          ? await this.buildConsentedOfflineSeatsSnapshot(db, preview.id)
          : [];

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
            consentedOfflineSeats:
              consentedOfflineSeats as unknown as Prisma.InputJsonValue,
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

  async createEditRuleOperation(
    actor: SessionActor,
    ruleId: string,
    dto: ConfirmEditAssignmentOperationDto,
  ) {
    const preview = await this.db.assignmentChangePreview.findFirst({
      where: {
        id: dto.previewId,
        organizationId: academic,
        targetRuleId: ruleId,
        actionType: 'EDIT',
      },
    });
    if (!preview) {
      throw new NotFoundException('Assignment edit preview not found');
    }
    if (preview.actorId !== actor.id) {
      throw new ForbiddenException('Preview belongs to another administrator.');
    }
    if (preview.consumedAt || preview.operationId) {
      throw new ConflictException({
        code: 'PREVIEW_ALREADY_CONSUMED',
        message: 'This preview snapshot has already been confirmed.',
      });
    }
    if (preview.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_EXPIRED',
        message: 'Preview snapshot has expired. Please refresh preview.',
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

    const removalMode = dto.removalMode ?? 'RETAIN_ENROLLMENTS';
    const previewSummary = (preview.summaryJson ?? {}) as {
      potentialNewGrants?: number;
      potentiallyRevocable?: number;
      offlineImpact?: { registeredSeatPairs?: number };
    };
    const registeredSeatPairs =
      previewSummary.offlineImpact?.registeredSeatPairs ?? 0;
    if (
      removalMode === 'REVOKE_ELIGIBLE' &&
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

    const canonicalProposed = await this.canonicalizeEditPayload(
      this.db,
      precheckRule,
      dto.proposedPayload,
    );
    const proposedPayloadHash = this.hashPayload(canonicalProposed);
    if (proposedPayloadHash !== preview.proposedPayloadHash) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PAYLOAD_CHANGED',
        message: 'Proposed payload does not match the previewed configuration.',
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
        driftedRequest,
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
        canonicalProposed.policy === 'AUTO_ENROLL'
          ? this.db.enrollmentRequest.findFirst({
              where: {
                updatedAt: { gt: preview.createdAt },
                OR: [
                  { courseId: { in: precheckCourseIds } },
                  ...(precheckRule.programId
                    ? [{ programId: precheckRule.programId }]
                    : []),
                ],
              },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);
      if (
        driftedCourse ||
        driftedEnrollment ||
        driftedAttendance ||
        driftedOtherRule ||
        driftedRequest
      ) {
        throw new ConflictException({
          code: 'PREVIEW_STALE',
          reason: 'PREVIEW_DRIFT_DETECTED',
          message:
            'Affected courses, enrollments, requests, or rules changed since preview creation.',
        });
      }
    }

    const requiresCreatePermission =
      (previewSummary.potentialNewGrants ?? 0) > 0 ||
      (canonicalProposed.policy === 'AUTO_ENROLL' &&
        (precheckRule.policy !== 'AUTO_ENROLL' ||
          canonicalProposed.targetType !== precheckRule.targetType ||
          this.hashPayload({ ids: canonicalProposed.orgUnitIds }) !==
            this.hashPayload({
              ids: this.sortedStringList(precheckRule.orgUnitIds),
            }) ||
          this.hashPayload({ ids: canonicalProposed.roleIds }) !==
            this.hashPayload({
              ids: this.sortedStringList(precheckRule.roleIds),
            }) ||
          this.hashPayload({ ids: canonicalProposed.userIds }) !==
            this.hashPayload({
              ids: this.sortedStringList(precheckRule.userIds),
            })));
    const requiresDeletePermission = removalMode === 'REVOKE_ELIGIBLE';

    const payloadHash = this.hashPayload({
      type: 'EDIT_RULE',
      ruleId,
      expectedRevision: dto.expectedRevision,
      previewId: dto.previewId,
      previewHash: dto.previewHash,
      removalMode,
      offlineSeatConsent: Boolean(dto.offlineSeatConsent),
      proposedPayloadHash,
    });

    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      'update',
      async (db, dbActor) => {
        if (
          requiresCreatePermission &&
          !hasPermission(dbActor, 'course_assignment', 'create')
        ) {
          throw new ForbiddenException(
            'course_assignment:create permission is required to expand learning grants.',
          );
        }
        if (
          requiresDeletePermission &&
          !hasPermission(dbActor, 'course_assignment', 'delete')
        ) {
          throw new ForbiddenException(
            'course_assignment:delete permission is required for Smart Revoke.',
          );
        }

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
            policy: AssignmentPolicy;
            targetType: AssignmentTargetType;
            orgUnitIds: Prisma.JsonValue;
            roleIds: Prisma.JsonValue;
            userIds: Prisma.JsonValue;
            courseId: string | null;
            programId: string | null;
          }>
        >`
          SELECT "id", "revision", "note", "dueAt", "policy", "targetType", "orgUnitIds", "roleIds", "userIds", "courseId", "programId"
          FROM "CourseAssignmentRule"
          WHERE "id" = ${ruleId}
          FOR UPDATE
        `;
        const rule = lockedRuleRows[0];
        if (!rule) {
          throw new ConflictException({
            code: 'PREVIEW_STALE',
            reason: 'RULE_DELETED',
            message: 'Assignment rule no longer exists.',
          });
        }
        if (rule.revision !== dto.expectedRevision) {
          throw new ConflictException({
            code: 'PREVIEW_STALE',
            reason: 'RULE_REVISION_CHANGED',
            message: 'Assignment rule revision has changed since preview.',
          });
        }
        await this.assertNoActiveRuleOperation(db, ruleId);
        await this.assertNoDuplicateRule(
          db,
          rule.id,
          rule.courseId,
          rule.programId,
          canonicalProposed,
        );

        const lockedPreview = await db.$queryRaw<
          Array<{
            id: string;
            consumedAt: Date | null;
            operationId: string | null;
            expiresAt: Date;
            previewHash: string;
          }>
        >`
          SELECT "id", "consumedAt", "operationId", "expiresAt", "previewHash"
          FROM "AssignmentChangePreview"
          WHERE "id" = ${dto.previewId}
          FOR UPDATE
        `;
        const pRow = lockedPreview[0];
        if (!pRow || pRow.consumedAt || pRow.operationId) {
          throw new ConflictException({
            code: 'PREVIEW_ALREADY_CONSUMED',
            message: 'This preview snapshot has already been confirmed.',
          });
        }

        const courseIds = await this.targets.courses(
          db,
          rule.courseId,
          rule.programId,
        );

        const consentedOfflineSeats =
          removalMode === 'REVOKE_ELIGIBLE' && dto.offlineSeatConsent
            ? await this.buildConsentedOfflineSeatsSnapshot(db, preview.id)
            : [];

        const operation = await db.assignmentOperation.create({
          data: {
            organizationId: academic,
            type: 'EDIT_RULE',
            source: 'ADMIN',
            ruleId: rule.id,
            targetRuleId: rule.id,
            ruleRevision: rule.revision,
            actorId: actor.id,
            authorizedById: actor.id,
            previewId: preview.id,
            previewHash: preview.previewHash,
            actionMode: removalMode,
            offlineSeatConsent:
              removalMode === 'REVOKE_ELIGIBLE' &&
              Boolean(dto.offlineSeatConsent),
            consentedOfflineSeats:
              consentedOfflineSeats as unknown as Prisma.InputJsonValue,
            idempotencyKey: dto.idempotencyKey,
            payloadHash,
            proposedConfig: {
              ...canonicalProposed,
              removalMode,
              offlineSeatConsent:
                removalMode === 'REVOKE_ELIGIBLE' &&
                Boolean(dto.offlineSeatConsent),
              previewId: preview.id,
              previewHash: preview.previewHash,
              courseIds,
              requiresCreatePermission,
              requiresDeletePermission,
            },
            beforeState: {
              note: rule.note,
              dueAt: rule.dueAt?.toISOString() ?? null,
              revision: rule.revision,
              policy: rule.policy,
              targetType: rule.targetType,
              orgUnitIds: this.sortedStringList(rule.orgUnitIds),
              roleIds: this.sortedStringList(rule.roleIds),
              userIds: this.sortedStringList(rule.userIds),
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
              type: 'EDIT_RULE',
              ruleId: rule.id,
              ruleRevision: rule.revision,
              previewId: preview.id,
              previewHash: preview.previewHash,
              removalMode,
              offlineSeatConsent:
                removalMode === 'REVOKE_ELIGIBLE' &&
                Boolean(dto.offlineSeatConsent),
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

  async getRemainingImpactPreview(id: string) {
    const op = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
    });
    if (!op) throw new NotFoundException('Assignment operation not found');

    const remainingItems = await this.db.assignmentOperationItem.findMany({
      where: {
        operationId: op.id,
        status: { in: ['PENDING', 'RETRY_PENDING', 'FAILED', 'PROCESSING'] },
      },
      orderBy: [{ userId: 'asc' }, { courseId: 'asc' }],
      select: {
        id: true,
        userId: true,
        courseId: true,
        enrollmentId: true,
        status: true,
        pairOutcome: true,
      },
    });

    const consentedMap = this.buildConsentedOfflineMap(op);
    const newlyAddedOfflineSeats: Array<{
      userId: string;
      courseId: string;
      enrollmentId: string | null;
      sessionIds: string[];
      seats: Array<{
        sessionId: string;
        attendanceId: string;
        updatedAtMs: number;
      }>;
    }> = [];
    const attendedDriftPairs: Array<{
      userId: string;
      courseId: string;
      sessionIds: string[];
    }> = [];

    if (remainingItems.length > 0) {
      const userIds = [...new Set(remainingItems.map((i) => i.userId))];
      const courseIds = [...new Set(remainingItems.map((i) => i.courseId))];
      const attendances = await this.db.$queryRaw<
        Array<{
          id: string;
          updatedAt: Date;
          userId: string;
          courseId: string;
          sessionId: string;
          status: string;
          checkedInAt: Date | null;
          checkedOutAt: Date | null;
          learnerSignatureKey: string | null;
        }>
      >`
        SELECT oa."id", oa."updatedAt", oa."userId", os."courseId", oa."sessionId", oa."status",
               oa."checkedInAt", oa."checkedOutAt", oa."learnerSignatureKey"
        FROM "OfflineAttendance" oa
        INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
        WHERE oa."userId" = ANY(${userIds}::text[])
          AND os."courseId" = ANY(${courseIds}::text[])
          AND oa."status" <> 'CANCELLED'
      `;

      const regByPair = new Map<
        string,
        Array<{ sessionId: string; attendanceId: string; updatedAtMs: number }>
      >();
      const attByPair = new Map<string, string[]>();
      for (const oa of attendances) {
        const pk = `${oa.userId}:${oa.courseId}`;
        if (
          oa.status === 'REGISTERED' &&
          oa.checkedInAt === null &&
          oa.checkedOutAt === null &&
          oa.learnerSignatureKey === null
        ) {
          const list = regByPair.get(pk) ?? [];
          list.push({
            sessionId: oa.sessionId,
            attendanceId: oa.id,
            updatedAtMs: oa.updatedAt.getTime(),
          });
          regByPair.set(pk, list);
        } else {
          const list = attByPair.get(pk) ?? [];
          list.push(oa.sessionId);
          attByPair.set(pk, list);
        }
      }

      for (const item of remainingItems) {
        const pk = `${item.userId}:${item.courseId}`;
        const regSeats = (regByPair.get(pk) ?? []).sort((a, b) =>
          a.sessionId.localeCompare(b.sessionId) ||
          a.attendanceId.localeCompare(b.attendanceId),
        );
        const regSessions = [...new Set(regSeats.map((s) => s.sessionId))].sort();
        const attSessions = [...new Set(attByPair.get(pk) ?? [])].sort();
        if (attSessions.length > 0) {
          attendedDriftPairs.push({
            userId: item.userId,
            courseId: item.courseId,
            sessionIds: attSessions,
          });
        }
        const consentedEntry = consentedMap.get(pk);
        const unconsented = regSeats.filter(
          (seat) => !this.hasBoundSeatConsent(op.offlineSeatConsent, consentedEntry, seat),
        );
        if (unconsented.length > 0) {
          newlyAddedOfflineSeats.push({
            userId: item.userId,
            courseId: item.courseId,
            enrollmentId: item.enrollmentId,
            sessionIds: regSessions,
            seats: regSeats,
          });
        }
      }
    }

    const remainingPreviewHash = this.hashPayload({
      operationId: op.id,
      status: op.status,
      failureCode: op.failureCode,
      remainingItemIds: remainingItems.map((i) => i.id),
      newlyAddedOfflineSeats,
      attendedDriftPairs,
    });

    return {
      operationId: op.id,
      type: op.type,
      status: op.status,
      failureCode: op.failureCode,
      remainingCount: remainingItems.length,
      remainingPreviewHash,
      requiresRenewedOfflineConsent:
        (op.actionMode === 'DELETE_RULE_REVOKE_ELIGIBLE' ||
          op.actionMode === 'REVOKE_ELIGIBLE') &&
        newlyAddedOfflineSeats.length > 0,
      newlyAddedOfflineSeats,
      attendedDriftPairs,
    };
  }

  async retryOperation(
    actor: SessionActor,
    id: string,
    dto?: RetryAssignmentOperationDto,
  ) {
    const existingMeta = await this.db.assignmentOperation.findFirst({
      where: { id, organizationId: academic },
      select: { type: true, proposedConfig: true, actionMode: true },
    });
    const requiredActions = existingMeta
      ? this.requiredActionsForOperation(existingMeta)
      : (['update'] as const);
    return this.rbac.mutateAcademic(
      actor,
      'course_assignment',
      requiredActions[0],
      async (db, dbActor) => {
        for (const action of requiredActions) {
          if (!hasPermission(dbActor, 'course_assignment', action)) {
            throw new ForbiddenException(
              `course_assignment:${action} permission is required to retry this operation.`,
            );
          }
        }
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

        let nextOfflineSeatConsent = op.offlineSeatConsent;
        let nextConsentedOfflineSeats = this.parseConsentedOfflineSeats(op);

        if (
          op.status === 'NEEDS_REVIEW' &&
          op.failureCode === 'OFFLINE_SEAT_CONSENT_REQUIRED'
        ) {
          const remainingPreview = await this.getRemainingImpactPreview(op.id);
          if (remainingPreview.requiresRenewedOfflineConsent) {
            if (!dto?.remainingPreviewHash) {
              throw new BadRequestException({
                code: 'REMAINING_PREVIEW_REQUIRED',
                message:
                  'Remaining-impact preview hash is required to retry after offline seat drift.',
              });
            }
            if (
              dto.remainingPreviewHash !== remainingPreview.remainingPreviewHash
            ) {
              throw new ConflictException({
                code: 'PREVIEW_STALE',
                reason: 'REMAINING_PREVIEW_STALE',
                message:
                  'Remaining impact changed since preview; please refresh remaining-impact preview.',
              });
            }
            if (dto.renewedOfflineSeatConsent !== true) {
              throw new BadRequestException({
                code: 'OFFLINE_SEAT_CONSENT_REQUIRED',
                message:
                  'Explicit renewed offline seat consent is required for the newly detected seats.',
              });
            }
            nextOfflineSeatConsent = true;
            const merged = new Map<
              string,
              {
                sessionIds: Set<string>;
                seats: Map<
                  string,
                  {
                    sessionId: string;
                    attendanceId: string;
                    updatedAtMs: number;
                  }
                >;
              }
            >();
            for (const entry of nextConsentedOfflineSeats) {
              const seatMap = new Map<
                string,
                {
                  sessionId: string;
                  attendanceId: string;
                  updatedAtMs: number;
                }
              >();
              for (const s of entry.seats ?? []) {
                seatMap.set(`${s.sessionId}:${s.attendanceId}:${s.updatedAtMs}`, s);
              }
              merged.set(`${entry.userId}:${entry.courseId}`, {
                sessionIds: new Set(entry.sessionIds),
                seats: seatMap,
              });
            }
            for (const seat of remainingPreview.newlyAddedOfflineSeats) {
              const pk = `${seat.userId}:${seat.courseId}`;
              const bucket = merged.get(pk) ?? {
                sessionIds: new Set<string>(),
                seats: new Map(),
              };
              for (const sid of seat.sessionIds) bucket.sessionIds.add(sid);
              for (const s of seat.seats) {
                bucket.seats.set(
                  `${s.sessionId}:${s.attendanceId}:${s.updatedAtMs}`,
                  s,
                );
              }
              merged.set(pk, bucket);
            }
            nextConsentedOfflineSeats = [...merged.entries()].map(
              ([pk, bucket]) => {
                const [userId, courseId] = pk.split(':');
                return {
                  userId,
                  courseId,
                  sessionIds: [...bucket.sessionIds].sort(),
                  seats: [...bucket.seats.values()].sort(
                    (a, b) =>
                      a.sessionId.localeCompare(b.sessionId) ||
                      a.attendanceId.localeCompare(b.attendanceId) ||
                      a.updatedAtMs - b.updatedAtMs,
                  ),
                };
              },
            );
          }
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
            offlineSeatConsent: nextOfflineSeatConsent,
            consentedOfflineSeats:
              nextConsentedOfflineSeats as unknown as Prisma.InputJsonValue,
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
    const requiredActions = this.requiredActionsForOperation(op);
    const missingAction = requiredActions.find(
      (action) =>
        !actorUser || !hasPermission(actorUser, 'course_assignment', action),
    );
    if (!actorUser || missingAction) {
      return {
        ok: false,
        code: 'ACTOR_PERMISSION_REVOKED',
        message: `Operation actor is inactive, lacks academic membership, or lost course_assignment:${missingAction ?? 'update'}.`,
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
      Array<{
        id: string;
        revision: number;
        courseId: string | null;
        programId: string | null;
      }>
    >`
      SELECT "id", "revision", "courseId", "programId" FROM "CourseAssignmentRule"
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
    } else if (op.type === 'EDIT_RULE') {
      const editCfg = (op.proposedConfig ?? {}) as {
        targetType: AssignmentTargetType;
        orgUnitIds: string[];
        roleIds: string[];
        userIds: string[];
        policy: AssignmentPolicy;
        dueAt: string | null;
        note: string | null;
      };
      try {
        await this.assertNoDuplicateRule(
          tx,
          rule.id,
          rule.courseId,
          rule.programId,
          editCfg,
        );
      } catch (error) {
        if (error instanceof ConflictException) {
          return this.pauseForReviewInTx(
            tx,
            op,
            workerId,
            'DUPLICATE_ASSIGNMENT_RULE',
            'Another rule with the exact same target, policy, deadline, and note already exists.',
          );
        }
        throw error;
      }
      await tx.courseAssignmentRule.updateMany({
        where: { id: op.ruleId, revision: rule.revision },
        data: {
          targetType: editCfg.targetType,
          orgUnitIds: editCfg.orgUnitIds ?? [],
          roleIds: editCfg.roleIds ?? [],
          userIds: editCfg.userIds ?? [],
          policy: editCfg.policy,
          dueAt: nextDueAt,
          note: nextNote,
          revision: { increment: 1 },
        },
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
            op.type === 'EDIT_RULE' && op.previewId
              ? await tx.$queryRaw<
                  Array<{
                    id: string | null;
                    userId: string;
                    courseId: string;
                    dueAt: Date | null;
                    proposedDueAt: Date | null;
                    pairOutcome: string | null;
                  }>
                >`
                  SELECT
                    e."id" AS id,
                    pi."userId",
                    pi."courseId",
                    pi."currentDueAt" AS "dueAt",
                    pi."proposedDueAt",
                    pi."pairOutcome"
                  FROM "AssignmentChangePreviewItem" pi
                  LEFT JOIN "Enrollment" e
                    ON e."userId" = pi."userId"
                   AND e."courseId" = pi."courseId"
                  WHERE pi."previewId" = ${op.previewId}
                    AND (
                      ${cursorUserId ?? null}::text IS NULL
                      OR (pi."userId", pi."courseId") > (${cursorUserId ?? ''}, ${cursorCourseId ?? ''})
                    )
                  ORDER BY pi."userId" ASC, pi."courseId" ASC
                  LIMIT ${chunkSize}
                `
              : courseIds.length > 0
                ? await tx.$queryRaw<
                    Array<{
                      id: string | null;
                      userId: string;
                      courseId: string;
                      dueAt: Date | null;
                      proposedDueAt?: Date | null;
                      pairOutcome?: string | null;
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
            const candProposedDueAts = candidates.map((c) =>
              c.proposedDueAt ? c.proposedDueAt.toISOString() : null,
            );
            const candOutcomes = candidates.map((c) => c.pairOutcome ?? null);

            await tx.$executeRaw`
              INSERT INTO "AssignmentOperationItem" (
                "id",
                "operationId",
                "organizationId",
                "userId",
                "courseId",
                "enrollmentId",
                "status",
                "pairOutcome",
                "previousDueAt",
                "nextDueAt",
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
                t.pair_outcome,
                t.due_at::timestamptz,
                t.next_due_at::timestamptz,
                timezone('UTC', CURRENT_TIMESTAMP),
                timezone('UTC', CURRENT_TIMESTAMP)
              FROM unnest(
                ${candUserIds}::text[],
                ${candCourseIds}::text[],
                ${candEnrollmentIds}::text[],
                ${candOutcomes}::text[],
                ${candDueAts}::text[],
                ${candProposedDueAts}::text[]
              ) AS t(user_id, course_id, enrollment_id, pair_outcome, due_at, next_due_at)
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

          if (op.type === 'EDIT_RULE') {
            return this.processEditRuleBatchInTx(
              tx,
              op,
              workerId,
              batchItems.map((bi) => ({
                ...bi,
                previousDueAt: null,
                pairOutcome: null,
              })),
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
          updatedAt: Date;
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
          oa."updatedAt",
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
              in: [
                'DELETE_RULE_KEEP_ENROLLMENTS',
                'DELETE_RULE_REVOKE_ELIGIBLE',
              ],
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
    const offlineRegisteredSeatsMap = new Map<
      string,
      Array<{ sessionId: string; attendanceId: string; updatedAtMs: number }>
    >();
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
      } else if (
        oa.status === 'REGISTERED' &&
        oa.sessionStatus === 'SCHEDULED'
      ) {
        const list = offlineRegisteredSeatsMap.get(pk) ?? [];
        list.push({
          sessionId: oa.sessionId,
          attendanceId: oa.id,
          updatedAtMs: oa.updatedAt.getTime(),
        });
        offlineRegisteredSeatsMap.set(pk, list);
      }
    }

    const consentedOfflineMap = this.buildConsentedOfflineMap(op);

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

      const registeredSeatsForPair = offlineRegisteredSeatsMap.get(pk) ?? [];
      const registeredForPair = registeredSeatsForPair.map((s) => s.sessionId);
      const consentedEntryForPair = consentedOfflineMap.get(pk);
      const pairHasBoundOfflineConsent =
        op.offlineSeatConsent &&
        (registeredSeatsForPair.length === 0 ||
          registeredSeatsForPair.every((seat) =>
            this.hasBoundSeatConsent(
              op.offlineSeatConsent,
              consentedEntryForPair,
              seat,
            ),
          ));

      let decision = evaluateSmartRevokePairDecision({
        enrollmentStatus: enrollment.status as EnrollmentStatus,
        cancellationReason:
          enrollment.cancellationReason as EnrollmentCancellationReason | null,
        actionMode,
        offlineSeatConsent: pairHasBoundOfflineConsent,
        validOtherSources,
        hasLegacyUnknown,
        hasCompletedOrCertified: certSet.has(pk) || enrollment.progress >= 100,
        hasOfflineActiveOrAttended: offlineActiveSet.has(pk),
        registeredOfflineSessionIds: registeredForPair,
        hasActiveAssessmentTimer: timerSet.has(pk),
        hasAssessmentAttempt: attemptSet.has(pk),
        hasHomeworkSubmission: homeworkSet.has(pk),
        hasInProgressLearning: videoSet.has(pk) || enrollment.progress > 0,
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
      ...new Set(decisions.flatMap((d) => d.decision.releaseOfflineSessionIds)),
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
        return d.enrollment?.dueAt ? d.enrollment.dueAt.toISOString() : null;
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
        select: { id: true, dueAt: true },
      });
      for (const u of updatedDues) {
        await tx.assignmentOperationItem.updateMany({
          where: { operationId: op.id, enrollmentId: u.id },
          data: { nextDueAt: u.dueAt },
        });
      }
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
        op.type !== 'EDIT_RULE' && opCourseIds.length > 0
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
        const fin = await this.finalizeOperationInTx(tx, op, workerId, counts);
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

  private requiredActionsForOperation(op: {
    type: AssignmentOperationType;
    proposedConfig: Prisma.JsonValue;
    actionMode: string | null;
  }): Array<'update' | 'create' | 'delete'> {
    if (this.isDeleteOperation(op.type)) {
      return ['delete'];
    }
    if (op.type === 'EDIT_RULE') {
      const cfg = (op.proposedConfig ?? {}) as {
        requiresCreatePermission?: boolean;
        requiresDeletePermission?: boolean;
        removalMode?: string;
      };
      const actions: Array<'update' | 'create' | 'delete'> = ['update'];
      if (cfg.requiresCreatePermission) actions.push('create');
      if (
        cfg.requiresDeletePermission ||
        op.actionMode === 'REVOKE_ELIGIBLE' ||
        cfg.removalMode === 'REVOKE_ELIGIBLE'
      ) {
        actions.push('delete');
      }
      return actions;
    }
    return ['update'];
  }

  private sortedStringList(raw: Prisma.JsonValue | undefined): string[] {
    if (!Array.isArray(raw)) return [];
    return [
      ...new Set(raw.filter((v): v is string => typeof v === 'string')),
    ].sort();
  }

  private async canonicalizeEditPayload(
    db: Db,
    rule: {
      targetType: AssignmentTargetType;
      orgUnitIds: Prisma.JsonValue;
      roleIds: Prisma.JsonValue;
      userIds: Prisma.JsonValue;
      policy: AssignmentPolicy;
      dueAt: Date | null;
      note: string | null;
    },
    rawPayload: Record<string, unknown>,
  ): Promise<{
    action: 'EDIT';
    targetType: AssignmentTargetType;
    orgUnitIds: string[];
    roleIds: string[];
    userIds: string[];
    policy: AssignmentPolicy;
    dueAt: string | null;
    note: string | null;
  }> {
    const targetType =
      (rawPayload.targetType as AssignmentTargetType | undefined) ??
      rule.targetType;
    if (targetType !== 'GROUP' && targetType !== 'INDIVIDUAL') {
      throw new BadRequestException('Invalid targetType.');
    }
    const rawOrgUnitIds = Array.isArray(rawPayload.orgUnitIds)
      ? rawPayload.orgUnitIds.filter((v): v is string => typeof v === 'string')
      : targetType === 'GROUP'
        ? this.sortedStringList(rule.orgUnitIds)
        : [];
    const rawRoleIds = Array.isArray(rawPayload.roleIds)
      ? rawPayload.roleIds.filter((v): v is string => typeof v === 'string')
      : targetType === 'GROUP'
        ? this.sortedStringList(rule.roleIds)
        : [];
    const rawUserIds = Array.isArray(rawPayload.userIds)
      ? rawPayload.userIds.filter((v): v is string => typeof v === 'string')
      : targetType === 'INDIVIDUAL'
        ? this.sortedStringList(rule.userIds)
        : [];

    if (
      targetType === 'GROUP' &&
      rawPayload.userIds !== undefined &&
      rawUserIds.length > 0
    ) {
      throw new BadRequestException(
        'GROUP assignments cannot specify individual userIds.',
      );
    }
    if (
      targetType === 'INDIVIDUAL' &&
      ((rawPayload.orgUnitIds !== undefined && rawOrgUnitIds.length > 0) ||
        (rawPayload.roleIds !== undefined && rawRoleIds.length > 0))
    ) {
      throw new BadRequestException(
        'INDIVIDUAL assignments cannot specify orgUnitIds or roleIds.',
      );
    }

    const orgUnitIds =
      targetType === 'GROUP' ? [...new Set(rawOrgUnitIds)].sort() : [];
    const roleIds =
      targetType === 'GROUP' ? [...new Set(rawRoleIds)].sort() : [];
    const userIds =
      targetType === 'INDIVIDUAL' ? [...new Set(rawUserIds)].sort() : [];

    await this.targets.validate(db, {
      targetType,
      orgUnitIds,
      roleIds,
      userIds,
    });

    const policy =
      (rawPayload.policy as AssignmentPolicy | undefined) ?? rule.policy;
    if (
      policy !== 'AUTO_ENROLL' &&
      policy !== 'SELF_ENROLL' &&
      policy !== 'APPROVAL_REQUIRED'
    ) {
      throw new BadRequestException('Invalid policy.');
    }

    let dueAt: string | null = null;
    if (rawPayload.dueAt !== undefined) {
      if (rawPayload.dueAt === null) {
        dueAt = null;
      } else if (typeof rawPayload.dueAt === 'string') {
        const parsed = new Date(rawPayload.dueAt);
        if (Number.isNaN(parsed.getTime())) {
          throw new BadRequestException('Invalid dueAt timestamp.');
        }
        dueAt = parsed.toISOString();
      } else {
        throw new BadRequestException('Invalid dueAt timestamp.');
      }
    } else {
      dueAt = rule.dueAt ? rule.dueAt.toISOString() : null;
    }

    const note =
      rawPayload.note !== undefined
        ? rawPayload.note === null
          ? null
          : typeof rawPayload.note === 'string'
            ? rawPayload.note.trim() || null
            : null
        : rule.note?.trim() || null;

    return {
      action: 'EDIT',
      targetType,
      orgUnitIds,
      roleIds,
      userIds,
      policy,
      dueAt,
      note,
    };
  }

  private async assertNoDuplicateRule(
    db: Db,
    ruleId: string,
    courseId: string | null,
    programId: string | null,
    proposed: {
      targetType: AssignmentTargetType;
      orgUnitIds: string[];
      roleIds: string[];
      userIds: string[];
      policy: AssignmentPolicy;
      dueAt: string | null;
      note: string | null;
    },
  ): Promise<void> {
    const duplicates = await db.courseAssignmentRule.findMany({
      where: {
        id: { not: ruleId },
        ...(courseId ? { courseId } : { programId }),
        targetType: proposed.targetType,
        policy: proposed.policy,
        dueAt: proposed.dueAt ? new Date(proposed.dueAt) : null,
        AND: [
          academicRules,
          proposed.note
            ? { note: proposed.note }
            : { OR: [{ note: null }, { note: '' }] },
        ],
      },
      select: { orgUnitIds: true, roleIds: true, userIds: true },
    });
    const sameSorted = (raw: Prisma.JsonValue, target: string[]) => {
      const list = this.sortedStringList(raw);
      return (
        list.length === target.length &&
        list.every((id, idx) => id === target[idx])
      );
    };
    if (
      duplicates.some(
        (dup) =>
          sameSorted(dup.orgUnitIds, proposed.orgUnitIds) &&
          sameSorted(dup.roleIds, proposed.roleIds) &&
          sameSorted(dup.userIds, proposed.userIds),
      )
    ) {
      throw new ConflictException({
        code: 'DUPLICATE_ASSIGNMENT_RULE',
        message: 'An identical assignment rule already exists.',
      });
    }
  }

  private async buildConsentedOfflineSeatsSnapshot(
    db: Db,
    previewId: string,
  ): Promise<
    Array<{
      userId: string;
      courseId: string;
      sessionIds: string[];
      seats: Array<{
        sessionId: string;
        attendanceId: string;
        updatedAtMs: number;
      }>;
    }>
  > {
    const items = await db.assignmentChangePreviewItem.findMany({
      where: {
        previewId,
        primaryProtectionCategory: 'OFFLINE_REGISTERED_SEAT',
      },
      select: {
        userId: true,
        courseId: true,
        offlineSessionIds: true,
      },
      orderBy: [{ userId: 'asc' }, { courseId: 'asc' }],
    });
    const normalized = items
      .map((item) => ({
        userId: item.userId,
        courseId: item.courseId,
        sessionIds: this.sortedStringList(item.offlineSessionIds),
      }))
      .filter((item) => item.sessionIds.length > 0);
    if (normalized.length === 0) return [];

    const userIds = [...new Set(normalized.map((i) => i.userId))];
    const sessionIds = [...new Set(normalized.flatMap((i) => i.sessionIds))];
    const attendances = await db.offlineAttendance.findMany({
      where: {
        userId: { in: userIds },
        sessionId: { in: sessionIds },
        status: 'REGISTERED',
        checkedInAt: null,
        checkedOutAt: null,
        learnerSignatureKey: null,
      },
      select: {
        id: true,
        userId: true,
        sessionId: true,
        updatedAt: true,
        session: { select: { courseId: true } },
      },
    });
    const seatMap = new Map<
      string,
      Array<{ sessionId: string; attendanceId: string; updatedAtMs: number }>
    >();
    for (const oa of attendances) {
      const pk = `${oa.userId}:${oa.session.courseId}`;
      const list = seatMap.get(pk) ?? [];
      list.push({
        sessionId: oa.sessionId,
        attendanceId: oa.id,
        updatedAtMs: oa.updatedAt.getTime(),
      });
      seatMap.set(pk, list);
    }

    return normalized.map((item) => {
      const allowedSessions = new Set(item.sessionIds);
      const seats = (seatMap.get(`${item.userId}:${item.courseId}`) ?? [])
        .filter((s) => allowedSessions.has(s.sessionId))
        .sort(
          (a, b) =>
            a.sessionId.localeCompare(b.sessionId) ||
            a.attendanceId.localeCompare(b.attendanceId),
        );
      return {
        userId: item.userId,
        courseId: item.courseId,
        sessionIds: item.sessionIds,
        seats,
      };
    });
  }

  private parseConsentedOfflineSeats(op: AssignmentOperation): Array<{
    userId: string;
    courseId: string;
    sessionIds: string[];
    seats?: Array<{
      sessionId: string;
      attendanceId: string;
      updatedAtMs: number;
    }>;
  }> {
    const raw = (
      op as AssignmentOperation & { consentedOfflineSeats?: unknown }
    ).consentedOfflineSeats;
    if (!Array.isArray(raw)) return [];
    const results: Array<{
      userId: string;
      courseId: string;
      sessionIds: string[];
      seats?: Array<{
        sessionId: string;
        attendanceId: string;
        updatedAtMs: number;
      }>;
    }> = [];
    for (const item of raw as unknown[]) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (
        typeof rec.userId !== 'string' ||
        typeof rec.courseId !== 'string' ||
        !Array.isArray(rec.sessionIds)
      ) {
        continue;
      }
      const sessionIds = [
        ...new Set(
          rec.sessionIds.filter((s): s is string => typeof s === 'string'),
        ),
      ].sort();
      const parsedSeats = Array.isArray(rec.seats)
        ? rec.seats.filter(
            (
              s,
            ): s is {
              sessionId: string;
              attendanceId: string;
              updatedAtMs: number;
            } =>
              Boolean(
                s &&
                typeof s === 'object' &&
                typeof (s as { sessionId?: unknown }).sessionId === 'string' &&
                typeof (s as { attendanceId?: unknown }).attendanceId ===
                  'string' &&
                typeof (s as { updatedAtMs?: unknown }).updatedAtMs ===
                  'number',
              ),
          )
        : undefined;
      results.push({
        userId: rec.userId,
        courseId: rec.courseId,
        sessionIds,
        ...(parsedSeats !== undefined ? { seats: parsedSeats } : {}),
      });
    }
    return results;
  }

  private buildConsentedOfflineMap(
    op: AssignmentOperation,
  ): Map<string, { sessionIds: Set<string>; seatKeys: Set<string> | null }> {
    const map = new Map<
      string,
      { sessionIds: Set<string>; seatKeys: Set<string> | null }
    >();
    for (const entry of this.parseConsentedOfflineSeats(op)) {
      map.set(`${entry.userId}:${entry.courseId}`, {
        sessionIds: new Set(entry.sessionIds),
        seatKeys:
          entry.seats !== undefined
            ? new Set(
                entry.seats.map(
                  (s) => `${s.sessionId}:${s.attendanceId}:${s.updatedAtMs}`,
                ),
              )
            : null,
      });
    }
    return map;
  }

  private hasBoundSeatConsent(
    offlineSeatConsent: boolean,
    consentedEntry:
      | { sessionIds: Set<string>; seatKeys: Set<string> | null }
      | undefined,
    seat: { sessionId: string; attendanceId: string; updatedAtMs: number },
  ): boolean {
    if (!offlineSeatConsent || !consentedEntry) return false;
    if (consentedEntry.seatKeys !== null) {
      return consentedEntry.seatKeys.has(
        `${seat.sessionId}:${seat.attendanceId}:${seat.updatedAtMs}`,
      );
    }
    return consentedEntry.sessionIds.has(seat.sessionId);
  }

  private async processEditRuleBatchInTx(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    batchItems: Array<{
      id: string;
      userId: string;
      courseId: string;
      enrollmentId: string | null;
      previousDueAt: Date | null;
      pairOutcome: string | null;
    }>,
    intervalLiteral: string,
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

    const rule = await tx.courseAssignmentRule.findFirst({
      where: { id: op.ruleId, ...academicRules },
      include: {
        course: { select: { id: true, organizationId: true, status: true } },
        program: {
          select: {
            id: true,
            status: true,
            courses: { select: { courseId: true } },
          },
        },
      },
    });
    if (!rule) {
      return this.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'RULE_DELETED',
        'Referenced assignment rule was deleted.',
      );
    }

    const proposed = (op.proposedConfig ?? {}) as {
      targetType: AssignmentTargetType;
      orgUnitIds: string[];
      roleIds: string[];
      userIds: string[];
      policy: AssignmentPolicy;
      dueAt: string | null;
      note: string | null;
      removalMode?: 'RETAIN_ENROLLMENTS' | 'REVOKE_ELIGIBLE';
      courseIds?: string[];
    };
    const removalMode =
      op.actionMode === 'REVOKE_ELIGIBLE' ||
      proposed.removalMode === 'REVOKE_ELIGIBLE'
        ? 'DELETE_RULE_REVOKE_ELIGIBLE'
        : 'DELETE_RULE_KEEP_ENROLLMENTS';
    const actingAdminId = op.authorizedById ?? op.actorId ?? null;

    const uniqueUserIds = [...new Set(batchItems.map((i) => i.userId))].sort();
    const uniqueCourseIds = [
      ...new Set(batchItems.map((i) => i.courseId)),
    ].sort();

    const [
      enrollments,
      users,
      courses,
      allUnits,
      allCandidateRules,
      certs,
      videos,
      homeworks,
      attempts,
      timers,
      offlineAttendances,
      previewItems,
      pendingRequests,
    ] = await Promise.all([
      tx.enrollment.findMany({
        where: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
        },
        include: {
          sources: {
            where: { status: 'ACTIVE' },
            include: {
              assignmentRule: {
                include: {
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
      tx.course.findMany({
        where: { id: { in: uniqueCourseIds } },
        select: {
          id: true,
          organizationId: true,
          status: true,
          enrollmentMode: true,
        },
      }),
      tx.orgUnit.findMany({
        select: { id: true, parentId: true },
      }),
      tx.courseAssignmentRule.findMany({
        where: {
          policy: 'AUTO_ENROLL',
          AND: [
            academicRules,
            {
              OR: [
                { courseId: { in: uniqueCourseIds } },
                {
                  program: {
                    courses: { some: { courseId: { in: uniqueCourseIds } } },
                  },
                },
              ],
            },
          ],
        },
        include: {
          program: {
            select: {
              id: true,
              status: true,
              courses: { select: { courseId: true } },
            },
          },
        },
      }),
      tx.certificate.findMany({
        where: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
          approvalStatus: 'APPROVED',
        },
        select: { userId: true, courseId: true },
      }),
      tx.videoProgress.findMany({
        where: {
          userId: { in: uniqueUserIds },
          courseId: { in: uniqueCourseIds },
        },
        select: { userId: true, courseId: true },
      }),
      tx.homeworkSubmission.findMany({
        where: {
          userId: { in: uniqueUserIds },
          assignment: { courseId: { in: uniqueCourseIds } },
        },
        select: { userId: true, assignment: { select: { courseId: true } } },
      }),
      tx.assessmentAttempt.findMany({
        where: {
          userId: { in: uniqueUserIds },
          assessment: {
            courseLinks: { some: { courseId: { in: uniqueCourseIds } } },
          },
        },
        select: {
          userId: true,
          assessment: {
            select: {
              courseLinks: {
                where: { courseId: { in: uniqueCourseIds } },
                select: { courseId: true },
              },
            },
          },
        },
      }),
      tx.assessmentTimer.findMany({
        where: {
          userId: { in: uniqueUserIds },
          expiresAt: { gt: new Date() },
          assessment: {
            courseLinks: { some: { courseId: { in: uniqueCourseIds } } },
          },
        },
        select: {
          userId: true,
          assessment: {
            select: {
              courseLinks: {
                where: { courseId: { in: uniqueCourseIds } },
                select: { courseId: true },
              },
            },
          },
        },
      }),
      tx.$queryRaw<
        Array<{
          id: string;
          updatedAt: Date;
          userId: string;
          courseId: string;
          sessionId: string;
          status: string;
          checkedInAt: Date | null;
          checkedOutAt: Date | null;
          learnerSignatureKey: string | null;
        }>
      >`
        SELECT oa."id", oa."updatedAt", oa."userId", os."courseId", oa."sessionId", oa."status",
               oa."checkedInAt", oa."checkedOutAt", oa."learnerSignatureKey"
        FROM "OfflineAttendance" oa
        INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
        WHERE oa."userId" = ANY(${uniqueUserIds}::text[])
          AND os."courseId" = ANY(${uniqueCourseIds}::text[])
          AND oa."status" <> 'CANCELLED'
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
      proposed.policy === 'AUTO_ENROLL'
        ? tx.enrollmentRequest.findMany({
            where: {
              userId: { in: uniqueUserIds },
              status: 'PENDING',
              OR: [
                { courseId: { in: uniqueCourseIds } },
                ...(rule.programId ? [{ programId: rule.programId }] : []),
              ],
            },
            select: {
              id: true,
              userId: true,
              courseId: true,
              programId: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const enrollmentMap = new Map(
      enrollments.map((e) => [`${e.userId}:${e.courseId}`, e]),
    );
    const userMetaMap = new Map(
      users.map((u) => [
        u.id,
        {
          active: u.active,
          hasAcademicMembership: u.memberships.length > 0,
          orgUnitId: u.orgUnitId,
          roleIds: u.userRoles.map((r) => r.roleId),
        },
      ]),
    );
    const courseMetaMap = new Map(courses.map((c) => [c.id, c]));
    const certSet = new Set(certs.map((c) => `${c.userId}:${c.courseId}`));
    const videoSet = new Set(videos.map((v) => `${v.userId}:${v.courseId}`));
    const homeworkSet = new Set(
      homeworks.map((h) => `${h.userId}:${h.assignment.courseId}`),
    );
    const attemptSet = new Set<string>();
    for (const a of attempts) {
      const links = a.assessment.courseLinks as Array<{ courseId: string }>;
      for (const link of links) {
        attemptSet.add(`${a.userId}:${link.courseId}`);
      }
    }
    const timerSet = new Set<string>();
    for (const t of timers) {
      const links = t.assessment.courseLinks as Array<{ courseId: string }>;
      for (const link of links) {
        timerSet.add(`${t.userId}:${link.courseId}`);
      }
    }
    const offlineActiveSet = new Set<string>();
    const offlineRegisteredSeatsMap = new Map<
      string,
      Array<{ sessionId: string; attendanceId: string; updatedAtMs: number }>
    >();
    for (const oa of offlineAttendances) {
      const pk = `${oa.userId}:${oa.courseId}`;
      if (
        oa.status !== 'REGISTERED' ||
        oa.checkedInAt !== null ||
        oa.checkedOutAt !== null ||
        oa.learnerSignatureKey !== null
      ) {
        offlineActiveSet.add(pk);
      } else {
        const list = offlineRegisteredSeatsMap.get(pk) ?? [];
        list.push({
          sessionId: oa.sessionId,
          attendanceId: oa.id,
          updatedAtMs: oa.updatedAt.getTime(),
        });
        offlineRegisteredSeatsMap.set(pk, list);
      }
    }
    const previewOutcomeMap = new Map(
      previewItems.map((pi) => [`${pi.userId}:${pi.courseId}`, pi]),
    );

    const consentedOfflineMap = this.buildConsentedOfflineMap(op);
    const currentOrgExpanded =
      rule.targetType === 'GROUP'
        ? expandOrgUnitTree(allUnits, this.sortedStringList(rule.orgUnitIds))
        : new Set<string>();
    const proposedOrgExpanded =
      proposed.targetType === 'GROUP'
        ? expandOrgUnitTree(allUnits, proposed.orgUnitIds ?? [])
        : new Set<string>();

    const sourceMeta = ruleSourceMeta(rule);
    const proposedDueAt = proposed.dueAt ? new Date(proposed.dueAt) : null;

    let appliedCount = 0;
    let skippedCount = 0;
    const grantUserIdsByCourse = new Map<string, Set<string>>();
    const grantedPairs = new Set<string>();
    const adminManualBlockedUsers = new Set<string>();
    const revokeSourceEnrollmentIds: string[] = [];
    const revokeSourceReasons: string[] = [];
    const retentionEnrollmentIds: string[] = [];
    const revokedEnrollmentIds: string[] = [];
    const recalculateCourses = new Set<string>();
    const recalculateUsers = new Set<string>();
    const sessionsToReleaseByPair = new Map<string, string[]>();
    const itemUpdates: Array<{
      id: string;
      status: AssignmentOperationItemStatus;
      reasonCode: string;
      actionTaken: string;
      enrollmentId: string | null;
      nextDueAt: Date | null;
      seatsReleased: number;
      pendingRequestsResolved: number;
    }> = [];

    const matchesAudience = (
      targetType: AssignmentTargetType,
      orgExpanded: Set<string>,
      roleIds: string[],
      userIds: string[],
      userId: string,
      userMeta: {
        active: boolean;
        hasAcademicMembership: boolean;
        orgUnitId: string | null;
        roleIds: string[];
      },
    ) => {
      if (!userMeta.active || !userMeta.hasAcademicMembership) return false;
      if (targetType === 'INDIVIDUAL') {
        return userIds.includes(userId);
      }
      if (userMeta.orgUnitId && orgExpanded.has(userMeta.orgUnitId)) {
        return true;
      }
      return userMeta.roleIds.some((rid) => roleIds.includes(rid));
    };

    const currentRoleIds = this.sortedStringList(rule.roleIds);
    const currentUserIds = this.sortedStringList(rule.userIds);
    const proposedRoleIds = proposed.roleIds ?? [];
    const proposedUserIds = proposed.userIds ?? [];

    for (const item of batchItems) {
      const pk = `${item.userId}:${item.courseId}`;
      const enrollment = enrollmentMap.get(pk);
      const userMeta = userMetaMap.get(item.userId) ?? {
        active: false,
        hasAcademicMembership: false,
        orgUnitId: null,
        roleIds: [],
      };
      const courseMeta = courseMetaMap.get(item.courseId);

      const courseGrantable =
        courseMeta &&
        courseMeta.organizationId === academic &&
        (rule.courseId
          ? courseMeta.status !== 'ARCHIVED'
          : rule.program?.status === 'PUBLISHED' &&
            courseMeta.status === 'PUBLISHED');

      const inCurrentAudience = matchesAudience(
        rule.targetType,
        currentOrgExpanded,
        currentRoleIds,
        currentUserIds,
        item.userId,
        userMeta,
      );
      const inProposedAudience = matchesAudience(
        proposed.targetType,
        proposedOrgExpanded,
        proposedRoleIds,
        proposedUserIds,
        item.userId,
        userMeta,
      );

      const currentRuleApplies =
        rule.policy === 'AUTO_ENROLL' &&
        inCurrentAudience &&
        Boolean(courseGrantable);
      const proposedRuleApplies =
        proposed.policy === 'AUTO_ENROLL' &&
        inProposedAudience &&
        Boolean(courseGrantable);

      const hasRuleSource = Boolean(
        enrollment?.sources.some((s) => s.assignmentRuleId === rule.id),
      );
      const isLosingRuleGrant =
        (currentRuleApplies || hasRuleSource) && !proposedRuleApplies;

      if (proposedRuleApplies) {
        if (
          enrollment?.status === 'CANCELLED' &&
          enrollment.cancellationReason === 'ADMIN_MANUAL'
        ) {
          adminManualBlockedUsers.add(item.userId);
          skippedCount += 1;
          itemUpdates.push({
            id: item.id,
            status: 'SKIPPED',
            reasonCode: 'ADMIN_MANUAL_EXCLUDED',
            actionTaken: 'SKIPPED_ADMIN_MANUAL',
            enrollmentId: enrollment.id,
            nextDueAt: null,
            seatsReleased: 0,
            pendingRequestsResolved: 0,
          });
          continue;
        }
        const set =
          grantUserIdsByCourse.get(item.courseId) ?? new Set<string>();
        set.add(item.userId);
        grantUserIdsByCourse.set(item.courseId, set);
        grantedPairs.add(pk);
        recalculateCourses.add(item.courseId);
        recalculateUsers.add(item.userId);
        appliedCount += 1;
        itemUpdates.push({
          id: item.id,
          status: 'APPLIED',
          reasonCode:
            !enrollment || enrollment.status === 'CANCELLED'
              ? 'NEW_GRANT'
              : 'SOURCE_GRANTED_OR_UPDATED',
          actionTaken: 'GRANTED_OR_UPDATED',
          enrollmentId: enrollment?.id ?? null,
          nextDueAt: proposedDueAt,
          seatsReleased: 0,
          pendingRequestsResolved: 0,
        });
        continue;
      }

      if (isLosingRuleGrant) {
        if (!enrollment) {
          skippedCount += 1;
          itemUpdates.push({
            id: item.id,
            status: 'SKIPPED',
            reasonCode: 'ENROLLMENT_MISSING',
            actionTaken: 'SKIPPED_NOT_ACTIVE',
            enrollmentId: null,
            nextDueAt: null,
            seatsReleased: 0,
            pendingRequestsResolved: 0,
          });
          continue;
        }

        const validOtherSources: string[] = [];
        let hasLegacyUnknown = false;

        for (const src of enrollment.sources) {
          if (src.assignmentRuleId === rule.id) continue;
          if (src.sourceType === 'LEGACY_UNKNOWN') {
            hasLegacyUnknown = true;
            continue;
          }
          if (
            courseMeta &&
            isSourceAuthoritativelyValid(
              src,
              item.userId,
              {
                id: courseMeta.id,
                status: courseMeta.status,
                enrollmentMode: courseMeta.enrollmentMode,
              },
              {
                activeAcademic:
                  userMeta.active && userMeta.hasAcademicMembership,
                orgUnitId: userMeta.orgUnitId,
                roleIds: new Set(userMeta.roleIds),
              },
              allUnits,
            )
          ) {
            validOtherSources.push(src.sourceKey);
          }
        }

        const registeredSeatsForPair = offlineRegisteredSeatsMap.get(pk) ?? [];
        const registeredForPair = registeredSeatsForPair.map((s) => s.sessionId);
        const consentedEntryForPair = consentedOfflineMap.get(pk);
        const pairHasBoundOfflineConsent =
          op.offlineSeatConsent &&
          (registeredSeatsForPair.length === 0 ||
            registeredSeatsForPair.every((seat) =>
              this.hasBoundSeatConsent(
                op.offlineSeatConsent,
                consentedEntryForPair,
                seat,
              ),
            ));

        let decision = evaluateSmartRevokePairDecision({
          enrollmentStatus: enrollment.status as EnrollmentStatus,
          cancellationReason:
            enrollment.cancellationReason as EnrollmentCancellationReason | null,
          actionMode: removalMode,
          offlineSeatConsent: pairHasBoundOfflineConsent,
          validOtherSources,
          hasLegacyUnknown,
          hasCompletedOrCertified:
            certSet.has(pk) || enrollment.progress >= 100,
          hasOfflineActiveOrAttended: offlineActiveSet.has(pk),
          registeredOfflineSessionIds: registeredForPair,
          hasActiveAssessmentTimer: timerSet.has(pk),
          hasAssessmentAttempt: attemptSet.has(pk),
          hasHomeworkSubmission: homeworkSet.has(pk),
          hasInProgressLearning: videoSet.has(pk) || enrollment.progress > 0,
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
          (pairHasBoundOfflineConsent &&
            previewItem?.primaryProtectionCategory ===
              'OFFLINE_REGISTERED_SEAT');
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

        revokeSourceEnrollmentIds.push(enrollment.id);
        revokeSourceReasons.push(decision.actionTaken);
        if (decision.needsManualRetention) {
          retentionEnrollmentIds.push(enrollment.id);
        }
        if (decision.itemStatus === 'APPLIED') {
          revokedEnrollmentIds.push(enrollment.id);
          if (decision.releaseOfflineSessionIds.length > 0) {
            sessionsToReleaseByPair.set(pk, decision.releaseOfflineSessionIds);
          }
          appliedCount += 1;
        } else if (decision.itemStatus === 'SKIPPED') {
          skippedCount += 1;
        } else {
          recalculateCourses.add(item.courseId);
          recalculateUsers.add(item.userId);
        }

        itemUpdates.push({
          id: item.id,
          status: decision.itemStatus,
          reasonCode: decision.reasonCode,
          actionTaken: decision.actionTaken,
          enrollmentId: enrollment.id,
          nextDueAt: null,
          seatsReleased: 0,
          pendingRequestsResolved: 0,
        });
        continue;
      }

      if (enrollment?.status === 'ACTIVE') {
        appliedCount += 1;
        recalculateCourses.add(item.courseId);
        recalculateUsers.add(item.userId);
        itemUpdates.push({
          id: item.id,
          status: 'APPLIED',
          reasonCode: 'NO_ACCESS_CHANGE',
          actionTaken: 'PRESERVED_EXISTING',
          enrollmentId: enrollment.id,
          nextDueAt: enrollment.dueAt,
          seatsReleased: 0,
          pendingRequestsResolved: 0,
        });
      } else {
        skippedCount += 1;
        itemUpdates.push({
          id: item.id,
          status: 'SKIPPED',
          reasonCode: 'NO_ACCESS_CHANGE',
          actionTaken: 'SKIPPED_NO_GRANT',
          enrollmentId: enrollment?.id ?? null,
          nextDueAt: null,
          seatsReleased: 0,
          pendingRequestsResolved: 0,
        });
      }
    }

    for (const [cid, uSet] of grantUserIdsByCourse.entries()) {
      const targetUsers = [...uSet].sort().map((id) => ({ id }));
      await this.targets.enroll(tx, targetUsers, [cid], {
        dueAt: proposedDueAt,
        assignmentRuleId: rule.id,
        programId: rule.programId,
        sourceType: sourceMeta.sourceType,
        sourceKey: sourceMeta.sourceKey,
        grantedById: actingAdminId,
      });
    }

    if (sessionsToReleaseByPair.size > 0) {
      const allSessionIds = [
        ...new Set([...sessionsToReleaseByPair.values()].flat()),
      ].sort();
      await tx.$queryRaw`
        SELECT "id" FROM "OfflineSession"
        WHERE "id" = ANY(${allSessionIds}::text[])
        ORDER BY "id" ASC
        FOR UPDATE
      `;
      for (const [pk, sessionIds] of sessionsToReleaseByPair.entries()) {
        const [userId] = pk.split(':');
        const liveAttendances = await tx.offlineAttendance.findMany({
          where: { sessionId: { in: sessionIds }, userId },
          select: {
            id: true,
            status: true,
            checkedInAt: true,
            checkedOutAt: true,
            learnerSignatureKey: true,
          },
        });
        const drifted = liveAttendances.some(
          (oa) =>
            oa.status !== 'REGISTERED' ||
            oa.checkedInAt !== null ||
            oa.checkedOutAt !== null ||
            oa.learnerSignatureKey !== null,
        );
        if (drifted) {
          return this.pauseForReviewInTx(
            tx,
            op,
            workerId,
            'OFFLINE_ATTENDANCE_DRIFT',
            'Learner checked in or signed attendance after preview; operation paused for review.',
          );
        }
        const cancelled = await tx.offlineAttendance.updateMany({
          where: {
            sessionId: { in: sessionIds },
            userId,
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
        const itemUpdate = itemUpdates.find((u) =>
          batchItems.find(
            (b) => b.id === u.id && `${b.userId}:${b.courseId}` === pk,
          ),
        );
        if (itemUpdate) itemUpdate.seatsReleased = cancelled.count;
      }
    }

    if (revokeSourceEnrollmentIds.length > 0) {
      await tx.$executeRaw`
        WITH target_revokes AS (
          SELECT * FROM unnest(
            ${revokeSourceEnrollmentIds}::text[],
            ${revokeSourceReasons}::text[]
          ) AS t(enrollment_id, reason)
        )
        UPDATE "EnrollmentSource" es
        SET
          "status" = 'REVOKED'::"EnrollmentSourceStatus",
          "revokedAt" = timezone('UTC', CURRENT_TIMESTAMP),
          "revokedById" = ${actingAdminId},
          "revokeReason" = t.reason,
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        FROM target_revokes t
        WHERE es."enrollmentId" = t.enrollment_id
          AND es."assignmentRuleId" = ${rule.id}
          AND es."status" = 'ACTIVE'::"EnrollmentSourceStatus"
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
          "assignmentRuleId",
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
          NULL,
          ${rule.programId ?? null}::text,
          ${actingAdminId}::text,
          timezone('UTC', CURRENT_TIMESTAMP),
          timezone('UTC', CURRENT_TIMESTAMP),
          timezone('UTC', CURRENT_TIMESTAMP)
        FROM unnest(${uniqueRetentionIds}::text[]) AS eid
        ON CONFLICT ("enrollmentId", "sourceKey") DO UPDATE SET
          "status" = 'ACTIVE'::"EnrollmentSourceStatus",
          "grantedById" = COALESCE(EXCLUDED."grantedById", "EnrollmentSource"."grantedById"),
          "revokedAt" = NULL,
          "revokedById" = NULL,
          "revokeReason" = NULL,
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      `;
    }

    if (revokedEnrollmentIds.length > 0) {
      const uniqueRevokedIds = [...new Set(revokedEnrollmentIds)].sort();
      await tx.$executeRaw`
        UPDATE "Enrollment"
        SET
          "status" = 'CANCELLED'::"EnrollmentStatus",
          "cancellationReason" = 'SMART_REVOKE'::"EnrollmentCancellationReason",
          "cancelledAt" = timezone('UTC', CURRENT_TIMESTAMP),
          "cancelledById" = ${actingAdminId},
          "dueAt" = NULL,
          "assignmentRuleId" = NULL,
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ANY(${uniqueRevokedIds}::text[])
          AND "status" = 'ACTIVE'::"EnrollmentStatus"
      `;
    }

    const resolvedByPair = new Map<string, number>();
    if (
      proposed.policy === 'AUTO_ENROLL' &&
      pendingRequests.length > 0 &&
      grantedPairs.size > 0
    ) {
      const programReqUserIds = [
        ...new Set(
          pendingRequests
            .filter(
              (req) =>
                !req.courseId &&
                req.programId &&
                req.programId === rule.programId,
            )
            .map((req) => req.userId),
        ),
      ];
      const priorAppliedItems =
        programReqUserIds.length > 0
          ? await tx.assignmentOperationItem.findMany({
              where: {
                operationId: op.id,
                userId: { in: programReqUserIds },
                status: 'APPLIED',
              },
              select: { userId: true, courseId: true },
            })
          : [];
      const priorAppliedKeys = new Set(
        priorAppliedItems.map((item) => `${item.userId}:${item.courseId}`),
      );
      const activePriorEnrollments =
        priorAppliedItems.length > 0
          ? await tx.enrollment.findMany({
              where: {
                userId: { in: programReqUserIds },
                courseId: {
                  in: [...new Set(priorAppliedItems.map((i) => i.courseId))],
                },
                status: 'ACTIVE',
                sources: {
                  some: {
                    assignmentRuleId: rule.id,
                    status: 'ACTIVE',
                  },
                },
              },
              select: { userId: true, courseId: true },
            })
          : [];
      const allGrantedByOp = new Set<string>(grantedPairs);
      for (const enrollment of activePriorEnrollments) {
        const pk = `${enrollment.userId}:${enrollment.courseId}`;
        if (priorAppliedKeys.has(pk)) {
          allGrantedByOp.add(pk);
        }
      }

      const eligibleRequestIds: Array<{ id: string; pk: string }> = [];
      for (const req of pendingRequests) {
        if (req.courseId && grantedPairs.has(`${req.userId}:${req.courseId}`)) {
          eligibleRequestIds.push({
            id: req.id,
            pk: `${req.userId}:${req.courseId}`,
          });
        } else if (
          !req.courseId &&
          req.programId &&
          req.programId === rule.programId &&
          rule.program?.status === 'PUBLISHED' &&
          !adminManualBlockedUsers.has(req.userId)
        ) {
          const progCourseIds = rule.program.courses.map((c) => c.courseId);
          const allGranted =
            progCourseIds.length > 0 &&
            progCourseIds.every((cid) =>
              allGrantedByOp.has(`${req.userId}:${cid}`),
            );
          if (allGranted) {
            const anchorCourseId =
              progCourseIds.find((cid) =>
                grantedPairs.has(`${req.userId}:${cid}`),
              ) ?? progCourseIds[0];
            eligibleRequestIds.push({
              id: req.id,
              pk: `${req.userId}:${anchorCourseId}`,
            });
          }
        }
      }
      if (eligibleRequestIds.length > 0) {
        const reqIds = eligibleRequestIds.map((r) => r.id).sort();
        const lockedPending = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "EnrollmentRequest"
          WHERE "id" = ANY(${reqIds}::text[])
            AND "status" = 'PENDING'::"EnrollmentRequestStatus"
          ORDER BY "id" ASC
          FOR UPDATE
        `;
        const lockedSet = new Set(lockedPending.map((r) => r.id));
        const confirmedIds = reqIds.filter((id) => lockedSet.has(id));
        if (confirmedIds.length > 0) {
          await tx.enrollmentRequest.updateMany({
            where: { id: { in: confirmedIds }, status: 'PENDING' },
            data: {
              status: 'APPROVED',
              reviewedById: null,
              reviewedAt: new Date(),
              reviewNote: 'Auto-resolved by AUTO_ENROLL assignment rule',
            },
          });
          for (const entry of eligibleRequestIds) {
            if (lockedSet.has(entry.id)) {
              resolvedByPair.set(
                entry.pk,
                (resolvedByPair.get(entry.pk) ?? 0) + 1,
              );
            }
          }
        }
      }
    }

    if (itemUpdates.length > 0) {
      const now = new Date();
      const ids = itemUpdates.map((u) => u.id);
      const statuses = itemUpdates.map((u) => u.status);
      const reasons = itemUpdates.map((u) => u.reasonCode);
      const actions = itemUpdates.map((u) => u.actionTaken);
      const enrollmentIds = itemUpdates.map((u) => u.enrollmentId);
      const nextDueAts = itemUpdates.map((u) =>
        u.nextDueAt ? u.nextDueAt.toISOString() : null,
      );
      const seatsReleased = itemUpdates.map((u) => u.seatsReleased);
      const reqsResolved = itemUpdates.map((u) => {
        const b = batchItems.find((bi) => bi.id === u.id);
        return b ? (resolvedByPair.get(`${b.userId}:${b.courseId}`) ?? 0) : 0;
      });

      await tx.$executeRaw`
        WITH bulk_items AS (
          SELECT * FROM unnest(
            ${ids}::text[],
            ${statuses}::text[],
            ${reasons}::text[],
            ${actions}::text[],
            ${enrollmentIds}::text[],
            ${nextDueAts}::text[],
            ${seatsReleased}::int4[],
            ${reqsResolved}::int4[]
          ) AS t(id, status, reason_code, action_taken, enrollment_id, next_due_at, seats_released, reqs_resolved)
        )
        UPDATE "AssignmentOperationItem" item
        SET
          "status" = b.status::"AssignmentOperationItemStatus",
          "reasonCode" = b.reason_code,
          "actionTaken" = b.action_taken,
          "enrollmentId" = COALESCE(b.enrollment_id, item."enrollmentId"),
          "nextDueAt" = b.next_due_at::timestamptz,
          "offlineSeatsReleased" = b.seats_released,
          "pendingRequestsResolved" = b.reqs_resolved,
          "attempts" = item."attempts" + 1,
          "lastFenceToken" = ${op.fenceToken},
          "processedAt" = ${now},
          "updatedAt" = ${now}
        FROM bulk_items b
        WHERE item."id" = b.id
          AND item."operationId" = ${op.id}
      `;
    }

    if (recalculateCourses.size > 0 && recalculateUsers.size > 0) {
      await recalculateEnrollmentDeadlinesForCourses(
        tx,
        [...recalculateCourses],
        [...recalculateUsers],
      );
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
      const fin = await this.finalizeOperationInTx(tx, op, workerId, counts);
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
}
