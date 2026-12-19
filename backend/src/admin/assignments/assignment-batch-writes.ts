import {
  AssignmentOperation,
  AssignmentOperationItemStatus,
  AssignmentOperationStatus,
  Prisma,
} from '@prisma/client';
import { academic } from '../courses/course-builder.helpers';
import { Db } from '../../rbac/rbac.service';

export interface OperationCounts {
  pending: number;
  processing: number;
  retrying: number;
  applied: number;
  retained: number;
  protected: number;
  skipped: number;
  failed: number;
}

export interface BatchProcessResultShape {
  operationId: string;
  status: AssignmentOperationStatus;
  processedItems: number;
  appliedItems: number;
  skippedItems: number;
  fenced: boolean;
  needsReview: boolean;
  completed: boolean;
}

export async function cancelRegisteredOfflineSeatsInTx(
  tx: Prisma.TransactionClient,
  sessionIds: string[],
  userId: string,
  actingAdminId: string | null,
): Promise<{ drifted: boolean; seatsReleased: number }> {
  const liveAttendances = await tx.offlineAttendance.findMany({
    where: {
      sessionId: { in: sessionIds },
      userId,
    },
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
    return { drifted: true, seatsReleased: 0 };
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
  return { drifted: false, seatsReleased: cancelled.count };
}

export async function lockOfflineSessionsForUpdateInTx(
  tx: Prisma.TransactionClient,
  sessionIds: string[],
): Promise<void> {
  if (sessionIds.length === 0) return;
  const sorted = [...new Set(sessionIds)].sort();
  await tx.$queryRaw`
    SELECT "id" FROM "OfflineSession"
    WHERE "id" = ANY(${sorted}::text[])
    ORDER BY "id" ASC
    FOR UPDATE
  `;
}

export async function revokeRuleEnrollmentSourcesInTx(
  tx: Prisma.TransactionClient,
  ruleId: string,
  actingAdminId: string | null,
  enrollmentIds: string[],
  reasons: string[],
  options?: { scopeAcademic?: boolean; now?: Date },
): Promise<void> {
  if (enrollmentIds.length === 0) return;
  if (options?.scopeAcademic && options.now) {
    await tx.$executeRaw`
      WITH target_sources AS (
        SELECT * FROM unnest(
          ${enrollmentIds}::text[],
          ${reasons}::text[]
        ) AS t(enrollment_id, revoke_reason)
      )
      UPDATE "EnrollmentSource" es
      SET
        "status" = 'REVOKED'::"EnrollmentSourceStatus",
        "revokedById" = ${actingAdminId ?? null}::text,
        "revokedAt" = ${options.now},
        "revokeReason" = ts.revoke_reason,
        "updatedAt" = ${options.now}
      FROM target_sources ts
      WHERE es."enrollmentId" = ts.enrollment_id
        AND es."assignmentRuleId" = ${ruleId}
        AND es."status" = 'ACTIVE'::"EnrollmentSourceStatus"
        AND es."organizationId" = ${academic}
    `;
    return;
  }

  await tx.$executeRaw`
    WITH target_revokes AS (
      SELECT * FROM unnest(
        ${enrollmentIds}::text[],
        ${reasons}::text[]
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
      AND es."assignmentRuleId" = ${ruleId}
      AND es."status" = 'ACTIVE'::"EnrollmentSourceStatus"
  `;
}

export async function upsertManualRetentionSourcesInTx(
  tx: Prisma.TransactionClient,
  operationId: string,
  programId: string | null,
  actingAdminId: string | null,
  retentionEnrollmentIds: string[],
  options?: { now?: Date; assignmentRuleNull?: boolean },
): Promise<void> {
  if (retentionEnrollmentIds.length === 0) return;
  const uniqueRetentionIds = [...new Set(retentionEnrollmentIds)].sort();
  const retentionKey = `MANUAL_RETENTION:${operationId}`;
  if (options?.now) {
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
        ${programId ?? null}::text,
        ${actingAdminId ?? null}::text,
        ${options.now},
        ${options.now},
        ${options.now}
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
    return;
  }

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
      ${programId ?? null}::text,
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

export async function updateOperationItemOutcomesInTx(
  tx: Prisma.TransactionClient,
  operationId: string,
  fenceToken: number,
  items: Array<{
    id: string;
    status: AssignmentOperationItemStatus;
    reasonCode: string;
    actionTaken: string;
    enrollmentId?: string | null;
    previousDueAtIso?: string | null;
    nextDueAtIso: string | null;
    seatsReleased: number;
    pendingRequestsResolved?: number;
  }>,
  now: Date,
  options?: { updateEnrollmentIdAndReqs: boolean },
): Promise<void> {
  if (items.length === 0) return;
  const ids = items.map((u) => u.id);
  const statuses = items.map((u) => u.status);
  const reasons = items.map((u) => u.reasonCode);
  const actions = items.map((u) => u.actionTaken);
  const seatsReleased = items.map((u) => u.seatsReleased);
  const nextDueAts = items.map((u) => u.nextDueAtIso);

  if (options?.updateEnrollmentIdAndReqs) {
    const enrollmentIds = items.map((u) => u.enrollmentId ?? null);
    const reqsResolved = items.map((u) => u.pendingRequestsResolved ?? 0);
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
        "lastFenceToken" = ${fenceToken},
        "processedAt" = ${now},
        "updatedAt" = ${now}
      FROM bulk_items b
      WHERE item."id" = b.id
        AND item."operationId" = ${operationId}
    `;
    return;
  }

  const prevDueAts = items.map((u) => u.previousDueAtIso ?? null);
  await tx.$executeRaw`
    WITH bulk_items AS (
      SELECT * FROM unnest(
        ${ids}::text[],
        ${statuses}::text[],
        ${actions}::text[],
        ${reasons}::text[],
        ${seatsReleased}::integer[],
        ${prevDueAts}::text[],
        ${nextDueAts}::text[]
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
      "lastFenceToken" = ${fenceToken},
      "processedAt" = ${now},
      "updatedAt" = ${now}
    FROM bulk_items b
    WHERE item."id" = b.id
      AND item."operationId" = ${operationId}
  `;
}

export async function checkpointOrFinalizeBatchInTx(input: {
  tx: Prisma.TransactionClient;
  op: AssignmentOperation;
  workerId: string;
  intervalLiteral: string;
  processedItems: number;
  appliedItems: number;
  skippedItems: number;
  lastItemId: string | null;
  checkMissingEnrollmentsForNonEdit: boolean;
  updateLeaseOwnerOnCheckpoint?: boolean;
  recomputeCounts: (db: Db, operationId: string) => Promise<OperationCounts>;
  finalizeOperationInTx: (
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    counts: OperationCounts,
  ) => Promise<BatchProcessResultShape>;
}): Promise<BatchProcessResultShape> {
  const { tx, op, workerId, intervalLiteral } = input;
  const counts = await input.recomputeCounts(tx, op.id);
  const allItemsResolved =
    counts.pending === 0 &&
    counts.processing === 0 &&
    counts.retrying === 0 &&
    counts.failed === 0;

  if (allItemsResolved) {
    let canFinalize = true;
    if (input.checkMissingEnrollmentsForNonEdit && op.type !== 'EDIT_RULE') {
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
      canFinalize = missingCount.length === 0;
    }

    if (canFinalize) {
      const fin = await input.finalizeOperationInTx(tx, op, workerId, counts);
      return {
        operationId: op.id,
        status: fin.status,
        processedItems: input.processedItems,
        appliedItems: input.appliedItems,
        skippedItems: input.skippedItems,
        fenced: fin.fenced,
        needsReview: fin.needsReview,
        completed: fin.completed,
      };
    }
  }

  if (input.updateLeaseOwnerOnCheckpoint) {
    await tx.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "status" = 'PROCESSING'::"AssignmentOperationStatus",
        "appliedCount" = ${counts.applied},
        "retainedCount" = ${counts.retained},
        "protectedCount" = ${counts.protected},
        "skippedCount" = ${counts.skipped},
        "failedCount" = ${counts.failed},
        "checkpointCursor" = ${input.lastItemId},
        "leaseOwner" = ${workerId},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "id" = ${op.id}
        AND "leaseOwner" = ${workerId}
        AND "fenceToken" = ${op.fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;
  } else {
    await tx.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "status" = 'PROCESSING'::"AssignmentOperationStatus",
        "appliedCount" = ${counts.applied},
        "retainedCount" = ${counts.retained},
        "protectedCount" = ${counts.protected},
        "skippedCount" = ${counts.skipped},
        "failedCount" = ${counts.failed},
        "checkpointCursor" = ${input.lastItemId},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${intervalLiteral}::interval,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "id" = ${op.id}
        AND "leaseOwner" = ${workerId}
        AND "fenceToken" = ${op.fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;
  }

  return {
    operationId: op.id,
    status: 'PROCESSING',
    processedItems: input.processedItems,
    appliedItems: input.appliedItems,
    skippedItems: input.skippedItems,
    fenced: false,
    needsReview: false,
    completed: false,
  };
}
