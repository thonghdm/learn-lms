import { ConflictException } from '@nestjs/common';
import { AssignmentOperation } from '@prisma/client';
import {
  executeOperationBatch,
  BatchExecutorDeps,
} from './assignment-batch-executor';
import {
  cancelRegisteredOfflineSeatsInTx,
  checkpointOrFinalizeBatchInTx,
} from './assignment-batch-writes';
import {
  buildLinkPairSet,
  buildPairSet,
  pairKey,
} from './assignment-batch-context';

function makeOp(
  overrides: Partial<AssignmentOperation> = {},
): AssignmentOperation {
  return {
    id: 'op-1',
    organizationId: 'default-academic',
    type: 'DELETE_RULE_REVOKE_ELIGIBLE',
    source: 'ADMIN',
    ruleId: 'rule-1',
    targetRuleId: 'rule-1',
    previewId: null,
    previewHash: null,
    actionMode: 'REVOKE_ELIGIBLE',
    offlineSeatConsent: false,
    consentedOfflineSeats: null,
    ruleRevision: 1,
    appliedRevision: null,
    actorId: 'admin-1',
    authorizedById: 'admin-1',
    status: 'PROCESSING',
    manifestSealed: true,
    totalItems: 1,
    appliedCount: 0,
    retainedCount: 0,
    protectedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    checkpointCursor: null,
    attempts: 1,
    maxAttempts: 3,
    nextRetryAt: null,
    fenceToken: 2,
    leaseOwner: 'worker-1',
    leaseExpiresAt: new Date(Date.now() + 30_000),
    failureCode: null,
    failureMessage: null,
    failureDetails: null,
    proposedConfig: { courseIds: ['course-1'] },
    startedAt: new Date(),
    completedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  } as AssignmentOperation;
}

class FakeLeaseExpiredError extends Error {}

function makeBaseDeps(
  tx: Record<string, unknown>,
  dbOverrides: Record<string, unknown> = {},
): BatchExecutorDeps {
  return {
    db: {
      $transaction: jest.fn(async (cb: (client: unknown) => Promise<unknown>) =>
        cb(tx),
      ),
      $executeRaw: jest.fn().mockResolvedValue(1),
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      ...dbOverrides,
    } as unknown as BatchExecutorDeps['db'],
    targets: {
      enroll: jest.fn().mockResolvedValue(undefined),
    } as unknown as BatchExecutorDeps['targets'],
    defaultWorkerId: 'worker-1',
    defaultLeaseMs: 30_000,
    defaultBatchSize: 1_000,
    isLeaseExpiredError: (e) => e instanceof FakeLeaseExpiredError,
    isTransientDbError: () => false,
    backoffMs: () => 2_000,
    recomputeCounts: jest.fn().mockResolvedValue({
      pending: 0,
      processing: 0,
      retrying: 0,
      applied: 1,
      retained: 0,
      protected: 0,
      skipped: 0,
      failed: 0,
    }),
    verifyAndLockAuthorizingActor: jest.fn().mockResolvedValue({ ok: true }),
    assertLeaseStillValidInTx: jest.fn().mockResolvedValue(undefined),
    pauseForReviewInTx: jest.fn().mockImplementation(async (_tx, op) => ({
      operationId: op.id,
      status: 'NEEDS_REVIEW',
      processedItems: 0,
      appliedItems: 0,
      skippedItems: 0,
      fenced: false,
      needsReview: true,
      completed: false,
    })),
    finalizeOperationInTx: jest.fn().mockImplementation(async (_tx, op) => ({
      operationId: op.id,
      status: 'COMPLETED',
      processedItems: 0,
      appliedItems: 0,
      skippedItems: 0,
      fenced: false,
      needsReview: false,
      completed: true,
    })),
  };
}

describe('assignment-batch-executor', () => {
  it('fences stale worker when leaseOwner or fenceToken does not match', async () => {
    const op = makeOp({ leaseOwner: 'worker-2', fenceToken: 3 });
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ ...op, lease_valid: true }]),
    };
    const deps = makeBaseDeps(tx);
    const res = await executeOperationBatch(
      deps,
      makeOp({ leaseOwner: 'worker-1', fenceToken: 2 }),
    );
    expect(res.fenced).toBe(true);
    expect(res.processedItems).toBe(0);
  });

  it('pauses for review when authorizing actor permission is revoked', async () => {
    const op = makeOp();
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ ...op, lease_valid: true }]),
      courseAssignmentRule: {
        findFirst: jest.fn().mockResolvedValue({ id: 'rule-1', revision: 1 }),
      },
    };
    const deps = makeBaseDeps(tx);
    (deps.verifyAndLockAuthorizingActor as jest.Mock).mockResolvedValueOnce({
      ok: false,
      code: 'ACTOR_PERMISSION_REVOKED',
      message: 'lost permission',
    });
    const res = await executeOperationBatch(deps, op);
    expect(res.needsReview).toBe(true);
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(deps.pauseForReviewInTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: 'op-1' }),
      'worker-1',
      'ACTOR_PERMISSION_REVOKED',
      'lost permission',
    );
  });

  it('returns fenced=true when assertLeaseStillValidInTx throws lease expired', async () => {
    const op = makeOp();
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ ...op, lease_valid: true }])
        .mockResolvedValueOnce([
          { id: 'item-1', userId: 'u-1', courseId: 'c-1', enrollmentId: 'e-1' },
        ])
        .mockResolvedValueOnce([{ id: 'e-1' }]),
      courseAssignmentRule: {
        findFirst: jest.fn().mockResolvedValue({ id: 'rule-1', revision: 1 }),
      },
    };
    const deps = makeBaseDeps(tx);
    (deps.assertLeaseStillValidInTx as jest.Mock).mockRejectedValueOnce(
      new FakeLeaseExpiredError('expired'),
    );
    const res = await executeOperationBatch(deps, op);
    expect(res.fenced).toBe(true);
    expect(res.needsReview).toBe(false);
  });

  it('transitions to NEEDS_REVIEW and writes audit log on non-transient batch failure', async () => {
    const op = makeOp();
    const tx = {
      $queryRaw: jest.fn().mockRejectedValueOnce(new ConflictException('boom')),
    };
    const deps = makeBaseDeps(tx);
    const res = await executeOperationBatch(deps, op);
    expect(res.needsReview).toBe(true);
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(deps.db.$executeRaw).toHaveBeenCalled();
    expect(deps.db.auditLog.create).toHaveBeenCalled();
  });

  it('detects offline attendance drift before cancelling registered seats', async () => {
    const tx = {
      offlineAttendance: {
        findMany: jest.fn().mockResolvedValueOnce([
          {
            id: 'oa-1',
            status: 'CHECKED_IN',
            checkedInAt: new Date(),
            checkedOutAt: null,
            learnerSignatureKey: null,
          },
        ]),
        updateMany: jest.fn(),
      },
    } as unknown as Parameters<typeof cancelRegisteredOfflineSeatsInTx>[0];

    const res = await cancelRegisteredOfflineSeatsInTx(
      tx,
      ['s-1'],
      'u-1',
      'admin-1',
    );
    expect(res).toEqual({ drifted: true, seatsReleased: 0 });
    expect(tx.offlineAttendance.updateMany).not.toHaveBeenCalled();
  });

  it('builds pair sets and checkpoints when items remain pending', async () => {
    expect(pairKey('u1', 'c1')).toBe('u1:c1');
    expect(buildPairSet([{ userId: 'u1', courseId: 'c1' }]).has('u1:c1')).toBe(
      true,
    );
    expect(
      buildLinkPairSet([
        { userId: 'u1', assessment: { courseLinks: [{ courseId: 'c2' }] } },
      ]).has('u1:c2'),
    ).toBe(true);

    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
    } as unknown as Parameters<typeof checkpointOrFinalizeBatchInTx>[0]['tx'];
    const res = await checkpointOrFinalizeBatchInTx({
      tx,
      op: makeOp(),
      workerId: 'worker-1',
      intervalLiteral: '30000 milliseconds',
      processedItems: 1,
      appliedItems: 1,
      skippedItems: 0,
      lastItemId: 'item-1',
      checkMissingEnrollmentsForNonEdit: false,
      recomputeCounts: jest.fn().mockResolvedValue({
        pending: 1,
        processing: 0,
        retrying: 0,
        applied: 1,
        retained: 0,
        protected: 0,
        skipped: 0,
        failed: 0,
      }),
      finalizeOperationInTx: jest.fn(),
    });
    expect(res.status).toBe('PROCESSING');
    expect(res.completed).toBe(false);
    expect(tx.$executeRaw).toHaveBeenCalled();
  });
});
