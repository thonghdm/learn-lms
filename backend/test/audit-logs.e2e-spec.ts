import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { signSessionToken } from './test-auth-token';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} from '../src/auth/internal-api-key.guard';
import { createIsolatedPostgresTestDb, IsolatedPostgresTestDb } from './postgres-test-db';

describe('admin audit logs (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let adminToken: string;
  let studentToken: string;
  let adminId: string;
  let prevInternalApiKey: string | undefined;

  const api = () => {
    const server = request(app.getHttpServer());
    const key = resolveInternalApiKey();
    const withKey = (req: request.Test) =>
      key ? req.set(INTERNAL_API_KEY_HEADER, key) : req;
    return {
      get: (path: string) => withKey(server.get(path)),
      post: (path: string) => withKey(server.post(path)),
    };
  };

  beforeAll(async () => {
    prevInternalApiKey = process.env.INTERNAL_API_KEY;
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-audit-logs';
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    testDb = createIsolatedPostgresTestDb('audit_logs');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const password = await bcrypt.hash('password123', 4);
    const jwt = new JwtService({ secret: jwtConstants.secret });

    const admin = await db.user.create({
      data: {
        username: 'audit-admin',
        email: 'audit-admin@example.test',
        password,
        role: 'admin',
        canAccessConsole: true,
        userRoles: { create: { role: { connect: { code: 'system_admin' } } } },
        memberships: { create: { organizationId: 'default-academic', role: 'admin' } },
      },
    });
    const student = await db.user.create({
      data: {
        username: 'audit-student',
        email: 'audit-student@example.test',
        password,
        role: 'student',
        memberships: { create: { organizationId: 'default-academic', role: 'learner' } },
      },
    });

    adminId = admin.id;
    adminToken = await signSessionToken(db, jwt, { sub: admin.id });
    studentToken = await signSessionToken(db, jwt, { sub: student.id });
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
    if (prevInternalApiKey === undefined) delete process.env.INTERNAL_API_KEY;
    else process.env.INTERNAL_API_KEY = prevInternalApiKey;
  });

  it('rejects non-admin access and records admin mutations + failed logins', async () => {
    await api()
      .get('/admin/audit-logs')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(403);

    await api()
      .post('/auth/login')
      .send({ username: 'audit-admin', password: 'wrong-password' })
      .expect(401);

    await api()
      .post('/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'AUD-101',
        title: 'Audit Trail Course',
        description: 'Testing automatic audit logging for admin writes.',
        price: 0,
        instructorId: adminId,
      })
      .expect(201);

    await new Promise(resolve => setTimeout(resolve, 200));

    const logs = await api()
      .get('/admin/audit-logs?page=1&pageSize=20')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(logs.body.items.some((r: { action: string; source: string; status: string }) =>
      r.action === 'AUTH.LOGIN_FAILED' && r.source === 'ANONYMOUS' && r.status === 'FAILED',
    )).toBe(true);
    expect(logs.body.items.some((r: { action: string; resourceType: string; status: string }) =>
      r.action === 'COURSE.CREATE' && r.resourceType === 'Course' && r.status === 'SUCCESS',
    )).toBe(true);

    const csv = await api()
      .get('/admin/audit-logs/export.csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csv.text).toContain('COURSE.CREATE');
  });
});
