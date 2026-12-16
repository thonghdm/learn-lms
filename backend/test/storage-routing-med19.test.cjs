const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { ConfigService } = require('@nestjs/config');
const { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { StorageKeyFactory } = require('../dist/media-storage/storage-key.factory');
const { MediaStorageService } = require('../dist/media-storage/media-storage.service');
const { MediaFilesService } = require('../dist/admin/media/media-files.service');
const { MediaService } = require('../dist/admin/media/media.service');
const { MediaFoldersService } = require('../dist/admin/media/media-folders.service');
const { MediaCleanupWorker } = require('../dist/admin/media/media-cleanup.worker');
const { StorageInventoryService } = require('../dist/admin/media/storage-inventory.service');
const { HomeworkFilePurgeWorker } = require('../dist/homework/homework-file-purge.worker');
const { AdminService } = require('../dist/admin/admin.service');

const PNG_BUFFER = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1,
  8, 2, 0, 0, 0, 144, 119, 83, 222,
]);
const MP4_BUFFER = Buffer.from([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  0x6d, 0x70, 0x34, 0x32, 0x00, 0x00, 0x00, 0x00,
]);

const B2_SETTINGS = {
  STORAGE_ENV: 'staging',
  STORAGE_APP_PREFIX: 'lms',
  B2_ENDPOINT: 'https://s3.us-east-005.backblazeb2.com',
  B2_REGION: 'us-east-005',
  B2_BUCKET_NAME: 'test-bucket',
  B2_KEY_ID: 'key-id',
  B2_APPLICATION_KEY: 'app-key',
};

const IDS = {
  course: '11111111-1111-4111-8111-111111111111',
  lesson: '22222222-2222-4222-8222-222222222222',
  program: '33333333-3333-4333-8333-333333333333',
  assignment: '44444444-4444-4444-8444-444444444444',
  submission: '55555555-5555-4555-8555-555555555555',
  session: '66666666-6666-4666-8666-666666666666',
  user: '77777777-7777-4777-8777-777777777777',
  actor: '88888888-8888-4888-8888-888888888888',
};

test('MED-19 structured storage organization and automatic file routing', async (t) => {
  await t.test('1. automatic prefix selection by upload purpose', async () => {
    const factory = new StorageKeyFactory(
      new ConfigService({ STORAGE_ENV: 'production', STORAGE_APP_PREFIX: 'lms' }),
    );
    const cases = [
      [{ purpose: 'LIBRARY_IMAGE' }, 'cover.png', /^lms\/production\/library\/images\/[0-9a-f-]{36}\.png$/],
      [{ purpose: 'LIBRARY_VIDEO' }, 'clip.mp4', /^lms\/production\/library\/videos\/[0-9a-f-]{36}\.mp4$/],
      [{ purpose: 'LIBRARY_DOCUMENT' }, 'guide.pdf', /^lms\/production\/library\/documents\/[0-9a-f-]{36}\.pdf$/],
      [{ purpose: 'COURSE_COVER', courseId: IDS.course }, 'cover.jpg', new RegExp(`^lms/production/courses/${IDS.course}/covers/[0-9a-f-]{36}\\.jpg$`)],
      [{ purpose: 'LESSON_VIDEO', courseId: IDS.course, lessonId: IDS.lesson }, 'v.mp4', new RegExp(`^lms/production/courses/${IDS.course}/lessons/${IDS.lesson}/videos/[0-9a-f-]{36}\\.mp4$`)],
      [{ purpose: 'LESSON_IMAGE', courseId: IDS.course, lessonId: IDS.lesson }, 'i.png', new RegExp(`^lms/production/courses/${IDS.course}/lessons/${IDS.lesson}/images/[0-9a-f-]{36}\\.png$`)],
      [{ purpose: 'LESSON_ATTACHMENT', courseId: IDS.course, lessonId: IDS.lesson }, 'a.pdf', new RegExp(`^lms/production/courses/${IDS.course}/lessons/${IDS.lesson}/attachments/[0-9a-f-]{36}\\.pdf$`)],
      [{ purpose: 'PROGRAM_COVER', programId: IDS.program }, 'p.webp', new RegExp(`^lms/production/programs/${IDS.program}/covers/[0-9a-f-]{36}\\.webp$`)],
      [{ purpose: 'HOMEWORK_SUBMISSION', assignmentId: IDS.assignment, submissionId: IDS.submission }, 'hw.pdf', new RegExp(`^lms/production/homework/${IDS.assignment}/${IDS.submission}/[0-9a-f-]{36}\\.pdf$`)],
      [{ purpose: 'HOMEWORK_ATTACHMENT', assignmentId: IDS.assignment }, 'prompt.pdf', new RegExp(`^lms/production/homework/${IDS.assignment}/attachments/[0-9a-f-]{36}\\.pdf$`)],
      [{ purpose: 'CERTIFICATE_TEMPLATE' }, 'tpl.png', /^lms\/production\/certificates\/templates\/[0-9a-f-]{36}\.png$/],
      [{ purpose: 'CERTIFICATE_EXTERNAL' }, 'ext.pdf', /^lms\/production\/certificates\/external\/[0-9a-f-]{36}\.pdf$/],
      [{ purpose: 'ATTENDANCE_SIGNATURE', sessionId: IDS.session }, 'sig.png', new RegExp(`^lms/production/attendance/${IDS.session}/signatures/[0-9a-f-]{36}\\.png$`)],
      [{ purpose: 'USER_AVATAR', userId: IDS.user }, 'avatar.png', new RegExp(`^lms/production/users/${IDS.user}/avatars/[0-9a-f-]{36}\\.png$`)],
      [{ purpose: 'SITE_LOGO' }, 'logo.png', /^lms\/production\/site\/logos\/[0-9a-f-]{36}\.png$/],
      [{ purpose: 'SITE_BANNER' }, 'banner.jpg', /^lms\/production\/site\/banners\/[0-9a-f-]{36}\.jpg$/],
      [{ purpose: 'TEMPORARY' }, 'draft.png', /^lms\/production\/temporary\/[0-9a-f-]{36}\.png$/],
    ];
    for (const [context, name, pattern] of cases) {
      const key = factory.buildKey(context, name, { driver: 'local' });
      assert.match(key, pattern);
    }

    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-routing-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factoryTest = new StorageKeyFactory(config);
    const files = new MediaFilesService(config, new MediaStorageService(config, factoryTest), factoryTest);
    const createdAssets = [];
    const mockDb = {
      course: { findFirst: async ({ where }) => (where.id === IDS.course ? { id: IDS.course } : null) },
      lesson: { findFirst: async () => null },
      learningProgram: { findFirst: async () => null, findUnique: async () => null },
      user: { findFirst: async () => null },
      membership: { findFirst: async () => ({ id: 'mem-1' }) },
      mediaFolder: { findUnique: async () => null },
      mediaAsset: {
        create: async ({ data }) => {
          const record = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
          createdAssets.push(record);
          return record;
        },
      },
    };
    const rbac = {
      user: async (id) => ({
        id,
        active: true,
        userRoles: [{ role: { isSystemAdmin: true, permissions: {} } }],
      }),
      mutate: async (fn) => fn(mockDb),
    };
    const mediaService = new MediaService(mockDb, rbac, files, new MediaFoldersService(rbac), factoryTest);

    const autoImg = await mediaService.upload(
      { originalname: 'photo.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      {},
      IDS.actor,
    );
    assert.match(autoImg.storageKey, /^lms\/test\/library\/images\/[0-9a-f-]{36}\.png$/);
    assert.equal(autoImg.scheduledDeleteAt, null);

    const autoVid = await mediaService.upload(
      { originalname: 'lesson.mp4', mimetype: 'video/mp4', buffer: MP4_BUFFER },
      {},
      IDS.actor,
    );
    assert.match(autoVid.storageKey, /^lms\/test\/library\/videos\/[0-9a-f-]{36}\.mp4$/);

    const draftCover = await mediaService.upload(
      { originalname: 'unsaved.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER' },
      IDS.actor,
    );
    assert.match(
      draftCover.storageKey,
      /^lms\/test\/temporary\/course-covers\/[0-9a-f-]{36}\.png$/,
    );
    assert.ok(draftCover.scheduledDeleteAt instanceof Date);
  });

  await t.test('2. workspace and environment isolation', async () => {
    const prodFactory = new StorageKeyFactory(
      new ConfigService({ STORAGE_ENV: 'production', STORAGE_APP_PREFIX: 'acme' }),
    );
    const stagingFactory = new StorageKeyFactory(
      new ConfigService({ STORAGE_ENV: 'staging', STORAGE_APP_PREFIX: 'acme' }),
    );
    const defaultKey = prodFactory.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'a.png');
    assert.match(defaultKey, /^acme\/production\/library\/images\/[0-9a-f-]{36}\.png$/);

    const tenantKey = prodFactory.buildKey(
      { purpose: 'COURSE_COVER', workspaceId: 'org-alpha', courseId: IDS.course },
      'c.png',
    );
    assert.match(
      tenantKey,
      new RegExp(`^acme/production/workspaces/org-alpha/courses/${IDS.course}/covers/[0-9a-f-]{36}\\.png$`),
    );

    assert.equal(prodFactory.isManagedB2Key(tenantKey), true);
    assert.equal(prodFactory.isWritableKey(tenantKey, 'b2'), true);
    assert.equal(stagingFactory.isWritableKey(tenantKey, 'b2'), false);
    assert.equal(stagingFactory.isManagedB2Key(tenantKey), false);
    assert.equal(stagingFactory.isDeletableB2Key(tenantKey), false);
    assert.equal(stagingFactory.classifyKey('b2', tenantKey), 'UNEXPECTED');

    const stagingWithTrustedRead = new StorageKeyFactory(
      new ConfigService({
        STORAGE_ENV: 'staging',
        STORAGE_APP_PREFIX: 'acme',
        STORAGE_TRUSTED_READ_PREFIXES: 'acme/production/',
      }),
    );
    assert.equal(stagingWithTrustedRead.isReadableB2Key(tenantKey), true);
    assert.equal(stagingWithTrustedRead.isDeletableB2Key(tenantKey), false);

    const stagingB2 = new MediaStorageService(
      new ConfigService({ ...B2_SETTINGS, STORAGE_ENV: 'staging', STORAGE_APP_PREFIX: 'acme' }),
      stagingFactory,
    );
    t.after(() => stagingB2.onModuleDestroy());
    await assert.rejects(stagingB2.signGetObject('foreign/unmanaged/key.png'), /Invalid LMS media key/);
    await assert.rejects(stagingB2.deleteFile('foreign/unmanaged/key.png'), /Invalid LMS media key/);
  });

  await t.test('3. rejection of malicious paths, invalid entity IDs, and B2 external certificates', async () => {
    const factory = new StorageKeyFactory(new ConfigService({ STORAGE_ENV: 'development' }));
    assert.throws(
      () => factory.buildKey({ purpose: 'COURSE_COVER', courseId: '../escape' }, 'a.png'),
      /Invalid or missing courseId/,
    );
    assert.throws(
      () => factory.buildKey({ purpose: 'COURSE_COVER', workspaceId: '../other', courseId: IDS.course }, 'a.png'),
      /Invalid workspace identifier/,
    );
    assert.throws(
      () => factory.buildKey({ purpose: 'LIBRARY_IMAGE' }, 'evil.svg'),
      /Unsafe file extension/,
    );
    assert.throws(
      () => factory.buildKey({ purpose: 'CERTIFICATE_EXTERNAL' }, 'cert.pdf', { driver: 'b2' }),
      /local storage/,
    );
    for (const badKey of [
      'root-file.png',
      '../secret.png',
      'lms/development/library/images/../../secret.png',
      'lms\\development\\library\\images\\file.png',
      'https://example.com/lms/development/library/images/a.png',
      `lms/development/certificates/external/${randomUUID()}.pdf`,
    ]) {
      assert.equal(factory.isManagedB2Key(badKey), false);
    }

    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-invalid-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);
    const mockDb = {
      course: { findFirst: async () => null },
      lesson: { findFirst: async () => null },
      membership: { findFirst: async () => ({ id: 'mem-1' }) },
    };
    const rbac = {
      user: async (id) => ({
        id,
        active: true,
        userRoles: [{ role: { isSystemAdmin: true, permissions: {} } }],
      }),
      mutate: async (fn) => fn(mockDb),
    };
    const mediaService = new MediaService(mockDb, rbac, files, new MediaFoldersService(rbac), factory);

    await assert.rejects(
      mediaService.upload(
        { originalname: 'a.png', mimetype: 'image/png', buffer: PNG_BUFFER },
        { purpose: 'COURSE_COVER', courseId: IDS.course },
        IDS.actor,
      ),
      /Course not found/,
    );
    await assert.rejects(
      mediaService.upload(
        { originalname: 'a.png', mimetype: 'image/png', buffer: PNG_BUFFER },
        { purpose: 'LESSON_IMAGE', lessonId: IDS.lesson },
        IDS.actor,
      ),
      /courseId is required/,
    );
  });

  await t.test('4. no physical object movement during logical folder rename or move', async (t2) => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-folders-'));
    t2.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const b2 = new MediaStorageService(config, factory);
    const files = new MediaFilesService(config, b2, factory);
    const stored = await files.upload(
      { originalname: 'doc.txt', mimetype: 'text/plain', buffer: Buffer.from('hello') },
      { purpose: 'LIBRARY_DOCUMENT' },
    );
    const folder = { id: randomUUID(), name: 'Initial', parentId: null, isLocked: false };
    const folder2 = { id: randomUUID(), name: 'Target', parentId: null, isLocked: false };
    const asset = { id: randomUUID(), folderId: folder.id, storageDriver: 'local', storageKey: stored.storageKey };
    const mockDb = {
      mediaFolder: {
        findUnique: async ({ where }) => (where.id === folder.id ? folder : where.id === folder2.id ? folder2 : null),
        update: async ({ where, data }) => ({ ...folder, ...data, id: where.id }),
      },
      mediaAsset: {
        findMany: async () => [asset],
        updateMany: async ({ data }) => {
          asset.folderId = data.folderId;
          return { count: 1 };
        },
      },
    };
    const rbac = { mutate: async (fn) => fn(mockDb) };
    const foldersService = new MediaFoldersService(rbac);
    const mediaService = new MediaService(mockDb, rbac, files, foldersService, factory);

    let fileOpsCalled = 0;
    t2.mock.method(files, 'upload', async () => {
      fileOpsCalled++;
      throw new Error('Should not upload');
    });
    t2.mock.method(files, 'copy', async () => {
      fileOpsCalled++;
      throw new Error('Should not copy');
    });
    t2.mock.method(files, 'remove', async () => {
      fileOpsCalled++;
      throw new Error('Should not remove');
    });

    const renamed = await foldersService.update(folder.id, { name: 'Renamed' });
    assert.equal(renamed.name, 'Renamed');
    await mediaService.move({ assetIds: [asset.id], targetFolderId: folder2.id });
    assert.equal(fileOpsCalled, 0);
    assert.equal(asset.storageKey, stored.storageKey);
    const physicalPath = await files.localFile(asset.storageKey);
    assert.equal((await readFile(physicalPath)).toString(), 'hello');
  });

  await t.test('5. existing legacy assets remain readable and inventory report is read-only', async (t2) => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-legacy-'));
    t2.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const b2 = new MediaStorageService(new ConfigService({ ...B2_SETTINGS, STORAGE_ENV: 'test' }), factory);
    t2.after(() => b2.onModuleDestroy());
    const files = new MediaFilesService(config, b2, factory);

    const legacyLocalKey = `${randomUUID()}.txt`;
    await writeFile(join(sandboxDir, legacyLocalKey), 'legacy-local-content');
    const localPath = await files.localFile(legacyLocalKey);
    assert.equal((await readFile(localPath)).toString(), 'legacy-local-content');

    const legacyB2Key = `lets-learn/2026-12-07/${randomUUID()}.pdf`;
    const signed = await b2.signGetObject(legacyB2Key, 600);
    assert.ok(signed.url.includes(legacyB2Key));

    const orphanKey = factory.buildKey({ purpose: 'LIBRARY_DOCUMENT' }, 'orphan.txt');
    await mkdir(dirname(join(sandboxDir, orphanKey)), { recursive: true });
    await writeFile(join(sandboxDir, orphanKey), 'orphan-data');

    const extCertKey = `${randomUUID()}.pdf`;
    await mkdir(join(sandboxDir, 'external-certificates'), { recursive: true });
    await writeFile(join(sandboxDir, 'external-certificates', extCertKey), '%PDF-1.4');

    const missingKey = `${randomUUID()}.png`;
    const asset1 = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: legacyLocalKey,
      mimeType: 'text/plain',
      ownerCourseId: null,
      scheduledDeleteAt: null,
    };
    const asset2 = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: legacyLocalKey,
      mimeType: 'text/plain',
      ownerCourseId: null,
      scheduledDeleteAt: null,
    };
    const assetMissing = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: missingKey,
      mimeType: 'image/png',
      ownerCourseId: IDS.course,
      scheduledDeleteAt: null,
    };

    const inventoryDb = {
      mediaAsset: { findMany: async () => [asset1, asset2, assetMissing] },
      course: { findMany: async () => [] },
      lesson: { findMany: async () => [] },
      learningProgram: { findMany: async () => [] },
      siteSettings: { findMany: async () => [] },
      certificateTemplate: { findMany: async () => [] },
      homeworkSubmissionAttempt: { findMany: async () => [] },
      homeworkAssignmentAttachment: { findMany: async () => [] },
      offlineSession: { findMany: async () => [] },
      offlineAttendance: { findMany: async () => [] },
      certificate: { findMany: async () => [{ id: randomUUID(), fileStorageKey: extCertKey }] },
    };

    const inventory = new StorageInventoryService(inventoryDb, files, b2, factory);
    const report = await inventory.generateReport({ graceMinutes: 0 });
    assert.equal(report.readOnly, true);
    assert.equal(report.requiresApprovalForMigration, true);
    assert.equal(report.summary.unstructuredLegacyCount, 3);
    assert.equal(report.summary.missingPhysicalCount, 1);
    assert.equal(report.summary.potentialOrphanCount, 1);
    assert.equal(report.summary.sharedReferenceCount, 1);
    assert.equal(report.summary.externalCertificatesLocalOnlyCount, 1);
    assert.equal(report.potentialOrphanObjects[0].storageKey, orphanKey);
    assert.ok(
      report.proposedMigrations.some(
        (m) =>
          m.sourceKey === missingKey &&
          m.proposedPrefix === `lms/test/courses/${IDS.course}/covers`,
      ),
    );
  });

  await t.test('6. course duplication creates correctly owned media', async () => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-dup-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);

    const coverStored = await files.upload(
      { originalname: 'cover.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER', courseId: IDS.course },
    );
    const lessonImgStored = await files.upload(
      { originalname: 'diagram.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LESSON_IMAGE', courseId: IDS.course, lessonId: IDS.lesson },
    );
    const sharedStored = await files.upload(
      { originalname: 'shared.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
    );

    const coverAsset = {
      id: randomUUID(),
      folderId: null,
      originalName: 'cover.png',
      storageDriver: 'local',
      storageKey: coverStored.storageKey,
      mimeType: 'image/png',
      sizeBytes: BigInt(PNG_BUFFER.length),
      category: 'MEDIA',
      ownerCourseId: IDS.course,
    };
    const lessonImgAsset = {
      id: randomUUID(),
      folderId: null,
      originalName: 'diagram.png',
      storageDriver: 'local',
      storageKey: lessonImgStored.storageKey,
      mimeType: 'image/png',
      sizeBytes: BigInt(PNG_BUFFER.length),
      category: 'MEDIA',
      ownerCourseId: IDS.course,
    };
    const sharedAsset = {
      id: randomUUID(),
      folderId: null,
      originalName: 'shared.png',
      storageDriver: 'local',
      storageKey: sharedStored.storageKey,
      mimeType: 'image/png',
      sizeBytes: BigInt(PNG_BUFFER.length),
      category: 'MEDIA',
      ownerCourseId: null,
    };

    const sourceCourse = {
      id: IDS.course,
      code: 'CRS-1',
      title: 'Course 1',
      description: 'Desc',
      imageUrl: `/media/assets/${coverAsset.id}`,
      price: 0,
      authorId: IDS.actor,
      deliveryMode: 'ONLINE',
      enrollmentMode: 'OPEN',
      primaryLanguage: 'vi',
      trainingHours: 1,
      certificationEnabled: false,
      certificateTemplateId: null,
      surveyTemplateId: null,
      courseTags: [],
      lessons: [
        {
          id: IDS.lesson,
          title: 'L1',
          description: null,
          content: `![img](/media/assets/${lessonImgAsset.id})`,
          videoUrl: null,
          minReadMinutes: 1,
          videoCompletionPercent: 80,
          videoDurationSeconds: 0,
          glossaryJson: null,
          primaryMediaId: sharedAsset.id,
          attachmentMediaIds: [],
          order: 1,
          contentHash: 'h',
        },
      ],
    };

    const createdAssets = [];
    const createdLessons = [];
    let createdCourseId = null;

    const mockDb = {
      $queryRaw: async () => [{ id: IDS.course }],
      user: {
        findUnique: async () => ({
          id: IDS.actor,
          active: true,
          userRoles: [{ role: { isSystemAdmin: true, level: 1, permissions: [] } }],
          memberships: [{ id: 'm1', organizationId: 'default-academic', active: true }],
        }),
      },
      role: { findMany: async () => [] },
      course: {
        findFirst: async () => sourceCourse,
        findMany: async () => [],
        findUnique: async ({ where }) =>
          where && where.id
            ? {
                ...sourceCourse,
                id: where.id,
                author: { id: IDS.actor, username: 'a', email: 'a@b.c', firstName: 'A', lastName: 'B' },
                _count: {
                  lessons: 1,
                  offlineSessions: 0,
                  enrollments: 0,
                  assignments: 0,
                  assignmentRules: 0,
                  enrollmentRequests: 0,
                  videoProgress: 0,
                },
              }
            : null,
        findUniqueOrThrow: async ({ where }) => mockDb.course.findUnique({ where }),
        create: async ({ data }) => {
          createdCourseId = data.id;
          return { id: data.id };
        },
        update: async () => ({}),
      },
      mediaAsset: {
        findMany: async () => [coverAsset, lessonImgAsset, sharedAsset],
        create: async ({ data }) => {
          const rec = { id: randomUUID(), ...data };
          createdAssets.push(rec);
          return rec;
        },
      },
      lesson: {
        create: async ({ data }) => {
          createdLessons.push(data);
          return data;
        },
      },
      homeworkAssignment: {
        create: async () => ({ id: randomUUID() }),
      },
      enrollment: {
        findUnique: async () => null,
        upsert: async () => ({}),
      },
    };
    const rbac = {
      user: async () => ({
        id: IDS.actor,
        active: true,
        userRoles: [{ role: { isSystemAdmin: true, level: 1, permissions: [] } }],
      }),
      mutate: async (fn) => fn(mockDb),
    };
    const adminService = new AdminService(
      mockDb,
      {},
      rbac,
      files,
      {},
    );

    const result = await adminService.duplicateCourse(IDS.actor, IDS.course);
    assert.equal(result.id, createdCourseId);
    assert.notEqual(createdCourseId, IDS.course);
    assert.equal(createdAssets.length, 2);
    for (const cloned of createdAssets) {
      assert.equal(cloned.ownerCourseId, createdCourseId);
      assert.ok(cloned.storageKey.startsWith(`lms/test/courses/${createdCourseId}/`));
    }
    assert.equal(createdLessons[0].primaryMediaId, sharedAsset.id);
  });

  await t.test('7. cleanup preserves referenced objects and ignores foreign namespaces', async () => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-cleanup-'));
    t.after(() => rm(sandboxDir, { recursive: true, force: true }));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
    });
    const factory = new StorageKeyFactory(config);
    const files = new MediaFilesService(config, new MediaStorageService(config, factory), factory);

    const tempReferenced = await files.upload(
      { originalname: 'ref.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'TEMPORARY' },
    );
    const tempExpiredUnreferenced = await files.upload(
      { originalname: 'expired.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'TEMPORARY' },
    );
    const tempUnexpired = await files.upload(
      { originalname: 'active.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'TEMPORARY' },
    );

    const assetRef = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: tempReferenced.storageKey,
      ownerCourseId: null,
      scheduledDeleteAt: new Date(Date.now() - 60_000),
    };
    const assetExpired = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: tempExpiredUnreferenced.storageKey,
      ownerCourseId: null,
      scheduledDeleteAt: new Date(Date.now() - 60_000),
    };
    const assetActive = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: tempUnexpired.storageKey,
      ownerCourseId: null,
      scheduledDeleteAt: new Date(Date.now() + 600_000),
    };
    const assetForeign = {
      id: randomUUID(),
      storageDriver: 'local',
      storageKey: '../outside.png',
      ownerCourseId: null,
      scheduledDeleteAt: new Date(Date.now() - 60_000),
    };

    const allAssets = new Map([
      [assetRef.id, assetRef],
      [assetExpired.id, assetExpired],
      [assetActive.id, assetActive],
      [assetForeign.id, assetForeign],
    ]);

    const mockDb = {
      $executeRaw: async () => 0,
      mediaAsset: {
        findUnique: async ({ where }) => allAssets.get(where.id) ?? null,
        findMany: async () => [assetRef, assetExpired, assetActive],
        delete: async ({ where }) => {
          allAssets.delete(where.id);
          return {};
        },
      },
      lesson: { count: async () => 0 },
      course: { count: async () => 0 },
      learningProgram: { count: async () => 0 },
      siteSettings: { count: async () => 0 },
      certificateTemplate: { count: async () => 0 },
      homeworkSubmissionAttempt: {
        findFirst: async ({ where }) =>
          where.storageKey === assetRef.storageKey ? { id: 'att-1' } : null,
      },
      homeworkAssignmentAttachment: { findFirst: async () => null },
      offlineSession: { findFirst: async () => null },
      offlineAttendance: { findFirst: async () => null },
      certificate: { findFirst: async () => null },
    };
    const rbac = { mutate: async (fn) => fn(mockDb) };
    const mediaService = new MediaService(mockDb, rbac, files, new MediaFoldersService(rbac), factory);
    const worker = new MediaCleanupWorker(mockDb, mediaService);

    const summary = await worker.cleanupExpired();
    assert.equal(summary.deleted, 1);
    assert.equal(summary.skipped, 2);
    assert.ok(allAssets.has(assetRef.id));
    assert.ok(!allAssets.has(assetExpired.id));
    assert.ok(allAssets.has(assetActive.id));

    await assert.rejects(mediaService.remove(assetForeign.id), /Unmanaged storage key/);

    const purgeJobs = [
      {
        id: 'job-1',
        ownerType: 'HomeworkSubmission',
        ownerId: IDS.submission,
        storageDriver: 'local',
        storageKey: tempReferenced.storageKey,
        status: 'PENDING',
        attempts: 0,
      },
    ];
    const purgeDb = {
      homeworkFileDeletion: {
        findMany: async () => purgeJobs,
        updateMany: async () => ({ count: 1 }),
      },
      homeworkSubmissionAttempt: { findFirst: async () => null },
      homeworkAssignmentAttachment: { findFirst: async () => null },
      mediaAsset: { findFirst: async () => null },
      offlineSession: { findFirst: async () => null },
      offlineAttendance: {
        findFirst: async () => ({ id: 'att-sig-1' }),
      },
    };
    const purgeWorker = new HomeworkFilePurgeWorker(purgeDb, files);
    const purgeRes = await purgeWorker.processPending();
    assert.equal(purgeRes.deleted, 0);
    assert.equal(purgeRes.failed, 1);
    assert.ok(await files.localFile(tempReferenced.storageKey));
  });

  await t.test('8. local and mocked B2 driver compatibility', async (t2) => {
    const sandboxDir = await mkdtemp(join(tmpdir(), 'med19-compat-'));
    t2.after(() => rm(sandboxDir, { recursive: true, force: true }));

    const localConfig = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'staging',
      STORAGE_APP_PREFIX: 'lms',
    });
    const b2Config = new ConfigService({
      ...B2_SETTINGS,
      MEDIA_STORAGE_DRIVER: 'auto',
      MEDIA_LOCAL_DIR: sandboxDir,
    });
    const localFactory = new StorageKeyFactory(localConfig);
    const b2Factory = new StorageKeyFactory(b2Config);
    const b2Storage = new MediaStorageService(b2Config, b2Factory);
    t2.after(() => b2Storage.onModuleDestroy());

    const commands = [];
    t2.mock.method(S3Client.prototype, 'send', async (cmd) => {
      commands.push(cmd);
      if (cmd instanceof ListObjectsV2Command) {
        return { Contents: [], IsTruncated: false };
      }
      return {};
    });

    const localFiles = new MediaFilesService(localConfig, b2Storage, localFactory);
    const b2Files = new MediaFilesService(b2Config, b2Storage, b2Factory);

    const ctx = { purpose: 'SITE_LOGO', workspaceId: 'default-academic' };
    const localRes = await localFiles.upload(
      { originalname: 'brand-logo.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      ctx,
    );
    const b2Res = await b2Files.upload(
      { originalname: 'brand-logo.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      ctx,
    );

    assert.equal(localRes.storageDriver, 'local');
    assert.equal(b2Res.storageDriver, 'b2');
    assert.match(localRes.storageKey, /^lms\/staging\/site\/logos\/[0-9a-f-]{36}\.png$/);
    assert.match(b2Res.storageKey, /^lms\/staging\/site\/logos\/[0-9a-f-]{36}\.png$/);
    assert.ok(commands[0] instanceof PutObjectCommand);
    assert.equal(commands[0].input.Metadata['original-name'], 'brand-logo.png');

    await assert.rejects(b2Storage.listObjects('other-app/'), /Invalid LMS media prefix/);
    await b2Files.remove(b2Res);
    assert.ok(commands[1] instanceof DeleteObjectCommand);
    assert.equal(commands[1].input.Key, b2Res.storageKey);
  });
});
