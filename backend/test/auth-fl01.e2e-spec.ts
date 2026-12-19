import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuthRateLimitGuard } from '../src/auth/auth-rate-limit.guard';
import { AuthSessionCleanupService } from '../src/auth/auth-session-cleanup.service';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-01 Authentication Lifecycle (PostgreSQL)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let isolated: IsolatedPostgresTestDb;
  let rateLimitGuard: AuthRateLimitGuard;
  let sessionCleanup: AuthSessionCleanupService;
  let prevPublicRegistration: string | undefined;

  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    prevPublicRegistration = process.env.PUBLIC_REGISTRATION_ENABLED;
    process.env.PUBLIC_REGISTRATION_ENABLED = 'true';
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.AUTH_RATE_LIMIT_ENABLED = 'true';
    process.env.AUTH_LOGIN_RATE_LIMIT_MAX = '6';
    process.env.AUTH_REGISTER_RATE_LIMIT_MAX = '6';
    process.env.AUTH_RATE_LIMIT_WINDOW_MS = '60000';
    delete process.env.TRUST_PROXY;

    isolated = createIsolatedPostgresTestDb('auth_fl01');
    delete process.env.INTERNAL_API_KEY;
    db = isolated.db;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();
    rateLimitGuard = moduleRef.get(AuthRateLimitGuard);
    sessionCleanup = moduleRef.get(AuthSessionCleanupService);
  }, 60_000);

  beforeEach(() => {
    rateLimitGuard.reset();
  });

  afterAll(async () => {
    await app?.close();
    await isolated?.cleanup();
    if (prevPublicRegistration === undefined) {
      delete process.env.PUBLIC_REGISTRATION_ENABLED;
    } else {
      process.env.PUBLIC_REGISTRATION_ENABLED = prevPublicRegistration;
    }
  });

  it('registers, logs in, reads profile, changes password, and logs audit events without secrets', async () => {
    await http()
      .post('/auth/register')
      .send({
        username: '  fl01_user  ',
        email: '  FL01_USER@Example.Test  ',
        password: 'password123',
        firstName: '  Alice ',
        lastName: ' Nguyen ',
      })
      .expect(201)
      .expect(({ body }) => {
        expect(body.username).toBe('fl01_user');
        expect(body.email).toBe('fl01_user@example.test');
        expect(body.password).toBeUndefined();
      });

    const loginRes = await http()
      .post('/auth/login')
      .send({ username: 'fl01_user', password: 'password123' })
      .expect(201);
    const token = loginRes.body.access_token as string;
    expect(token).toBeTruthy();

    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.username).toBe('fl01_user');
        expect(body.role).toBe('student');
      });

    await http()
      .put('/users/profile/password')
      .set('Authorization', `Bearer ${token}`)
      .send({
        currentPassword: 'password123',
        newPassword: 'new-password-456',
      })
      .expect(200);

    await http()
      .post('/auth/login')
      .send({ username: 'fl01_user', password: 'password123' })
      .expect(401);

    await http()
      .post('/auth/login')
      .send({ username: 'fl01_user', password: 'new-password-456' })
      .expect(201);

    const logs = await db.auditLog.findMany({
      where: {
        action: { in: ['AUTH.REGISTER', 'AUTH.LOGIN', 'AUTH.PASSWORD_CHANGE'] },
      },
      orderBy: { createdAt: 'asc' },
    });
    expect(logs.length).toBeGreaterThanOrEqual(4);
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain('password123');
    expect(serialized).not.toContain('new-password-456');
    expect(serialized).not.toContain(token);
  });

  it('handles duplicate and concurrent registration (B-010) with 409', async () => {
    const input = {
      username: 'concurrent_fl01',
      email: 'concurrent_fl01@example.test',
      password: 'password123',
    };
    const [r1, r2] = await Promise.all([
      http().post('/auth/register').send(input),
      http().post('/auth/register').send(input),
    ]);
    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    await http()
      .post('/auth/register')
      .send({
        username: 'other_name',
        email: 'CONCURRENT_FL01@example.test',
        password: 'password123',
      })
      .expect(409);
  });

  it('enforces bcrypt 72-byte UTF-8 password limit across register and change-password', async () => {
    const valid72 = 'é'.repeat(36);
    const invalid74 = 'é'.repeat(37);

    await http()
      .post('/auth/register')
      .send({
        username: 'utf8_fail',
        email: 'utf8_fail@example.test',
        password: invalid74,
      })
      .expect(400);

    await http()
      .post('/auth/register')
      .send({
        username: 'utf8_ok',
        email: 'utf8_ok@example.test',
        password: valid72,
      })
      .expect(201);

    const loginRes = await http()
      .post('/auth/login')
      .send({ username: 'utf8_ok', password: valid72 })
      .expect(201);

    await http()
      .put('/users/profile/password')
      .set('Authorization', `Bearer ${loginRes.body.access_token}`)
      .send({
        currentPassword: valid72,
        newPassword: invalid74,
      })
      .expect(400);
  });

  it('rejects inactive accounts and reflects role changes immediately on existing JWT', async () => {
    await http()
      .post('/auth/register')
      .send({
        username: 'state_user',
        email: 'state_user@example.test',
        password: 'password123',
      })
      .expect(201);

    const loginRes = await http()
      .post('/auth/login')
      .send({ username: 'state_user', password: 'password123' })
      .expect(201);
    const token = loginRes.body.access_token as string;

    await db.user.update({
      where: { username: 'state_user' },
      data: { role: 'instructor' },
    });
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => expect(body.role).toBe('instructor'));

    await db.user.update({
      where: { username: 'state_user' },
      data: { active: false },
    });
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(401);
    await http()
      .post('/auth/login')
      .send({ username: 'state_user', password: 'password123' })
      .expect(401);
  });

  it('enforces rate limiting on /auth/login and ignores spoofed X-Forwarded-For', async () => {
    await http().post('/auth/login').set('X-Forwarded-For', '1.1.1.1').send({ username: 'nobody', password: 'bad' }).expect(401);
    await http().post('/auth/login').set('X-Forwarded-For', '2.2.2.2').send({ username: 'nobody', password: 'bad' }).expect(401);
    await http().post('/auth/login').set('X-Forwarded-For', '3.3.3.3').send({ username: 'nobody', password: 'bad' }).expect(401);
    const limited = await http()
      .post('/auth/login')
      .set('X-Forwarded-For', '4.4.4.4')
      .send({ username: 'nobody', password: 'bad' })
      .expect(429);
    expect(limited.headers['retry-after']).toBeTruthy();
  });

  it('does not record FL-29 invitedAt until /personality/invitation/shown is called', async () => {
    const seed = require('../scripts/seed-personality.cjs') as {
      seedPersonality: (client: PrismaService) => Promise<void>;
    };
    await seed.seedPersonality(db);
    const version = await db.personalityVersion.findFirstOrThrow();
    await db.personalityVersion.update({
      where: { id: version.id },
      data: { status: 'PUBLISHED', publishedAt: new Date() },
    });
    await db.personalitySettings.update({
      where: { id: 'default-academic' },
      data: {
        enabled: true,
        inviteOnLogin: true,
        defaultVersionId: version.id,
        targetOrgUnitIds: [],
      },
    });

    await http()
      .post('/auth/register')
      .send({
        username: 'fl29_user',
        email: 'fl29_user@example.test',
        password: 'password123',
      })
      .expect(201);

    const loginRes = await http()
      .post('/auth/login')
      .send({ username: 'fl29_user', password: 'password123' })
      .expect(201);
    const token = loginRes.body.access_token as string;
    const user = await db.user.findUniqueOrThrow({ where: { username: 'fl29_user' } });

    await http()
      .post('/personality/invitation/check')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => expect(body.invite).toBe(true));

    const prefBefore = await db.personalityPreference.findUnique({
      where: { userId: user.id },
    });
    expect(prefBefore?.invitedAt ?? null).toBeNull();

    await http()
      .post('/personality/invitation/shown')
      .set('Authorization', `Bearer ${token}`)
      .expect(204);

    const prefAfter = await db.personalityPreference.findUnique({
      where: { userId: user.id },
    });
    expect(prefAfter?.invitedAt).toBeTruthy();

    await http()
      .post('/personality/invitation/check')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect(({ body }) => expect(body.invite).toBe(false));
  });

  it('rejects direct requests missing or having invalid X-Internal-API-Key when configured', async () => {
    const prevKey = process.env.INTERNAL_API_KEY;
    process.env.INTERNAL_API_KEY = '0123456789abcdef'.repeat(4);
    try {
      await http().get('/health').expect(200);
      await http().get('/courses').expect(403);
      await http()
        .get('/courses')
        .set('X-Internal-API-Key', 'wrong-key')
        .expect(403);
      await http()
        .get('/courses')
        .set('X-Internal-API-Key', process.env.INTERNAL_API_KEY)
        .expect(200);
    } finally {
      if (prevKey === undefined) {
        delete process.env.INTERNAL_API_KEY;
      } else {
        process.env.INTERNAL_API_KEY = prevKey;
      }
    }
  });

  it('supports per-session logout across multiple devices and revokes all sessions on password change, admin reset, and deactivation', async () => {
    const sysAdminRole =
      (await db.role.findFirst({ where: { isSystemAdmin: true } })) ??
      (await db.role.create({
        data: {
          code: 'FL01_SYS_ADMIN',
          nameI18n: { en: 'FL01 System Admin', vi: 'FL01 System Admin', 'zh-TW': 'FL01 System Admin' },
          level: 100,
          permissions: {},
          isSystemAdmin: true,
        },
      }));
    const adminUser = await db.user.create({
      data: {
        username: 'fl01_session_admin',
        email: 'fl01_session_admin@example.test',
        password: await bcrypt.hash('adminpass123', 4),
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', role: 'admin' },
        },
        userRoles: {
          create: { roleId: sysAdminRole.id },
        },
      },
    });
    const adminToken = await signSessionToken(
      db,
      new JwtService({ secret: jwtConstants.secret }),
      { sub: adminUser.id },
    );

    await http()
      .post('/auth/register')
      .send({
        username: 'fl01_multi_device',
        email: 'fl01_multi_device@example.test',
        password: 'password123',
      })
      .expect(201);

    const targetUser = await db.user.findUniqueOrThrow({
      where: { username: 'fl01_multi_device' },
    });

    const loginA = await http()
      .post('/auth/login')
      .send({ username: 'fl01_multi_device', password: 'password123' })
      .expect(201);
    const loginB = await http()
      .post('/auth/login')
      .send({ username: 'fl01_multi_device', password: 'password123' })
      .expect(201);
    const tokenA = loginA.body.access_token as string;
    const tokenB = loginB.body.access_token as string;

    const legacyJwt = new JwtService({ secret: jwtConstants.secret }).sign({
      sub: targetUser.id,
      username: targetUser.username,
    });
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${legacyJwt}`)
      .expect(401);

    const logoutConcurrent = await Promise.all([
      http().post('/auth/logout').set('Authorization', `Bearer ${tokenA}`),
      http().post('/auth/logout').set('Authorization', `Bearer ${tokenA}`),
    ]);
    expect(
      logoutConcurrent.every((res) => res.status === 200 || res.status === 401),
    ).toBe(true);
    expect(logoutConcurrent.some((res) => res.status === 200)).toBe(true);

    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(401);
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);

    const loginC = await http()
      .post('/auth/login')
      .send({ username: 'fl01_multi_device', password: 'password123' })
      .expect(201);
    const tokenC = loginC.body.access_token as string;

    await http()
      .put('/users/profile/password')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        currentPassword: 'password123',
        newPassword: 'password456',
      })
      .expect(200);

    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(401);
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenC}`)
      .expect(401);

    rateLimitGuard.reset();

    const loginD = await http()
      .post('/auth/login')
      .send({ username: 'fl01_multi_device', password: 'password456' })
      .expect(201);
    const tokenD = loginD.body.access_token as string;

    await http()
      .patch(`/admin/users/${targetUser.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ password: 'adminreset789' })
      .expect(200);

    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenD}`)
      .expect(401);

    const loginE = await http()
      .post('/auth/login')
      .send({ username: 'fl01_multi_device', password: 'adminreset789' })
      .expect(201);
    const tokenE = loginE.body.access_token as string;

    await http()
      .patch(`/admin/users/${targetUser.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false })
      .expect(200);

    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${tokenE}`)
      .expect(401);

    const expiredSession = await db.authSession.create({
      data: {
        userId: adminUser.id,
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    const expiredJwt = new JwtService({ secret: jwtConstants.secret }).sign({
      sub: adminUser.id,
      jti: expiredSession.id,
    });
    await http()
      .get('/profile')
      .set('Authorization', `Bearer ${expiredJwt}`)
      .expect(401);

    const prunedCount = await sessionCleanup.cleanupExpiredSessions(new Date());
    expect(prunedCount).toBeGreaterThanOrEqual(1);
    expect(
      await db.authSession.findUnique({ where: { id: expiredSession.id } }),
    ).toBeNull();

    const logoutLogs = await db.auditLog.findMany({
      where: { actorId: targetUser.id, action: 'AUTH.LOGOUT' },
    });
    expect(logoutLogs.length).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(logoutLogs)).not.toContain(tokenA);
  });
});
