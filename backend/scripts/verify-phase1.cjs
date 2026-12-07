require('reflect-metadata');
const { resolve } = require('node:path');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
require('dotenv').config({ path: resolve(__dirname, '../.env') });

async function main() {
  const schema = `verify_phase1_${randomBytes(6).toString('hex')}`;
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  url.searchParams.set('schema', schema);
  process.env.DATABASE_URL = url.toString();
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
      verifyAdminOrgRbac,
    } = require('../test/admin-org-rbac.scenarios.cjs');
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    const checks = await verifyAdminOrgRbac(
      app,
      app.get(PrismaService),
      jwtConstants.secret,
    );
    console.log(JSON.stringify({ passed: true, checks, schema }));
  } finally {
    try {
      await app?.close();
    } finally {
      try {
        // schema is generated above from a fixed safe prefix and random hex bytes.
        await cleanup.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
        );
        console.log(`Dropped isolated schema ${schema}`);
      } finally {
        await cleanup.$disconnect();
      }
    }
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
