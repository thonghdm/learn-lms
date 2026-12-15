const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, rm, utimes, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { ConfigService } = require('@nestjs/config');
const { S3Client, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { StorageKeyFactory } = require('../dist/media-storage/storage-key.factory');
const { MediaStorageService } = require('../dist/media-storage/media-storage.service');
const { MediaFilesService } = require('../dist/admin/media/media-files.service');
const { MediaService } = require('../dist/admin/media/media.service');
const { MediaFoldersService } = require('../dist/admin/media/media-folders.service');
const { MediaController } = require('../dist/admin/media/media.controller');
const { StorageInventoryService } = require('../dist/admin/media/storage-inventory.service');
const { finalizeTemporaryMediaAssets } = require('../dist/admin/media/media-finalization.helper');
const { ConflictException } = require('@nestjs/common');
const {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} = require('../dist/admin/media/media-rollback.helper');

const PNG_BUFFER = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1,
  8, 2, 0, 0, 0, 144, 119, 83, 222,
]);

const IDS = {
  course: '11111111-1111-4111-8111-111111111111',
  actor: '88888888-8888-4888-8888-888888888888',
  otherUser: '99999999-9999-4999-8999-999999999999',
};

function makeActor(id, overrides = {}) {
  return {
    id,
    active: true,
    canAccessConsole: true,
    userRoles: [
      {
        role: {
          isSystemAdmin: false,
          permissions: { media: { view: true, create: true } },
        },
      },
    ],
    ...overrides,
  };
}

test('FL-18 MED-01..MED-19 focused security, lifecycle, inventory and rollback checks', async (t) => {
  await t.test('MED-19A: upload-purpose RBAC and restricted category enforcement', async () => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'fl18-med19a-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);
    const mockDb = {
      course: { findFirst: async () => ({ id: IDS.course }) },
      membership: { findFirst: async () => ({ id: 'mem-1' }) },
      mediaFolder: { findUnique: async () => null },
      mediaAsset: { create: async ({ data }) => ({ id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() }) },
    };
    const rbac = {
      user: async (id) => makeActor(id),
      mutate: async (fn) => fn(mockDb),
    };
    const service = new MediaService(mockDb, rbac, files, new MediaFoldersService(rbac), factory);

    await assert.rejects(
      service.upload(
        { originalname: 'sig.png', mimetype: 'image/png', buffer: PNG_BUFFER },
        { category: 'ATTENDANCE_SIGNATURE' },
        IDS.actor,
      ),
      /restricted/i,
    );
    await assert.rejects(
      service.upload(
        { originalname: 'cover.png', mimetype: 'image/png', buffer: PNG_BUFFER },
        { purpose: 'COURSE_COVER', courseId: IDS.course },
        IDS.actor,
      ),
      /Missing course permission/,
    );
    await assert.rejects(
      service.upload(
        { originalname: 'logo.png', mimetype: 'image/png', buffer: PNG_BUFFER },
        { purpose: 'SITE_LOGO' },
        IDS.actor,
      ),
      /Missing site settings permission/,
    );
  });

  await t.test('MED-19B: temporary asset finalization enforces owner and clears scheduledDeleteAt', async () => {
    const tempId = randomUUID();
    const updatedWhere = [];
    const mockDb = {
      $queryRaw: async () => [
        {
          id: tempId,
          createdById: IDS.actor,
          scheduledDeleteAt: new Date(Date.now() + 86400_000),
          category: 'MEDIA',
        },
      ],
      mediaAsset: {
        updateMany: async (args) => {
          updatedWhere.push(args);
          return { count: 1 };
        },
      },
    };
    await assert.rejects(
      finalizeTemporaryMediaAssets(mockDb, IDS.otherUser, {
        texts: [`/media/assets/${tempId}`],
      }),
      /another user/i,
    );
    assert.equal(updatedWhere.length, 0);

    await finalizeTemporaryMediaAssets(mockDb, IDS.actor, {
      texts: [`<img src="/media/assets/${tempId}">`],
    });
    assert.equal(updatedWhere.length, 1);
    assert.deepEqual(updatedWhere[0].where.id.in, [tempId]);
    assert.equal(updatedWhere[0].data.scheduledDeleteAt, null);
  });

  await t.test('MED-19C: inventory pagination, incomplete scan safety, recent grace window, and System Admin gate', async () => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'fl18-med19c-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'auto',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'staging',
      STORAGE_APP_PREFIX: 'lms',
      B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com',
      B2_REGION: 'us-east-005',
      B2_BUCKET_NAME: 'test-bucket',
      B2_KEY_ID: 'key-id',
      B2_APPLICATION_KEY: 'app-key',
    });
    const factory = new StorageKeyFactory(config);
    const b2 = new MediaStorageService(config, factory);
    t.after(() => b2.onModuleDestroy());
    const files = new MediaFilesService(config, b2, factory);

    const recentKey = factory.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'recent.png', { driver: 'local' });
    const oldKey = factory.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'old.png', { driver: 'local' });
    for (const k of [recentKey, oldKey]) {
      const full = join(sandboxDir, k);
      await mkdir(dirname(full), { recursive: true });
      await writeFile(full, PNG_BUFFER);
    }
    const thirtyMinsAgo = new Date(Date.now() - 30 * 60_000);
    await utimes(join(sandboxDir, oldKey), thirtyMinsAgo, thirtyMinsAgo);

    t.mock.method(S3Client.prototype, 'send', async (cmd) => {
      if (cmd instanceof ListObjectsV2Command) {
        return {
          Contents: [
            { Key: 'lets-learn/2025-01-01/11111111-1111-4111-8111-111111111111.png', Size: 10 },
          ],
          IsTruncated: true,
          NextContinuationToken: 'page-2',
        };
      }
      return {};
    });

    const missingB2Key = factory.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'x.png', { driver: 'b2' });
    const inventoryDb = {
      mediaAsset: {
        findMany: async () => [
          {
            id: randomUUID(),
            storageDriver: 'b2',
            storageKey: missingB2Key,
            mimeType: 'image/png',
            ownerCourseId: null,
            scheduledDeleteAt: null,
          },
        ],
      },
      course: { findMany: async () => [] },
      lesson: { findMany: async () => [] },
      learningProgram: { findMany: async () => [] },
      siteSettings: { findMany: async () => [] },
      certificateTemplate: { findMany: async () => [] },
      announcement: { findMany: async () => [] },
      homeworkSubmissionAttempt: { findMany: async () => [] },
      homeworkAssignmentAttachment: { findMany: async () => [] },
      offlineSession: { findMany: async () => [] },
      offlineAttendance: { findMany: async () => [] },
      certificate: { findMany: async () => [] },
    };

    const inventory = new StorageInventoryService(inventoryDb, files, b2, factory);
    const report = await inventory.generateReport({ includeRemote: true, maxRemotePages: 1, graceMinutes: 15 });
    assert.equal(report.incompleteScan, true);
    assert.ok(report.scanWarnings.length > 0);
    assert.equal(report.summary.missingPhysicalCount, 0);
    assert.equal(report.summary.recentUncommittedCount, 1);
    assert.equal(report.recentUncommittedObjects[0].storageKey, recentKey);
    assert.ok(report.potentialOrphanObjects.some((o) => o.storageKey === oldKey));
    assert.ok(
      report.potentialOrphanObjects.some(
        (o) => o.storageDriver === 'b2' && o.legacyNamespace === true && o.safeToDelete === false,
      ),
    );

    const mediaServiceStub = {
      assertSystemAdmin: async (uid) => {
        if (uid !== IDS.actor) throw new Error('System Admin required');
      },
    };
    const controller = new MediaController(mediaServiceStub, {}, inventory);
    await assert.rejects(
      controller.storageInventory({ includeRemote: 'false' }, { user: { id: IDS.otherUser } }),
      /System Admin required/,
    );
  });

  await t.test('MED-19D: explicit STORAGE_ENV in production and historical structured key readability', async () => {
    assert.throws(
      () => new StorageKeyFactory(new ConfigService({ NODE_ENV: 'production' })),
      /STORAGE_ENV must be explicitly configured in production/,
    );
    const oldProd = new StorageKeyFactory(
      new ConfigService({ STORAGE_ENV: 'production', STORAGE_APP_PREFIX: 'legacy-app' }),
    );
    const newStaging = new StorageKeyFactory(
      new ConfigService({ STORAGE_ENV: 'staging', STORAGE_APP_PREFIX: 'lms' }),
    );
    const stagingWithTrustedRead = new StorageKeyFactory(
      new ConfigService({
        STORAGE_ENV: 'staging',
        STORAGE_APP_PREFIX: 'lms',
        STORAGE_TRUSTED_READ_PREFIXES: 'legacy-app/production/',
      }),
    );
    const oldKey = oldProd.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'Ảnh bìa.png', { driver: 'b2' });
    assert.equal(newStaging.isReadableB2Key(oldKey), false);
    assert.equal(newStaging.isDeletableB2Key(oldKey), false);
    assert.equal(stagingWithTrustedRead.isReadableB2Key(oldKey), true);
    assert.equal(stagingWithTrustedRead.isDeletableB2Key(oldKey), false);
    assert.equal(stagingWithTrustedRead.isWritableKey(oldKey, 'b2'), false);
    assert.equal(newStaging.classifyKey('b2', oldKey), 'UNEXPECTED');
  });

  await t.test('MED-01: forViewer blocks unauthenticated access to restricted/draft assets', async () => {
    const assets = new Map([
      ['sig', { id: 'sig', category: 'ATTENDANCE_SIGNATURE', ownerCourseId: null, scheduledDeleteAt: null }],
      ['tmp', { id: 'tmp', category: 'MEDIA', ownerCourseId: null, scheduledDeleteAt: new Date(Date.now() + 10000), createdById: IDS.actor }],
      ['pub', { id: 'pub', category: 'MEDIA', ownerCourseId: null, scheduledDeleteAt: null }],
    ]);
    const mockDb = {
      mediaAsset: { findUnique: async ({ where }) => assets.get(where.id) ?? null },
      lesson: { findMany: async () => [] },
      course: { count: async () => 1, findFirst: async () => null },
      learningProgram: { count: async () => 0, findFirst: async () => null },
      siteSettings: { count: async () => 0 },
      certificateTemplate: { count: async () => 0, findFirst: async () => null },
      announcement: { count: async () => 0 },
      membership: { findFirst: async () => ({ id: 'm1' }) },
    };
    const rbac = { user: async (id) => makeActor(id) };
    const service = new MediaService(mockDb, rbac, {}, {}, new StorageKeyFactory());

    await assert.rejects(service.forViewer('sig', undefined), /Media asset not found/);
    await assert.rejects(service.forViewer('sig', IDS.actor), /Media asset not found/);
    await assert.rejects(service.forViewer('tmp', undefined), /Media asset not found/);
    const tmpOk = await service.forViewer('tmp', IDS.actor);
    assert.equal(tmpOk.id, 'tmp');
    const pubOk = await service.forViewer('pub', undefined);
    assert.equal(pubOk.id, 'pub');
  });

  await t.test('MED-09/10/11: two-phase remove unlocks DB before unlink and safeRollback preserves ambiguous commits', async () => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'fl18-med09-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);
    const stored = await files.upload(
      { originalname: 'shared.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
    );

    const ambiguousDb = {
      mediaAsset: { findFirst: async () => { throw new Error('DB timeout'); } },
      homeworkSubmissionAttempt: { findFirst: async () => null },
      homeworkAssignmentAttachment: { findFirst: async () => null },
      offlineSession: { findFirst: async () => null },
      offlineAttendance: { findFirst: async () => null },
      certificate: { findFirst: async () => null },
    };
    const rolledBack = await safeRollbackStoredFile(ambiguousDb, files, stored);
    assert.equal(rolledBack, false);
    await files.localFile(stored.storageKey);

    let inMutate = false;
    let removeCalledInsideMutate = false;
    const origRemove = files.remove.bind(files);
    files.remove = async (f) => {
      if (inMutate) removeCalledInsideMutate = true;
      return origRemove(f);
    };
    const assetRow = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: stored.storageKey,
      ownerCourseId: null,
      scheduledDeleteAt: null,
    };
    const db = {
      $queryRaw: async () => [{ id: assetRow.id }],
      mediaAsset: {
        findUnique: async () => assetRow,
        findFirst: async () => null,
        delete: async () => assetRow,
      },
      lesson: { count: async () => 0 },
      course: { count: async () => 0 },
      learningProgram: { count: async () => 0 },
      siteSettings: { count: async () => 0 },
      certificateTemplate: { count: async () => 0 },
      announcement: { count: async () => 0 },
      homeworkSubmissionAttempt: { findFirst: async () => null },
      homeworkAssignmentAttachment: { findFirst: async () => null },
      offlineSession: { findFirst: async () => null },
      offlineAttendance: { findFirst: async () => null },
      certificate: { findFirst: async () => null },
    };
    const rbac = {
      mutate: async (fn) => {
        inMutate = true;
        try {
          return await fn(db);
        } finally {
          inMutate = false;
        }
      },
    };
    const service = new MediaService(db, rbac, files, new MediaFoldersService(rbac), factory);
    const res = await service.remove(assetRow.id);
    assert.equal(res.deleted, true);
    assert.equal(removeCalledInsideMutate, false);
  });

  await t.test('P18-01/02/03/Auth: finalization rejects deleted asset, rollback preserves uncertain commits, EEXIST preserves existing file, and EXPORT/temp auth is scoped', async () => {
    const missingId = randomUUID();
    await assert.rejects(
      finalizeTemporaryMediaAssets(
        { $queryRaw: async () => [], mediaAsset: { updateMany: async () => ({ count: 0 }) } },
        IDS.actor,
        { texts: [`/media/assets/${missingId}`] },
      ),
      /no longer available/,
    );

    let removeCalled = false;
    let dbQueried = false;
    const preservedUncertain = await safeRollbackStoredFile(
      {
        mediaAsset: {
          findFirst: async () => {
            dbQueried = true;
            return null;
          },
        },
      },
      {
        remove: async () => {
          removeCalled = true;
        },
      },
      { storageDriver: 'local', storageKey: 'lms/test/library/images/00000000-0000-4000-8000-000000000001.png' },
      { outcome: classifyTransactionFailure(new Error('ack lost'), true) },
    );
    assert.equal(preservedUncertain, false);
    assert.equal(dbQueried, false);
    assert.equal(removeCalled, false);

    assert.equal(
      classifyTransactionFailure(new ConflictException('dup'), false),
      'CONFIRMED_ROLLBACK',
    );
    assert.equal(
      classifyTransactionFailure(new Error('ECONNRESET'), false),
      'UNKNOWN_OUTCOME',
    );

    const sandboxDir = await mkdtemp(join(tmpdir(), 'fl18-eexist-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const fixedKey = 'lms/test/library/images/00000000-0000-4000-8000-000000000099.png';
    const existingPath = join(sandboxDir, fixedKey);
    await mkdir(dirname(existingPath), { recursive: true });
    await writeFile(existingPath, Buffer.from('existing-owner-data'));
    const origBuildKey = factory.buildKey.bind(factory);
    factory.buildKey = () => fixedKey;
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);
    await assert.rejects(
      files.upload({ originalname: 'new.png', mimetype: 'image/png', buffer: PNG_BUFFER }),
      (err) => err && err.code === 'EEXIST',
    );
    const { readFile } = require('node:fs/promises');
    const surviving = await readFile(existingPath, 'utf8');
    assert.equal(surviving, 'existing-owner-data');
    factory.buildKey = origBuildKey;

    const exportId = randomUUID();
    const tempId = randomUUID();
    const assets = new Map([
      [exportId, { id: exportId, category: 'EXPORT', ownerCourseId: null, scheduledDeleteAt: null, createdById: IDS.actor }],
      [tempId, { id: tempId, category: 'MEDIA', ownerCourseId: null, scheduledDeleteAt: new Date(Date.now() + 10000), createdById: IDS.actor }],
    ]);
    const authDb = {
      mediaAsset: { findUnique: async ({ where }) => assets.get(where.id) ?? null },
      membership: { findFirst: async () => ({ id: 'm1' }) },
    };
    const authRbac = { user: async (id) => makeActor(id) };
    const authMedia = new MediaService(authDb, authRbac, files, new MediaFoldersService(authRbac), factory);
    await assert.rejects(authMedia.forViewer(exportId, IDS.otherUser), /not found/i);
    await assert.rejects(authMedia.forViewer(tempId, IDS.otherUser), /not found/i);
    assert.equal((await authMedia.forViewer(exportId, IDS.actor)).id, exportId);
    assert.equal((await authMedia.forViewer(tempId, IDS.actor)).id, tempId);
  });
});
