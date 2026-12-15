import { HomeworkService } from './homework.service';
import { HomeworkFilePurgeWorker } from './homework-file-purge.worker';

const stored = { storageDriver: 'local', storageKey: 'work.pdf' };
const file = {
  originalname: 'work.pdf',
  mimetype: 'application/pdf',
  buffer: Buffer.from('%PDF-1.7\n'),
};

function fixture() {
  const reference = () => ({
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ id: 'attempt' }),
  });
  const db = {
    homeworkSubmissionAttempt: reference(),
    homeworkAssignmentAttachment: reference(),
    mediaAsset: reference(),
    homeworkSubmission: {
      create: jest.fn().mockResolvedValue({ id: 'owner' }),
    },
    homeworkFileDeletion: {
      findMany: jest.fn().mockResolvedValue([
        {
          ...stored,
          id: 'job',
          ownerType: 'HomeworkSubmission',
          ownerId: 'owner',
          attempts: 0,
        },
      ]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      update: jest.fn(),
      count: jest.fn().mockResolvedValue(1),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ id: 'enrollment' }]),
    authSession: {
      findFirst: jest.fn().mockResolvedValue({ user: { orgUnitId: null } }),
    },
    $transaction: jest.fn().mockImplementation(async (run) => run(db)),
  };
  const media = {
    upload: jest.fn().mockResolvedValue(stored),
    remove: jest.fn(),
  };
  const audit = { recordInTransaction: jest.fn() };
  const service = new HomeworkService(
    db as never,
    {} as never,
    {} as never,
    audit as never,
    media as never,
    {} as never,
    {} as never,
  );
  Object.assign(service, {
    assertCanSubmit: async () => ({ course: {}, assignment: {} }),
  });
  const submit = () =>
    service.submit('course', 'assignment', 'user', file, {}, 'session');
  const worker = new HomeworkFilePurgeWorker(db as never, media as never);
  return { db, media, submit, worker, audit };
}

describe('homework upload and purge', () => {
  it('keeps the file if COMMIT acknowledgement is lost before reads see the row', async () => {
    const { db, media, submit } = fixture();
    db.$transaction.mockImplementationOnce(async (run) => {
      await run(db);
      throw new Error('lost ACK');
    });
    await expect(submit()).rejects.toThrow('lost ACK');
    expect(media.remove).not.toHaveBeenCalled();
  });

  it.each([
    'homeworkSubmissionAttempt',
    'homeworkAssignmentAttachment',
    'mediaAsset',
  ] as const)(
    'protects a shared key in %s during rollback and purge',
    async (model) => {
      const { db, media, submit, worker, audit } = fixture();
      audit.recordInTransaction.mockRejectedValue(new Error('rollback'));
      db[model].count.mockResolvedValue(1);
      db[model].findFirst.mockResolvedValue({ id: 'other' });
      await expect(submit()).rejects.toThrow('rollback');
      expect(db[model].count).toHaveBeenCalledWith({ where: stored });
      expect(await worker.processPending()).toEqual({ failed: 1, deleted: 0 });
      expect(db[model].findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining(stored) }),
      );
      expect(media.remove).not.toHaveBeenCalled();
    },
  );

  it('fails closed and rechecks references on every retry', async () => {
    const { db, media, submit, worker, audit } = fixture();
    audit.recordInTransaction.mockRejectedValue(new Error('rollback'));
    db.mediaAsset.count.mockRejectedValueOnce(new Error('offline'));
    await expect(submit()).rejects.toMatchObject({ status: 503 });
    db.mediaAsset.findFirst
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ id: 'shared' });
    for (let i = 0; i < 2; i++) {
      expect((await worker.processPending()).failed).toBe(1);
      expect(media.remove).not.toHaveBeenCalled();
    }
    media.remove.mockRejectedValueOnce(new Error('storage unavailable'));
    expect((await worker.processPending()).failed).toBe(1);
    db.mediaAsset.findFirst.mockResolvedValueOnce({ id: 'shared' });
    expect((await worker.processPending()).failed).toBe(1);
    expect(media.remove).toHaveBeenCalledTimes(1);
    expect((await worker.processPending()).deleted).toBe(1);
    expect(media.remove).toHaveBeenCalledTimes(2);
    expect(media.remove).toHaveBeenLastCalledWith(stored);
  });
});
