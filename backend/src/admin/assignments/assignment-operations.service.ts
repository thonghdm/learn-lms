import { randomBytes } from 'crypto';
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
  AssignmentPolicy,
  AssignmentReconciliationRequest,
  AssignmentTargetType,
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
import { sortedStringIds } from './smart-revoke-decision';
import {
  isDeleteOperation,
  requiredActionsForOperation,
} from './operation-actions';
import {
  assertNoDuplicateAssignmentRule,
  CANONICAL_DELETE_PAYLOAD_HASH,
  canonicalizeEditRulePayload,
  hashCanonicalPayload,
} from './assignment-edit-canonicalizer';
import {
  buildConsentedOfflineSeatsSnapshot,
  parseConsentedOfflineSeats,
} from './assignment-offline-consent';
import {
  computeRemainingImpactSnapshot,
  prepareManifestChunkInTx,
} from './assignment-manifest.helper';
import { executeOperationBatch } from './assignment-batch-executor';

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

  async createDeleteRuleOperation(
    actor: SessionActor,
    ruleId: string,
    dto: ConfirmDeleteAssignmentOperationDto,
  ) {
    if (
      dto.proposedPayload !== undefined &&
      hashCanonicalPayload(dto.proposedPayload) !==
        CANONICAL_DELETE_PAYLOAD_HASH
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

    const payloadHash = hashCanonicalPayload({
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
          ? await buildConsentedOfflineSeatsSnapshot(db, preview.id)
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

    const canonicalProposed = canonicalizeEditRulePayload(
      precheckRule,
      dto.proposedPayload,
    );
    await this.targets.validate(this.db, {
      targetType: canonicalProposed.targetType,
      orgUnitIds: canonicalProposed.orgUnitIds,
      roleIds: canonicalProposed.roleIds,
      userIds: canonicalProposed.userIds,
    });
    const proposedPayloadHash = hashCanonicalPayload(canonicalProposed);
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
          hashCanonicalPayload({ ids: canonicalProposed.orgUnitIds }) !==
            hashCanonicalPayload({
              ids: sortedStringIds(precheckRule.orgUnitIds),
            }) ||
          hashCanonicalPayload({ ids: canonicalProposed.roleIds }) !==
            hashCanonicalPayload({
              ids: sortedStringIds(precheckRule.roleIds),
            }) ||
          hashCanonicalPayload({ ids: canonicalProposed.userIds }) !==
            hashCanonicalPayload({
              ids: sortedStringIds(precheckRule.userIds),
            })));
    const requiresDeletePermission = removalMode === 'REVOKE_ELIGIBLE';

    const payloadHash = hashCanonicalPayload({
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
        await assertNoDuplicateAssignmentRule(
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
            ? await buildConsentedOfflineSeatsSnapshot(db, preview.id)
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
              orgUnitIds: sortedStringIds(rule.orgUnitIds),
              roleIds: sortedStringIds(rule.roleIds),
              userIds: sortedStringIds(rule.userIds),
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
    const payloadHash = hashCanonicalPayload({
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
    return computeRemainingImpactSnapshot(this.db, op);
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
      ? requiredActionsForOperation(existingMeta)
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
        let nextConsentedOfflineSeats = parseConsentedOfflineSeats(
          (op as AssignmentOperation & { consentedOfflineSeats?: unknown })
            .consentedOfflineSeats,
        );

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
                seatMap.set(
                  `${s.sessionId}:${s.attendanceId}:${s.updatedAtMs}`,
                  s,
                );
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
      existingMeta && isDeleteOperation(existingMeta.type)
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
    const requiredActions = requiredActionsForOperation(op);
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

    const isDelete = isDeleteOperation(op.type);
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
        await assertNoDuplicateAssignmentRule(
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

          const step = await prepareManifestChunkInTx(tx, op, {
            workerId,
            chunkSize,
            intervalLiteral,
          });
          if (step.outcome === 'CHUNK_ADVANCED') {
            return {
              operationId: op.id,
              status: 'PROCESSING' as AssignmentOperationStatus,
              manifestSealed: false,
              totalItems: step.totalItems,
              insertedItems: step.insertedItems,
              fenced: false,
              needsReview: false,
              completed: false,
            };
          }
          if (step.outcome === 'EMPTY_SEALED') {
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
              insertedItems: step.insertedItems,
              fenced: fin.fenced,
              needsReview: fin.needsReview,
              completed: fin.completed,
            };
          }

          return {
            operationId: op.id,
            status: 'PROCESSING' as AssignmentOperationStatus,
            manifestSealed: true,
            totalItems: step.totalItems,
            insertedItems: step.insertedItems,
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
    return executeOperationBatch(
      {
        db: this.db,
        targets: this.targets,
        defaultWorkerId: this.workerId,
        defaultLeaseMs: OPERATION_LEASE_MS,
        defaultBatchSize: DEFAULT_BATCH_SIZE,
        isLeaseExpiredError: (e) => e instanceof OperationLeaseExpiredError,
        isTransientDbError: (e) => this.isTransientDbError(e),
        backoffMs: (attempts) => this.backoffMs(attempts),
        recomputeCounts: (db, opId) => this.recomputeCounts(db, opId),
        verifyAndLockAuthorizingActor: (tx, op) =>
          this.verifyAndLockAuthorizingActor(tx, op),
        assertLeaseStillValidInTx: (tx, opId, wId, ft) =>
          this.assertLeaseStillValidInTx(tx, opId, wId, ft),
        pauseForReviewInTx: (tx, op, wId, code, msg) =>
          this.pauseForReviewInTx(tx, op, wId, code, msg),
        finalizeOperationInTx: (tx, op, wId, counts) =>
          this.finalizeOperationInTx(tx, op, wId, counts),
      },
      claimed,
      options,
    );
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
