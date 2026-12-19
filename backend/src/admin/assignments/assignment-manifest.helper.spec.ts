import { AssignmentOperation } from '@prisma/client';
import {
  computeRemainingImpactSnapshot,
  formatManifestCursor,
  parseManifestCursor,
} from './assignment-manifest.helper';

describe('assignment-manifest.helper', () => {
  it('parses and formats keyset manifest cursors deterministically', () => {
    expect(parseManifestCursor(null)).toEqual([null, null]);
    expect(parseManifestCursor(undefined)).toEqual([null, null]);
    expect(parseManifestCursor('user-1|course-2')).toEqual([
      'user-1',
      'course-2',
    ]);
    expect(formatManifestCursor('user-1', 'course-2')).toBe('user-1|course-2');
  });

  it('computes remaining impact snapshot with bound offline seat drift and attended drift', async () => {
    const updatedAt = new Date('2026-12-19T00:00:00.000Z');
    const mockDb = {
      assignmentOperationItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'item-1',
            userId: 'u-1',
            courseId: 'c-1',
            enrollmentId: 'enr-1',
            status: 'PENDING',
            pairOutcome: 'REVOKE_CANDIDATE',
          },
        ]),
      },
      $queryRaw: jest.fn().mockResolvedValue([
        {
          id: 'att-new',
          updatedAt,
          userId: 'u-1',
          courseId: 'c-1',
          sessionId: 'sess-1',
          status: 'REGISTERED',
          checkedInAt: null,
          checkedOutAt: null,
          learnerSignatureKey: null,
        },
        {
          id: 'att-checked',
          updatedAt,
          userId: 'u-1',
          courseId: 'c-1',
          sessionId: 'sess-2',
          status: 'CHECKED_IN',
          checkedInAt: updatedAt,
          checkedOutAt: null,
          learnerSignatureKey: null,
        },
      ]),
    };

    const op = {
      id: 'op-1',
      type: 'DELETE_RULE_REVOKE_ELIGIBLE',
      status: 'NEEDS_REVIEW',
      failureCode: 'OFFLINE_SEAT_CONSENT_REQUIRED',
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      offlineSeatConsent: false,
      consentedOfflineSeats: [],
    } as unknown as AssignmentOperation;

    const result = await computeRemainingImpactSnapshot(mockDb as never, op);

    expect(result.remainingCount).toBe(1);
    expect(result.requiresRenewedOfflineConsent).toBe(true);
    expect(result.newlyAddedOfflineSeats).toEqual([
      {
        userId: 'u-1',
        courseId: 'c-1',
        enrollmentId: 'enr-1',
        sessionIds: ['sess-1'],
        seats: [
          {
            sessionId: 'sess-1',
            attendanceId: 'att-new',
            updatedAtMs: updatedAt.getTime(),
          },
        ],
      },
    ]);
    expect(result.attendedDriftPairs).toEqual([
      {
        userId: 'u-1',
        courseId: 'c-1',
        sessionIds: ['sess-2'],
      },
    ]);
    expect(typeof result.remainingPreviewHash).toBe('string');
    expect(result.remainingPreviewHash).toHaveLength(64);
  });
});
