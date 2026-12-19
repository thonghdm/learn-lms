import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentOperation,
  AssignmentOperationItemStatus,
  AssignmentOperationStatus,
  AssignmentPolicy,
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
import { academic } from '../courses/course-builder.helpers';
import { academicRules } from '../../enrollments/mandatory-course';
import { RetryAssignmentOperationDto } from './assignment-operations.dto';
import {
  isDeleteOperation,
  requiredActionsForOperation,
} from './operation-actions';
import { assertNoDuplicateAssignmentRule } from './assignment-edit-canonicalizer';
import { parseConsentedOfflineSeats } from './assignment-offline-consent';
import {
  BatchProcessResultShape,
  OperationCounts,
} from './assignment-batch-writes';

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

export const OPERATION_LEASE_MS = 30_000;
export const RECONCILIATION_LEASE_MS = 30_000;
export const OPERATION_WORKER_POLL_INTERVAL_MS = 5_000;
export const DEFAULT_BATCH_SIZE = 1_000;
export const DEFAULT_MANIFEST_CHUNK_SIZE = 2_000;
export const MAX_BACKOFF_MS = 15 * 60 * 1000;

export class OperationLeaseExpiredError extends Error {}

export function backoffMs(attempts: number): number {
  return Math.min(2_000 * 2 ** Math.max(0, attempts - 1), MAX_BACKOFF_MS);
}

export function isTransientDbError(error: unknown): boolean {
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

export async function recomputeOperationCounts(
  db: Db,
  operationId: string,
): Promise<OperationCounts> {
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

export async function formatAssignmentOperation(
  db: Db,
  op: AssignmentOperation,
) {
  const counts = await recomputeOperationCounts(db, op.id);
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

export async function claimNextOperation(
  db: PrismaService,
  workerId: string,
  leaseMs = OPERATION_LEASE_MS,
): Promise<AssignmentOperation | null> {
  const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;
  const rows = await db.$queryRaw<AssignmentOperation[]>`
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

export async function verifyAndLockAuthorizingActor(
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
  const lockedUser = await tx.$queryRaw<Array<{ id: string; active: boolean }>>`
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

export async function assertLeaseStillValidInTx(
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

export async function pauseForReviewInTx(
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  workerId: string,
  code: string,
  message: string,
): Promise<BatchProcessResultShape> {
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

export async function finalizeOperationInTx(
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
): Promise<BatchProcessResultShape> {
  if (!op.ruleId) {
    return pauseForReviewInTx(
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
    return pauseForReviewInTx(
      tx,
      op,
      workerId,
      'RULE_DELETED',
      'Referenced assignment rule was deleted.',
    );
  }
  if (op.ruleRevision !== null && rule.revision !== op.ruleRevision) {
    return pauseForReviewInTx(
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
      await assertLeaseStillValidInTx(tx, op.id, workerId, op.fenceToken);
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
        status: 'PROCESSING',
        processedItems: 0,
        appliedItems: 0,
        skippedItems: 0,
        fenced: false,
        needsReview: false,
        completed: false,
      };
    }
  }

  await assertLeaseStillValidInTx(tx, op.id, workerId, op.fenceToken);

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
        return pauseForReviewInTx(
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

export async function releaseLeaseOnShutdown(
  db: PrismaService,
  claimed: AssignmentOperation,
  workerId: string,
): Promise<void> {
  await db.$executeRaw`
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

export async function retryAssignmentOperation(
  deps: {
    db: PrismaService;
    rbac: RbacService;
    getRemainingImpactPreview: (id: string) => Promise<{
      requiresRenewedOfflineConsent: boolean;
      remainingPreviewHash: string;
      newlyAddedOfflineSeats: Array<{
        userId: string;
        courseId: string;
        sessionIds: string[];
        seats: Array<{
          sessionId: string;
          attendanceId: string;
          updatedAtMs: number;
        }>;
      }>;
    }>;
  },
  actor: SessionActor,
  id: string,
  dto?: RetryAssignmentOperationDto,
) {
  const existingMeta = await deps.db.assignmentOperation.findFirst({
    where: { id, organizationId: academic },
    select: { type: true, proposedConfig: true, actionMode: true },
  });
  const requiredActions = existingMeta
    ? requiredActionsForOperation(existingMeta)
    : (['update'] as const);
  return deps.rbac.mutateAcademic(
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
          message: 'Assignment rule revision changed after operation creation.',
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
        const remainingPreview = await deps.getRemainingImpactPreview(op.id);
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

      const counts = await recomputeOperationCounts(db, op.id);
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

      return formatAssignmentOperation(db, updated);
    },
  );
}

export async function cancelAssignmentOperation(
  deps: {
    db: PrismaService;
    rbac: RbacService;
  },
  actor: SessionActor,
  id: string,
) {
  const existingMeta = await deps.db.assignmentOperation.findFirst({
    where: { id, organizationId: academic },
    select: { type: true },
  });
  const requiredAction =
    existingMeta && isDeleteOperation(existingMeta.type) ? 'delete' : 'update';
  return deps.rbac.mutateAcademic(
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

      return formatAssignmentOperation(db, cancelled);
    },
  );
}
