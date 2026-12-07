require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const { writeFile } = require('node:fs/promises');
const { createLocalMediaSandbox } = require('../test/local-media-sandbox.cjs');
require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });

async function main() {
  const schema = 'e2e_phase5_' + randomBytes(6).toString('hex');
  const databaseUrl = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  databaseUrl.searchParams.set('schema', schema);
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl.toString(),
    OPENROUTER_API_KEY: '',
    OPENROUTER_MODEL: 'phase4-model',
    MEDIA_STORAGE_DRIVER: 'local',
    MEDIA_CLEANUP_WORKER_ENABLED: 'false',
    TRAINING_WORKER_ENABLED: 'false',
    ENTERPRISE_USER_WORKER_ENABLED: 'false',
    EMAIL_ENABLED: 'false',
  });
  const sandbox = await createLocalMediaSandbox();
  process.env.MEDIA_LOCAL_DIR = sandbox.directory;
  const { PrismaClient } = require('@prisma/client');
  const db = new PrismaClient();
  let app;
  try {
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: resolve(__dirname, '..'), stdio: 'pipe' },
    );
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { AppModule } = require('../dist/app.module');
    const {
      registerAdminJsonParsers,
    } = require('../dist/admin/admin-json-parsers');
    app = await NestFactory.create(AppModule, {
      logger: ['error'],
      abortOnError: false,
    });
    registerAdminJsonParsers(app);
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    await require('../test/admin-phase5.scenarios.cjs')(app, db);
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        await db.$executeRawUnsafe(
          'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
        );
        console.log('Dropped isolated schema ' + schema);
      } finally {
        await Promise.all([db.$disconnect(), sandbox.cleanup()]);
      }
    }
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
