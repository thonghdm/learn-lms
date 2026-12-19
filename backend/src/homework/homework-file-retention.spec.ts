import { Prisma } from '@prisma/client';
import {
  cleanupUploadOnError,
  isAmbiguousTransactionOutcome,
  removeUnreferencedStoredFile,
} from './homework-file-retention';

describe('homework-file-retention', () => {
  it('treats commitPending and transient DB errors as ambiguous outcomes', () => {
    expect(isAmbiguousTransactionOutcome(new Error('boom'), true)).toBe(true);
    expect(isAmbiguousTransactionOutcome({ code: '57P01' }, false)).toBe(true);
    expect(isAmbiguousTransactionOutcome({ code: 'ECONNRESET' }, false)).toBe(
      true,
    );
    expect(
      isAmbiguousTransactionOutcome(
        new Prisma.PrismaClientInitializationError('init', '6.0.0'),
        false,
      ),
    ).toBe(true);
    expect(isAmbiguousTransactionOutcome(new Error('validation'), false)).toBe(
      false,
    );
  });

  it('preserves uploaded file when commit outcome is uncertain', async () => {
    const remove = jest.fn();
    const db = {
      homeworkSubmissionAttempt: { count: jest.fn().mockResolvedValue(0) },
      homeworkAssignmentAttachment: { count: jest.fn().mockResolvedValue(0) },
      mediaAsset: { count: jest.fn().mockResolvedValue(0) },
      offlineSession: { count: jest.fn().mockResolvedValue(0) },
      offlineAttendance: { count: jest.fn().mockResolvedValue(0) },
      certificate: { count: jest.fn().mockResolvedValue(0) },
    } as never;

    const deleted = await cleanupUploadOnError(
      db,
      { remove },
      { storageDriver: 'local', storageKey: 'hw/key.pdf' },
      new Error('lost connection'),
      true,
    );
    expect(deleted).toBe(false);
    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes unreferenced file only when all 6 reference counts are zero', async () => {
    const remove = jest.fn().mockResolvedValue(undefined);
    const makeDb = (certificateCount: number) =>
      ({
        homeworkSubmissionAttempt: { count: jest.fn().mockResolvedValue(0) },
        homeworkAssignmentAttachment: { count: jest.fn().mockResolvedValue(0) },
        mediaAsset: { count: jest.fn().mockResolvedValue(0) },
        offlineSession: { count: jest.fn().mockResolvedValue(0) },
        offlineAttendance: { count: jest.fn().mockResolvedValue(0) },
        certificate: { count: jest.fn().mockResolvedValue(certificateCount) },
      }) as never;

    const kept = await removeUnreferencedStoredFile(
      makeDb(1),
      { remove },
      { storageDriver: 'local', storageKey: 'hw/shared.pdf' },
    );
    expect(kept).toBe(false);
    expect(remove).not.toHaveBeenCalled();

    const removed = await removeUnreferencedStoredFile(
      makeDb(0),
      { remove },
      { storageDriver: 'local', storageKey: 'hw/orphan.pdf' },
    );
    expect(removed).toBe(true);
    expect(remove).toHaveBeenCalledWith({
      storageDriver: 'local',
      storageKey: 'hw/orphan.pdf',
    });
  });
});
