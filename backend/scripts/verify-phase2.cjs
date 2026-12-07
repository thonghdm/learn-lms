require('reflect-metadata');
const { resolve } = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { createLocalMediaSandbox } = require('../test/local-media-sandbox.cjs');
require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });

async function main() {
  const schema = `verify_phase2_${randomBytes(6).toString('hex')}`;
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  url.searchParams.set('schema', schema);
  process.env.DATABASE_URL = url.toString();
  process.env.MEDIA_STORAGE_DRIVER = 'local';
  const sandbox = await createLocalMediaSandbox();
  process.env.MEDIA_LOCAL_DIR = sandbox.directory;
  process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
  process.env.TRAINING_WORKER_ENABLED = 'false';
  process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
  process.env.EMAIL_ENABLED = 'false';
  const { PrismaClient } = require('@prisma/client');
  const cleanup = new PrismaClient();
  let app;
  try {
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: resolve(__dirname, '..'), env: process.env, stdio: 'pipe' },
    );
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { AppModule } = require('../dist/app.module');
    const { PrismaService } = require('../dist/prisma/prisma.service');
    const { jwtConstants } = require('../dist/auth/constants');
    const {
      MediaCleanupWorker,
    } = require('../dist/admin/media/media-cleanup.worker');
    const {
      MediaFilesService,
    } = require('../dist/admin/media/media-files.service');
    const {
      MediaStorageService,
    } = require('../dist/media-storage/media-storage.service');
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    // Fail closed if any new code attempts a B2 call in this local verification.
    const b2 = app.get(MediaStorageService);
    for (const method of ['uploadFile', 'deleteFile', 'signGetObject'])
      b2[method] = async () => {
        throw new Error('B2 must never be called during verification');
      };
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    const {
      verifyTagsMedia,
    } = require('../test/admin-tags-media.scenarios.cjs');
    const checks = await verifyTagsMedia(
      app,
      app.get(PrismaService),
      jwtConstants.secret,
      app.get(MediaCleanupWorker),
      app.get(MediaFilesService),
    );
    console.log(
      JSON.stringify({ passed: true, checks, schema, storageDriver: 'local' }),
    );
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        await cleanup.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
        );
      } finally {
        try {
          await cleanup.$disconnect();
        } finally {
          await sandbox.cleanup();
        }
      }
      console.log(
        `Dropped isolated schema ${schema} and removed temporary media directory`,
      );
    }
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
