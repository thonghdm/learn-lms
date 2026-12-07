import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { LeaveDateService } from '../src/admin/enterprise-users/leave-date.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
const { verifyAdminOrgRbac } = require('./admin-org-rbac.scenarios.cjs');

describe('Phase 1 enterprise org units, users and RBAC (PostgreSQL)', () => {
  let app: INestApplication;
  let testDb: IsolatedPostgresTestDb;
  beforeAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('admin_org_rbac');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(testDb.db)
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
      await testDb?.cleanup();
    }
  });
  it('enforces hierarchy, quota, sole-admin protection, atomic transfers, org ancestry, defaults and legacy array compatibility', async () => {
    expect(
      await verifyAdminOrgRbac(app, testDb.db, jwtConstants.secret),
    ).toBeGreaterThan(50);
  }, 60000);
  it('suspends departed users while retaining the sole active System Admin', async () => {
    const db = testDb.db;
    const admin = await db.user.findFirstOrThrow({
      where: { active: true, role: 'admin' },
    });
    const leaveDate = new Date(Date.now() - 86400000);
    const departed = await db.user.create({
      data: {
        username: 'departed',
        email: 'departed@test.invalid',
        password: 'test-hash',
        leaveDate,
      },
    });
    await db.user.update({ where: { id: admin.id }, data: { leaveDate } });
    await app.get(LeaveDateService).suspendDeparted();
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: departed.id } })).active,
    ).toBe(false);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: admin.id } })).active,
    ).toBe(true);
  });
});
