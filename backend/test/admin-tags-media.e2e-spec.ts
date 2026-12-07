import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { MediaStorageService } from '../src/media-storage/media-storage.service';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { MediaCleanupWorker } from '../src/admin/media/media-cleanup.worker';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
const { verifyTagsMedia } = require('./admin-tags-media.scenarios.cjs');
const { createLocalMediaSandbox } = require('./local-media-sandbox.cjs');

describe('Phase 2 tags and media (isolated PostgreSQL, local storage only)', () => {
  let app: INestApplication;
  let testDb: IsolatedPostgresTestDb;
  let sandbox: { directory: string; cleanup: () => Promise<void> };
  beforeAll(async () => {
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    sandbox = await createLocalMediaSandbox();
    process.env.MEDIA_LOCAL_DIR = sandbox.directory;
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('admin_tags_media');
    const forbidden = async () => {
      throw new Error('B2 must never be called during tests');
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(testDb.db)
      .overrideProvider(MediaStorageService)
      .useValue({
        uploadFile: forbidden,
        deleteFile: forbidden,
        signGetObject: forbidden,
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
  }, 60000);
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      try {
        await testDb?.cleanup();
      } finally {
        await sandbox?.cleanup();
      }
    }
  });
  it('verifies tag CRUD, folder safety, upload/serving, copy/move, usage protection and cleanup', async () => {
    expect(
      await verifyTagsMedia(
        app,
        testDb.db,
        jwtConstants.secret,
        app.get(MediaCleanupWorker),
        app.get(MediaFilesService),
      ),
    ).toBeGreaterThan(50);
  }, 60000);
});
