require('reflect-metadata');
const { resolve } = require('node:path');
require('ts-node').register({
  project: resolve(__dirname, '../tsconfig.json'),
  transpileOnly: true,
  compilerOptions: { rootDir: resolve(__dirname, '..') },
});
require('dotenv').config({ path: resolve(__dirname, '../.env'), quiet: true });

async function main() {
  Object.assign(process.env, {
    TRAINING_WORKER_ENABLED: 'false',
    ENTERPRISE_USER_WORKER_ENABLED: 'false',
    ORG_UNIT_TRANSFER_WORKER_ENABLED: 'false',
    MEDIA_CLEANUP_WORKER_ENABLED: 'false',
    EMAIL_ENABLED: 'false',
  });
  const { createIsolatedPostgresTestDb } = require('../test/postgres-test-db.ts');
  const testDb = createIsolatedPostgresTestDb('overview');
  process.env.DATABASE_URL = testDb.databaseUrl;
  let app;
  try {
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { AppModule } = require('../src/app.module');
    app = await NestFactory.create(AppModule, {
      logger: ['error'],
      abortOnError: false,
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    await require('../test/admin-phase6.scenarios.cjs')(app, testDb.db, {
      sourceApp: true,
    });
    console.log(
      JSON.stringify({ passed: true, schema: testDb.schemaName }),
    );
  } finally {
    try {
      await app?.close();
    } finally {
      await testDb.cleanup();
      console.log(`Dropped isolated schema ${testDb.schemaName}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
