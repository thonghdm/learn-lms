import {
  AssignmentOperation,
  AssignmentOperationItemStatus,
  AssignmentOperationStatus,
  AssignmentPolicy,
  AssignmentTargetType,
  EnrollmentCancellationReason,
  EnrollmentStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db } from '../../rbac/rbac.service';
import { academic } from '../courses/course-builder.helpers';
import { academicRules } from '../../enrollments/mandatory-course';
import {
  recalculateEnrollmentDeadlinesForCourses,
  ruleSourceMeta,
} from '../../enrollments/enrollment-sources';
import { EnrollmentTargetsService } from './enrollment-targets.service';
import {
  DeleteAssignmentMode,
  expandOrgUnitTree,
  SmartRevokePairDecision,
  sortedStringIds,
} from './smart-revoke-decision';
import { isDeleteOperation } from './operation-actions';
import {
  collectAuthoritativeOtherSources,
  planSmartRevokeBatchPair,
} from './assignment-batch-planner';
import {
  BatchItemRef,
  loadDeleteRuleBatchContextInTx,
  loadEditRuleBatchContextInTx,
  pairKey,
} from './assignment-batch-context';
import {
  BatchProcessResultShape,
  cancelRegisteredOfflineSeatsInTx,
  checkpointOrFinalizeBatchInTx,
  lockOfflineSessionsForUpdateInTx,
  OperationCounts,
  revokeRuleEnrollmentSourcesInTx,
  updateOperationItemOutcomesInTx,
  upsertManualRetentionSourcesInTx,
} from './assignment-batch-writes';

export interface BatchExecutionHooksInput {
  beforeEffects?: (
    op: AssignmentOperation,
    itemIds: string[],
  ) => Promise<void> | void;
  afterCommit?: (
    op: AssignmentOperation,
    result: BatchProcessResultShape,
  ) => Promise<void> | void;
}

export interface BatchExecutorDeps {
  db: PrismaService;
  targets: EnrollmentTargetsService;
  defaultWorkerId: string;
  defaultLeaseMs: number;
  defaultBatchSize: number;
  isLeaseExpiredError: (error: unknown) => boolean;
  isTransientDbError: (error: unknown) => boolean;
  backoffMs: (attempts: number) => number;
  recomputeCounts: (db: Db, operationId: string) => Promise<OperationCounts>;
  verifyAndLockAuthorizingActor: (
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
  ) => Promise<{ ok: true } | { ok: false; code: string; message: string }>;
  assertLeaseStillValidInTx: (
    tx: Prisma.TransactionClient,
    operationId: string,
    workerId: string,
    fenceToken: number,
  ) => Promise<void>;
  pauseForReviewInTx: (
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    code: string,
    message: string,
  ) => Promise<BatchProcessResultShape>;
  finalizeOperationInTx: (
    tx: Prisma.TransactionClient,
    op: AssignmentOperation,
    workerId: string,
    counts: OperationCounts,
  ) => Promise<BatchProcessResultShape>;
}

export async function executeOperationBatch(
  deps: BatchExecutorDeps,
  claimed: AssignmentOperation,
  options?: {
    workerId?: string;
    leaseMs?: number;
    batchSize?: number;
    hooks?: BatchExecutionHooksInput;
  },
): Promise<BatchProcessResultShape> {
  const workerId = options?.workerId ?? deps.defaultWorkerId;
  const leaseMs = options?.leaseMs ?? deps.defaultLeaseMs;
  const batchSize = options?.batchSize ?? deps.defaultBatchSize;
  const intervalLiteral = `${Math.max(1000, Math.floor(leaseMs))} milliseconds`;

  let result: BatchProcessResultShape;
  try {
    result = await deps.db.$transaction(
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
          deps.pauseForReviewInTx(tx, op, workerId, code, message);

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

        const initialAuthCheck = await deps.verifyAndLockAuthorizingActor(
          tx,
          op,
        );
        if ('code' in initialAuthCheck) {
          return pauseForReview(
            initialAuthCheck.code,
            initialAuthCheck.message,
          );
        }

        const batchItems = await tx.$queryRaw<BatchItemRef[]>`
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
          return handleEmptyBatchInTx(
            deps,
            tx,
            op,
            workerId,
            batchSize,
            intervalLiteral,
          );
        }

        if (options?.hooks?.beforeEffects) {
          await options.hooks.beforeEffects(
            op,
            batchItems.map((i) => i.id),
          );
        }

        const finalAuthCheck = await deps.verifyAndLockAuthorizingActor(tx, op);
        if ('code' in finalAuthCheck) {
          return pauseForReview(finalAuthCheck.code, finalAuthCheck.message);
        }

        const uniqueUserIds = [
          ...new Set(batchItems.map((i) => i.userId)),
        ].sort();
        const uniqueCourseIds = [
          ...new Set(batchItems.map((i) => i.courseId)),
        ].sort();

        const lockedEnrollments = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT e."id"
          FROM "Enrollment" e
          WHERE e."userId" = ANY(${uniqueUserIds}::text[])
            AND e."courseId" = ANY(${uniqueCourseIds}::text[])
          ORDER BY e."userId" ASC, e."courseId" ASC
          FOR UPDATE
        `;
        void lockedEnrollments;

        await deps.assertLeaseStillValidInTx(
          tx,
          op.id,
          workerId,
          op.fenceToken,
        );

        if (isDeleteOperation(op.type)) {
          return executeDeleteRuleBatchInTx(
            deps,
            tx,
            op,
            workerId,
            batchItems,
            intervalLiteral,
          );
        }

        if (op.type === 'EDIT_RULE') {
          return executeEditRuleBatchInTx(
            deps,
            tx,
            op,
            workerId,
            batchItems,
            intervalLiteral,
          );
        }

        return executeDeadlineReconcileBatchInTx(
          deps,
          tx,
          op,
          workerId,
          batchItems,
          uniqueUserIds,
          uniqueCourseIds,
          intervalLiteral,
        );
      },
      { timeout: 10_000 },
    );
  } catch (error) {
    if (deps.isLeaseExpiredError(error)) {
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
    const transient = deps.isTransientDbError(error);
    const message =
      error instanceof Error ? error.message : 'Operation batch failed';
    const nextStatus: AssignmentOperationStatus =
      transient && claimed.attempts < claimed.maxAttempts
        ? 'RETRY_PENDING'
        : 'NEEDS_REVIEW';
    const delayLiteral = `${deps.backoffMs(claimed.attempts)} milliseconds`;

    await deps.db.$executeRaw`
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
      await deps.db.auditLog.create({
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

async function handleEmptyBatchInTx(
  deps: BatchExecutorDeps,
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  workerId: string,
  batchSize: number,
  intervalLiteral: string,
): Promise<BatchProcessResultShape> {
  const proposed = (op.proposedConfig ?? {}) as { courseIds?: string[] };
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

  const counts = await deps.recomputeCounts(tx, op.id);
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

  return deps.finalizeOperationInTx(tx, op, workerId, counts);
}

async function executeDeadlineReconcileBatchInTx(
  deps: BatchExecutorDeps,
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  workerId: string,
  batchItems: BatchItemRef[],
  uniqueUserIds: string[],
  uniqueCourseIds: string[],
  intervalLiteral: string,
): Promise<BatchProcessResultShape> {
  const itemIds = batchItems.map((i) => i.id);
  const itemUserIds = batchItems.map((i) => i.userId);
  const itemCourseIds = batchItems.map((i) => i.courseId);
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

  return checkpointOrFinalizeBatchInTx({
    tx,
    op,
    workerId,
    intervalLiteral,
    processedItems: batchItems.length,
    appliedItems: appliedIds.length,
    skippedItems: skippedActiveIds.length + skippedInactiveIds.length,
    lastItemId: batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor,
    checkMissingEnrollmentsForNonEdit: true,
    updateLeaseOwnerOnCheckpoint: true,
    recomputeCounts: deps.recomputeCounts,
    finalizeOperationInTx: deps.finalizeOperationInTx,
  });
}

async function executeDeleteRuleBatchInTx(
  deps: BatchExecutorDeps,
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  workerId: string,
  batchItems: BatchItemRef[],
  intervalLiteral: string,
): Promise<BatchProcessResultShape> {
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
    return deps.pauseForReviewInTx(
      tx,
      op,
      workerId,
      'RULE_DELETED',
      'Referenced assignment rule was deleted.',
    );
  }

  const ctx = await loadDeleteRuleBatchContextInTx(tx, op, batchItems);
  const decisions: Array<{
    item: BatchItemRef;
    enrollment: (typeof ctx.enrollments)[number] | undefined;
    decision: SmartRevokePairDecision;
  }> = [];

  for (const item of batchItems) {
    const pk = pairKey(item.userId, item.courseId);
    const enrollment = ctx.enrollmentMap.get(pk);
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

    const enrSources = ctx.sourcesByEnrollmentId.get(enrollment.id) ?? [];
    const userMeta = ctx.userMetaMap.get(item.userId);
    const { validOtherSources, hasLegacyUnknown } =
      collectAuthoritativeOtherSources({
        sources: enrSources,
        currentRuleId: op.ruleId,
        withdrawnOtherRulePairs: ctx.withdrawnOtherRulePairs,
        userId: item.userId,
        courseId: item.courseId,
        course: enrollment.course,
        userMeta,
        allUnits: ctx.allUnits,
      });

    const planned = planSmartRevokeBatchPair({
      enrollmentStatus: enrollment.status as EnrollmentStatus,
      cancellationReason:
        enrollment.cancellationReason as EnrollmentCancellationReason | null,
      progress: enrollment.progress,
      actionMode,
      offlineSeatConsent: op.offlineSeatConsent,
      consentedEntry: ctx.consentedOfflineMap.get(pk),
      registeredSeats: ctx.offlineRegisteredSeatsMap.get(pk) ?? [],
      validOtherSources,
      hasLegacyUnknown,
      hasCompletedOrCertified: ctx.certSet.has(pk),
      hasOfflineActiveOrAttended: ctx.offlineActiveSet.has(pk),
      hasActiveAssessmentTimer: ctx.timerSet.has(pk),
      hasAssessmentAttempt: ctx.attemptSet.has(pk),
      hasHomeworkSubmission: ctx.homeworkSet.has(pk),
      hasInProgressLearning: ctx.videoSet.has(pk),
      hasPreviewId: Boolean(op.previewId),
      previewItem: ctx.previewOutcomeMap.get(pk),
    });

    if (planned.kind === 'PAUSE_OFFLINE_CONSENT_REQUIRED') {
      return deps.pauseForReviewInTx(
        tx,
        op,
        workerId,
        'OFFLINE_SEAT_CONSENT_REQUIRED',
        'An offline session seat registration was detected after preview; fresh confirmation with offline seat consent is required.',
      );
    }

    decisions.push({ item, enrollment, decision: planned.decision });
  }

  await lockOfflineSessionsForUpdateInTx(
    tx,
    decisions.flatMap((d) => d.decision.releaseOfflineSessionIds),
  );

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
        const released = await cancelRegisteredOfflineSeatsInTx(
          tx,
          decision.releaseOfflineSessionIds,
          enrollment.userId,
          actingAdminId,
        );
        if (released.drifted) {
          return deps.pauseForReviewInTx(
            tx,
            op,
            workerId,
            'OFFLINE_ATTENDANCE_DRIFT',
            'Learner checked in or signed attendance after preview; operation paused for review.',
          );
        }
        offlineSeatsReleased = released.seatsReleased;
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
    await revokeRuleEnrollmentSourcesInTx(
      tx,
      op.ruleId,
      actingAdminId,
      sourceRevokeEnrollmentIds,
      sourceRevokeReasons,
      { scopeAcademic: true, now: ctx.now },
    );
  }

  await upsertManualRetentionSourcesInTx(
    tx,
    op.id,
    rule.programId,
    actingAdminId,
    retentionEnrollmentIds,
    { now: ctx.now },
  );

  if (revokedEnrollmentIds.length > 0) {
    const uniqueRevokedIds = [...new Set(revokedEnrollmentIds)].sort();
    await tx.$executeRaw`
      UPDATE "Enrollment"
      SET
        "status" = 'CANCELLED'::"EnrollmentStatus",
        "cancellationReason" = 'SMART_REVOKE'::"EnrollmentCancellationReason",
        "cancelledAt" = ${ctx.now},
        "cancelledById" = ${actingAdminId ?? null}::text,
        "assignmentRuleId" = CASE
          WHEN "assignmentRuleId" = ${op.ruleId} THEN NULL
          ELSE "assignmentRuleId"
        END,
        "updatedAt" = ${ctx.now}
      WHERE "id" = ANY(${uniqueRevokedIds}::text[])
    `;
  }

  if (decisions.length > 0) {
    await updateOperationItemOutcomesInTx(
      tx,
      op.id,
      op.fenceToken,
      decisions.map((d) => ({
        id: d.item.id,
        status: d.decision.itemStatus,
        actionTaken: d.decision.actionTaken,
        reasonCode: d.decision.reasonCode,
        seatsReleased: seatsReleasedByItemId.get(d.item.id) ?? 0,
        previousDueAtIso: d.enrollment?.dueAt
          ? d.enrollment.dueAt.toISOString()
          : null,
        nextDueAtIso:
          d.decision.itemStatus === 'APPLIED'
            ? null
            : d.enrollment?.dueAt
              ? d.enrollment.dueAt.toISOString()
              : null,
      })),
      ctx.now,
      { updateEnrollmentIdAndReqs: false },
    );
  }

  if (retainedEnrollmentIds.length > 0) {
    const retainedSet = new Set(retainedEnrollmentIds);
    const retainedEnrollments = ctx.enrollments.filter((e) =>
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

  return checkpointOrFinalizeBatchInTx({
    tx,
    op,
    workerId,
    intervalLiteral,
    processedItems: batchItems.length,
    appliedItems: appliedCount,
    skippedItems: skippedCount,
    lastItemId: batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor,
    checkMissingEnrollmentsForNonEdit: true,
    recomputeCounts: deps.recomputeCounts,
    finalizeOperationInTx: deps.finalizeOperationInTx,
  });
}

function matchesAudience(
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
): boolean {
  if (!userMeta.active || !userMeta.hasAcademicMembership) return false;
  if (targetType === 'INDIVIDUAL') {
    return userIds.includes(userId);
  }
  if (userMeta.orgUnitId && orgExpanded.has(userMeta.orgUnitId)) {
    return true;
  }
  return userMeta.roleIds.some((rid) => roleIds.includes(rid));
}

async function executeEditRuleBatchInTx(
  deps: BatchExecutorDeps,
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  workerId: string,
  batchItems: BatchItemRef[],
  intervalLiteral: string,
): Promise<BatchProcessResultShape> {
  if (!op.ruleId) {
    return deps.pauseForReviewInTx(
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
    return deps.pauseForReviewInTx(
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
  const removalMode: DeleteAssignmentMode =
    op.actionMode === 'REVOKE_ELIGIBLE' ||
    proposed.removalMode === 'REVOKE_ELIGIBLE'
      ? 'DELETE_RULE_REVOKE_ELIGIBLE'
      : 'DELETE_RULE_KEEP_ENROLLMENTS';
  const actingAdminId = op.authorizedById ?? op.actorId ?? null;

  const ctx = await loadEditRuleBatchContextInTx(
    tx,
    op,
    rule.programId,
    proposed.policy,
    batchItems,
  );

  const currentOrgExpanded =
    rule.targetType === 'GROUP'
      ? expandOrgUnitTree(ctx.allUnits, sortedStringIds(rule.orgUnitIds))
      : new Set<string>();
  const proposedOrgExpanded =
    proposed.targetType === 'GROUP'
      ? expandOrgUnitTree(ctx.allUnits, proposed.orgUnitIds ?? [])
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

  const currentRoleIds = sortedStringIds(rule.roleIds);
  const currentUserIds = sortedStringIds(rule.userIds);
  const proposedRoleIds = proposed.roleIds ?? [];
  const proposedUserIds = proposed.userIds ?? [];

  for (const item of batchItems) {
    const pk = pairKey(item.userId, item.courseId);
    const enrollment = ctx.enrollmentMap.get(pk);
    const userMeta = ctx.userMetaMap.get(item.userId) ?? {
      active: false,
      hasAcademicMembership: false,
      orgUnitId: null,
      roleIds: [],
    };
    const courseMeta = ctx.courseMetaMap.get(item.courseId);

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
      const set = grantUserIdsByCourse.get(item.courseId) ?? new Set<string>();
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

      const { validOtherSources, hasLegacyUnknown } = courseMeta
        ? collectAuthoritativeOtherSources({
            sources: enrollment.sources,
            currentRuleId: rule.id,
            withdrawnOtherRulePairs: new Set<string>(),
            userId: item.userId,
            courseId: item.courseId,
            course: {
              id: courseMeta.id,
              status: courseMeta.status,
              enrollmentMode: courseMeta.enrollmentMode,
            },
            userMeta: {
              activeAcademic: userMeta.active && userMeta.hasAcademicMembership,
              orgUnitId: userMeta.orgUnitId,
              roleIds: new Set(userMeta.roleIds),
            },
            allUnits: ctx.allUnits,
          })
        : {
            validOtherSources: [],
            hasLegacyUnknown: enrollment.sources.some(
              (src) =>
                src.assignmentRuleId !== rule.id &&
                src.sourceType === 'LEGACY_UNKNOWN',
            ),
          };

      const planned = planSmartRevokeBatchPair({
        enrollmentStatus: enrollment.status as EnrollmentStatus,
        cancellationReason:
          enrollment.cancellationReason as EnrollmentCancellationReason | null,
        progress: enrollment.progress,
        actionMode: removalMode,
        offlineSeatConsent: op.offlineSeatConsent,
        consentedEntry: ctx.consentedOfflineMap.get(pk),
        registeredSeats: ctx.offlineRegisteredSeatsMap.get(pk) ?? [],
        validOtherSources,
        hasLegacyUnknown,
        hasCompletedOrCertified: ctx.certSet.has(pk),
        hasOfflineActiveOrAttended: ctx.offlineActiveSet.has(pk),
        hasActiveAssessmentTimer: ctx.timerSet.has(pk),
        hasAssessmentAttempt: ctx.attemptSet.has(pk),
        hasHomeworkSubmission: ctx.homeworkSet.has(pk),
        hasInProgressLearning: ctx.videoSet.has(pk),
        hasPreviewId: Boolean(op.previewId),
        previewItem: ctx.previewOutcomeMap.get(pk),
        requirePairConsentForPreviewScope: true,
      });

      if (planned.kind === 'PAUSE_OFFLINE_CONSENT_REQUIRED') {
        return deps.pauseForReviewInTx(
          tx,
          op,
          workerId,
          'OFFLINE_SEAT_CONSENT_REQUIRED',
          'An offline session seat registration was detected after preview; fresh confirmation with offline seat consent is required.',
        );
      }

      const decision = planned.decision;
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
    await deps.targets.enroll(tx, targetUsers, [cid], {
      dueAt: proposedDueAt,
      assignmentRuleId: rule.id,
      programId: rule.programId,
      sourceType: sourceMeta.sourceType,
      sourceKey: sourceMeta.sourceKey,
      grantedById: actingAdminId,
    });
  }

  if (sessionsToReleaseByPair.size > 0) {
    await lockOfflineSessionsForUpdateInTx(
      tx,
      [...sessionsToReleaseByPair.values()].flat(),
    );
    for (const [pk, sessionIds] of sessionsToReleaseByPair.entries()) {
      const [userId] = pk.split(':');
      const released = await cancelRegisteredOfflineSeatsInTx(
        tx,
        sessionIds,
        userId,
        actingAdminId,
      );
      if (released.drifted) {
        return deps.pauseForReviewInTx(
          tx,
          op,
          workerId,
          'OFFLINE_ATTENDANCE_DRIFT',
          'Learner checked in or signed attendance after preview; operation paused for review.',
        );
      }
      const itemUpdate = itemUpdates.find((u) =>
        batchItems.find(
          (b) => b.id === u.id && pairKey(b.userId, b.courseId) === pk,
        ),
      );
      if (itemUpdate) itemUpdate.seatsReleased = released.seatsReleased;
    }
  }

  await revokeRuleEnrollmentSourcesInTx(
    tx,
    rule.id,
    actingAdminId,
    revokeSourceEnrollmentIds,
    revokeSourceReasons,
  );

  await upsertManualRetentionSourcesInTx(
    tx,
    op.id,
    rule.programId,
    actingAdminId,
    retentionEnrollmentIds,
  );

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
    ctx.pendingRequests.length > 0 &&
    grantedPairs.size > 0
  ) {
    const programReqUserIds = [
      ...new Set(
        ctx.pendingRequests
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
      priorAppliedItems.map((item) => pairKey(item.userId, item.courseId)),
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
      const pk = pairKey(enrollment.userId, enrollment.courseId);
      if (priorAppliedKeys.has(pk)) {
        allGrantedByOp.add(pk);
      }
    }

    const eligibleRequestIds: Array<{ id: string; pk: string }> = [];
    for (const req of ctx.pendingRequests) {
      if (req.courseId && grantedPairs.has(pairKey(req.userId, req.courseId))) {
        eligibleRequestIds.push({
          id: req.id,
          pk: pairKey(req.userId, req.courseId),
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
            allGrantedByOp.has(pairKey(req.userId, cid)),
          );
        if (allGranted) {
          const anchorCourseId =
            progCourseIds.find((cid) =>
              grantedPairs.has(pairKey(req.userId, cid)),
            ) ?? progCourseIds[0];
          eligibleRequestIds.push({
            id: req.id,
            pk: pairKey(req.userId, anchorCourseId),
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
    await updateOperationItemOutcomesInTx(
      tx,
      op.id,
      op.fenceToken,
      itemUpdates.map((u) => {
        const b = batchItems.find((bi) => bi.id === u.id);
        return {
          id: u.id,
          status: u.status,
          reasonCode: u.reasonCode,
          actionTaken: u.actionTaken,
          enrollmentId: u.enrollmentId,
          nextDueAtIso: u.nextDueAt ? u.nextDueAt.toISOString() : null,
          seatsReleased: u.seatsReleased,
          pendingRequestsResolved: b
            ? (resolvedByPair.get(pairKey(b.userId, b.courseId)) ?? 0)
            : 0,
        };
      }),
      now,
      { updateEnrollmentIdAndReqs: true },
    );
  }

  if (recalculateCourses.size > 0 && recalculateUsers.size > 0) {
    await recalculateEnrollmentDeadlinesForCourses(
      tx,
      [...recalculateCourses],
      [...recalculateUsers],
    );
  }

  return checkpointOrFinalizeBatchInTx({
    tx,
    op,
    workerId,
    intervalLiteral,
    processedItems: batchItems.length,
    appliedItems: appliedCount,
    skippedItems: skippedCount,
    lastItemId: batchItems[batchItems.length - 1]?.id ?? op.checkpointCursor,
    checkMissingEnrollmentsForNonEdit: false,
    recomputeCounts: deps.recomputeCounts,
    finalizeOperationInTx: deps.finalizeOperationInTx,
  });
}
