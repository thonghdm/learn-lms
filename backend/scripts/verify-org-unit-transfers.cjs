require('reflect-metadata');
const { resolve } = require('node:path');
require('ts-node').register({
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
  const {
    createIsolatedPostgresTestDb,
  } = require('../test/postgres-test-db.ts');
  const testDb = createIsolatedPostgresTestDb('org_unit_transfers');
  process.env.DATABASE_URL = testDb.databaseUrl;
  let app;
  try {
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { AppModule } = require('../dist/app.module');
    const {
      OrgUnitTransferService,
    } = require('../dist/admin/org-units/org-unit-transfer.service');
    const { jwtConstants } = require('../dist/auth/constants');
    const {
      verifyOrgUnitTransfers,
    } = require('../test/org-unit-transfers.scenarios.cjs');
    app = await NestFactory.create(AppModule, {
      logger: ['error'],
      abortOnError: false,
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    const checks = await verifyOrgUnitTransfers(
      app,
      testDb.db,
      jwtConstants.secret,
      app.get(OrgUnitTransferService),
    );
    console.log(
      JSON.stringify({ passed: true, checks, schema: testDb.schemaName }),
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
