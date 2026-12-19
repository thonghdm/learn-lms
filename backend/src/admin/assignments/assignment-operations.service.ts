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
  assertNoDuplicateAssignmentRule,
  CANONICAL_DELETE_PAYLOAD_HASH,
  canonicalizeEditRulePayload,
  hashCanonicalPayload,
} from './assignment-edit-canonicalizer';
import { buildConsentedOfflineSeatsSnapshot } from './assignment-offline-consent';
import {
  computeRemainingImpactSnapshot,
  prepareManifestChunkInTx,
} from './assignment-manifest.helper';
import { executeOperationBatch } from './assignment-batch-executor';

import {
  ACTIVE_OPERATION_STATUSES,
  assertLeaseStillValidInTx,
  backoffMs,
  cancelAssignmentOperation,
  claimNextOperation,
  DEFAULT_BATCH_SIZE,
  DEFAULT_MANIFEST_CHUNK_SIZE,
  finalizeOperationInTx,
  formatAssignmentOperation,
  isTransientDbError,
  OPERATION_LEASE_MS,
  OperationLeaseExpiredError,
  pauseForReviewInTx,
  RECONCILIATION_LEASE_MS,
  recomputeOperationCounts,
  releaseLeaseOnShutdown,
  retryAssignmentOperation,
  TERMINAL_OPERATION_STATUSES,
  verifyAndLockAuthorizingActor,
} from './assignment-operation-lifecycle';

export {
  ACTIVE_OPERATION_STATUSES,
  OperationLeaseExpiredError,
  TERMINAL_OPERATION_STATUSES,
};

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
    return backoffMs(attempts);
  }

  private isTransientDbError(error: unknown): boolean {
    return isTransientDbError(error);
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
    return retryAssignmentOperation(
      {
        db: this.db,
        rbac: this.rbac,
        getRemainingImpactPreview: (opId) =>
          this.getRemainingImpactPreview(opId),
      },
      actor,
      id,
      dto,
    );
  }

  async cancelOperation(actor: SessionActor, id: string) {
    return cancelAssignmentOperation(
      { db: this.db, rbac: this.rbac },
      actor,
      id,
    );
  }

  private recomputeCounts(db: Db, operationId: string) {
    return recomputeOperationCounts(db, operationId);
  }

  private formatOperation(db: Db, op: AssignmentOperation) {
    return formatAssignmentOperation(db, op);
  }

  async claimNextOperation(
    workerId = this.workerId,
    leaseMs = OPERATION_LEASE_MS,
  ): Promise<AssignmentOperation | null> {
    return claimNextOperation(this.db, workerId, leaseMs);
  }

  private verifyAndLockAuthorizingActor(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
  ) {
    return verifyAndLockAuthorizingActor(tx, op);
  }

  private assertLeaseStillValidInTx(
    tx: Prisma.TransactionClient,
    operationId: string,
    workerId: string,
    fenceToken: number,
  ) {
    return assertLeaseStillValidInTx(tx, operationId, workerId, fenceToken);
  }

  private pauseForReviewInTx(
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    code: string,
    message: string,
  ) {
    return pauseForReviewInTx(tx, op, workerId, code, message);
  }

  private finalizeOperationInTx(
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
  ) {
    return finalizeOperationInTx(tx, op, workerId, counts);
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
    return releaseLeaseOnShutdown(this.db, claimed, workerId);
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
