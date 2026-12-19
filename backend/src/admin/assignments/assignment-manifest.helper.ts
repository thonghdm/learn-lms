import { AssignmentOperation, Prisma } from '@prisma/client';
import { Db } from '../../rbac/rbac.service';
import { academic } from '../courses/course-builder.helpers';
import { hashCanonicalPayload } from './assignment-edit-canonicalizer';
import {
  BoundOfflineSeat,
  buildConsentedOfflineMap,
  hasBoundSeatConsent,
} from './assignment-offline-consent';

export interface ManifestCandidateRow {
  id: string | null;
  userId: string;
  courseId: string;
  dueAt: Date | null;
  proposedDueAt?: Date | null;
  pairOutcome?: string | null;
}

export type ManifestChunkStepResult =
  | {
      outcome: 'EMPTY_SEALED';
      insertedItems: number;
    }
  | {
      outcome: 'CHUNK_ADVANCED';
      manifestSealed: false;
      totalItems: number;
      insertedItems: number;
    }
  | {
      outcome: 'SEALED';
      manifestSealed: true;
      totalItems: number;
      insertedItems: number;
    };

export function parseManifestCursor(
  checkpointCursor: string | null | undefined,
): [string | null, string | null] {
  if (!checkpointCursor) return [null, null];
  const [userId, courseId] = checkpointCursor.split('|');
  return [userId ?? null, courseId ?? null];
}

export function formatManifestCursor(userId: string, courseId: string): string {
  return `${userId}|${courseId}`;
}

export async function prepareManifestChunkInTx(
  tx: Prisma.TransactionClient,
  op: AssignmentOperation,
  options: {
    workerId: string;
    chunkSize: number;
    intervalLiteral: string;
  },
): Promise<ManifestChunkStepResult> {
  const proposed = (op.proposedConfig ?? {}) as { courseIds?: string[] };
  const courseIds = Array.isArray(proposed.courseIds) ? proposed.courseIds : [];
  const [cursorUserId, cursorCourseId] = parseManifestCursor(
    op.checkpointCursor,
  );

  const candidates: ManifestCandidateRow[] =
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
          LIMIT ${options.chunkSize}
        `
      : courseIds.length > 0
        ? await tx.$queryRaw<
            Array<{
              id: string | null;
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
            LIMIT ${options.chunkSize}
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

  const hasMore = candidates.length === options.chunkSize;
  if (hasMore) {
    const last = candidates[candidates.length - 1];
    const nextCursor = formatManifestCursor(last.userId, last.courseId);
    const currentTotal = await tx.assignmentOperationItem.count({
      where: { operationId: op.id },
    });
    await tx.$executeRaw`
      UPDATE "AssignmentOperation"
      SET
        "checkpointCursor" = ${nextCursor},
        "totalItems" = ${currentTotal},
        "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${options.intervalLiteral}::interval,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "id" = ${op.id}
        AND "leaseOwner" = ${options.workerId}
        AND "fenceToken" = ${op.fenceToken}
        AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
    `;
    return {
      outcome: 'CHUNK_ADVANCED',
      manifestSealed: false,
      totalItems: currentTotal,
      insertedItems: candidates.length,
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
    return {
      outcome: 'EMPTY_SEALED',
      insertedItems: candidates.length,
    };
  }

  await tx.$executeRaw`
    UPDATE "AssignmentOperation"
    SET
      "manifestSealed" = TRUE,
      "totalItems" = ${totalItems},
      "checkpointCursor" = NULL,
      "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + ${options.intervalLiteral}::interval,
      "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
    WHERE "id" = ${op.id}
      AND "leaseOwner" = ${options.workerId}
      AND "fenceToken" = ${op.fenceToken}
      AND "status" = 'PROCESSING'::"AssignmentOperationStatus"
  `;

  return {
    outcome: 'SEALED',
    manifestSealed: true,
    totalItems,
    insertedItems: candidates.length,
  };
}

export async function computeRemainingImpactSnapshot(
  db: Db,
  op: AssignmentOperation,
) {
  const remainingItems = await db.assignmentOperationItem.findMany({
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

  const consentedMap = buildConsentedOfflineMap(
    (op as AssignmentOperation & { consentedOfflineSeats?: unknown })
      .consentedOfflineSeats,
  );
  const newlyAddedOfflineSeats: Array<{
    userId: string;
    courseId: string;
    enrollmentId: string | null;
    sessionIds: string[];
    seats: BoundOfflineSeat[];
  }> = [];
  const attendedDriftPairs: Array<{
    userId: string;
    courseId: string;
    sessionIds: string[];
  }> = [];

  if (remainingItems.length > 0) {
    const userIds = [...new Set(remainingItems.map((i) => i.userId))];
    const courseIds = [...new Set(remainingItems.map((i) => i.courseId))];
    const attendances = await db.$queryRaw<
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

    const regByPair = new Map<string, BoundOfflineSeat[]>();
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
      const regSeats = (regByPair.get(pk) ?? []).sort(
        (a, b) =>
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
        (seat) =>
          !hasBoundSeatConsent(op.offlineSeatConsent, consentedEntry, seat),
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

  const remainingPreviewHash = hashCanonicalPayload({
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
