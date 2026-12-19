import { ConflictException } from '@nestjs/common';
import { AssignmentOperation, Prisma } from '@prisma/client';
import {
  assertLeaseStillValidInTx,
  backoffMs,
  cancelAssignmentOperation,
  isTransientDbError,
  MAX_BACKOFF_MS,
  OperationLeaseExpiredError,
  pauseForReviewInTx,
  releaseLeaseOnShutdown,
  verifyAndLockAuthorizingActor,
} from './assignment-operation-lifecycle';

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

describe('assignment-operation-lifecycle', () => {
  it('computes exponential backoff capped at MAX_BACKOFF_MS', () => {
    expect(backoffMs(1)).toBe(2_000);
    expect(backoffMs(2)).toBe(4_000);
    expect(backoffMs(20)).toBe(MAX_BACKOFF_MS);
  });

  it('classifies Prisma and PG transient errors accurately', () => {
    const p2034 = new Prisma.PrismaClientKnownRequestError('conflict', {
      code: 'P2034',
      clientVersion: '6.0.0',
    });
    const pg55p03 = new Prisma.PrismaClientKnownRequestError('lock', {
      code: 'P2010',
      clientVersion: '6.0.0',
      meta: { code: '55P03' },
    });
    const perm = new Error('validation failed');
    expect(isTransientDbError(p2034)).toBe(true);
    expect(isTransientDbError(pg55p03)).toBe(true);
    expect(isTransientDbError(perm)).toBe(false);
  });

  it('throws OperationLeaseExpiredError when lease is no longer valid', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce([{ lease_valid: false }]),
    } as unknown as Prisma.TransactionClient;
    await expect(
      assertLeaseStillValidInTx(tx, 'op-1', 'worker-1', 2),
    ).rejects.toThrow(OperationLeaseExpiredError);
  });

  it('rejects revoked or inactive authorizing actor', async () => {
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: 'admin-1', active: false }]),
    } as unknown as Prisma.TransactionClient;
    const res = await verifyAndLockAuthorizingActor(tx, makeOp());
    expect(res).toEqual(
      expect.objectContaining({ ok: false, code: 'ACTOR_PERMISSION_REVOKED' }),
    );
  });

  it('pauses operation for review and logs audit entry', async () => {
    const tx = {
      assignmentOperation: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'a-1' }) },
    } as unknown as Prisma.TransactionClient;
    const res = await pauseForReviewInTx(
      tx,
      makeOp(),
      'worker-1',
      'ACTOR_PERMISSION_REVOKED',
      'lost permission',
    );
    expect(res.status).toBe('NEEDS_REVIEW');
    expect(res.needsReview).toBe(true);
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('releases lease on shutdown and rejects cancel after effects', async () => {
    const db = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      assignmentOperation: {
        findFirst: jest.fn().mockResolvedValue({ type: 'EDIT_RULE' }),
      },
    } as unknown as Parameters<typeof releaseLeaseOnShutdown>[0];
    await releaseLeaseOnShutdown(db, makeOp(), 'worker-1');
    expect(db.$executeRaw).toHaveBeenCalled();

    const rbac = {
      mutateAcademic: jest.fn(async (_actor, _res, _act, cb) =>
        cb({
          $queryRaw: jest
            .fn()
            .mockResolvedValueOnce([makeOp({ status: 'PROCESSING' })]),
          assignmentOperationItem: { count: jest.fn().mockResolvedValue(0) },
        }),
      ),
    } as unknown as Parameters<typeof cancelAssignmentOperation>[0]['rbac'];

    await expect(
      cancelAssignmentOperation(
        { db, rbac },
        { id: 'admin-1' } as Parameters<typeof cancelAssignmentOperation>[1],
        'op-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
