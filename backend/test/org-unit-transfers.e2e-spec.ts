import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrgUnitTransferService } from '../src/admin/org-units/org-unit-transfer.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
const {
  verifyOrgUnitTransfers,
} = require('./org-unit-transfers.scenarios.cjs');

describe('Organization unit transfers (isolated PostgreSQL)', () => {
  let app: INestApplication;
  let testDb: IsolatedPostgresTestDb;
  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('org_unit_transfers');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(testDb.db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
  }, 60_000);
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await testDb?.cleanup();
    }
  });
  it('verifies members, MBTI, permissions, dates, overlaps, concurrency and chronological returns', async () => {
    expect(
      await verifyOrgUnitTransfers(
        app,
        testDb.db,
        jwtConstants.secret,
        app.get(OrgUnitTransferService),
      ),
    ).toBeGreaterThan(100);
  }, 60_000);
});
