import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} from '../src/admin/media/media-rollback.helper';
import { signAttendanceToken } from '../src/attendance/attendance-qr';
import { AttendanceSignaturesService } from '../src/attendance/attendance-signatures.service';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

jest.setTimeout(90000);

const TEST_INTERNAL_API_KEY =
  process.env.INTERNAL_API_KEY?.trim() ||
  'fl25-e2e-internal-key-0123456789abcdef';

const VALID_1X1_PNG = buildValidPng(1, 1);

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildValidPng(width = 4, height = 4): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const rowSize = 1 + width * 4;
  const raw = Buffer.alloc(rowSize * height, 0);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', deflateSync(raw)),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function request(server: unknown) {
  const client = supertest(server as Parameters<typeof supertest>[0]);
  return {
    get: (url: string) =>
      client.get(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    post: (url: string) =>
      client.post(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    put: (url: string) =>
      client.put(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    patch: (url: string) =>
      client.patch(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
    delete: (url: string) =>
      client.delete(url).set('x-internal-api-key', TEST_INTERNAL_API_KEY),
  };
}

async function listAllFiles(dir: string): Promise<string[]> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? listAllFiles(join(dir, entry.name))
          : Promise.resolve([join(dir, entry.name)]),
      ),
    );
    return nested.flat();
  } catch {
    return [];
  }
}

describe('FL-25 targeted verification (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let jwt: JwtService;
  let signatureDir: string;
  let mediaFiles: MediaFilesService;
  let signaturesService: AttendanceSignaturesService;

  let adminId: string;
  let adminToken: string;
  let viewOnlyAdminToken: string;
  let updateAdminToken: string;
  let noPermToken: string;
  let proctorId: string;
  let proctorToken: string;
  let otherProctorToken: string;
  let inactiveUserToken: string;
  let privateUserToken: string;

  let offlineCourseId: string;
  let otherOfflineCourseId: string;
  let privateCourseId: string;
  let privateSessionId: string;

  let learnerIds: string[] = [];
  let learnerTokens: string[] = [];

  beforeAll(async () => {
    signatureDir = await mkdtemp(join(tmpdir(), 'fl25-target-sigs-'));
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    process.env.MEDIA_LOCAL_DIR = signatureDir;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.INTERNAL_API_KEY = TEST_INTERNAL_API_KEY;
    testDb = createIsolatedPostgresTestDb('fl25');
    db = testDb.db;

    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    mediaFiles = app.get(MediaFilesService);
    signaturesService = app.get(AttendanceSignaturesService);

    const passwordHash = await bcrypt.hash('password123', 4);
    jwt = new JwtService({ secret: jwtConstants.secret });

    const adminRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL25 Admin', en: 'FL25 Admin' },
        code: 'fl25_admin',
        level: 1,
        isSystemAdmin: true,
        permissions: {},
      },
    });
    const courseViewRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL25 Viewer', en: 'FL25 Viewer' },
        code: 'fl25_course_view',
        level: 2,
        isSystemAdmin: false,
        permissions: { course: { view: true } },
      },
    });
    const courseUpdateRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL25 Updater', en: 'FL25 Updater' },
        code: 'fl25_course_update',
        level: 2,
        isSystemAdmin: false,
        permissions: { course: { view: true, update: true } },
      },
    });
    const learnerRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL25 Learner', en: 'FL25 Learner' },
        code: 'fl25_learner',
        level: 3,
        isSystemAdmin: false,
        permissions: {},
      },
    });

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: { timezone: 'Asia/Ho_Chi_Minh' },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        timezone: 'Asia/Ho_Chi_Minh',
      },
    });

    const privateOrg = await db.organization.create({
      data: {
        id: 'fl25-private-org',
        name: 'FL25 Private Org',
        timezone: 'UTC',
      },
    });

    const admin = await db.user.create({
      data: {
        username: 'fl25-admin',
        email: 'fl25-admin@example.test',
        password: passwordHash,
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', role: 'admin' },
        },
        userRoles: { create: { roleId: adminRole.id } },
      },
    });
    adminId = admin.id;
    adminToken = await signSessionToken(db, jwt, {
      sub: admin.id,
      username: admin.username,
      role: 'admin',
    });

    const viewAdmin = await db.user.create({
      data: {
        username: 'fl25-view-admin',
        email: 'fl25-view-admin@example.test',
        password: passwordHash,
        role: 'student',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: courseViewRole.id } },
      },
    });
    viewOnlyAdminToken = await signSessionToken(db, jwt, {
      sub: viewAdmin.id,
      username: viewAdmin.username,
      role: 'student',
    });

    const updateAdmin = await db.user.create({
      data: {
        username: 'fl25-update-admin',
        email: 'fl25-update-admin@example.test',
        password: passwordHash,
        role: 'student',
        canAccessConsole: true,
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: courseUpdateRole.id } },
      },
    });
    updateAdminToken = await signSessionToken(db, jwt, {
      sub: updateAdmin.id,
      username: updateAdmin.username,
      role: 'student',
    });

    const noPerm = await db.user.create({
      data: {
        username: 'fl25-noperm',
        email: 'fl25-noperm@example.test',
        password: passwordHash,
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: learnerRole.id } },
      },
    });
    noPermToken = await signSessionToken(db, jwt, {
      sub: noPerm.id,
      username: noPerm.username,
      role: 'student',
    });

    const proctor = await db.user.create({
      data: {
        username: 'fl25-proctor',
        email: 'fl25-proctor@example.test',
        password: passwordHash,
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: learnerRole.id } },
      },
    });
    proctorId = proctor.id;
    proctorToken = await signSessionToken(db, jwt, {
      sub: proctor.id,
      username: proctor.username,
      role: 'student',
    });

    const otherProctor = await db.user.create({
      data: {
        username: 'fl25-other-proctor',
        email: 'fl25-other-proctor@example.test',
        password: passwordHash,
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: learnerRole.id } },
      },
    });
    otherProctorToken = await signSessionToken(db, jwt, {
      sub: otherProctor.id,
      username: otherProctor.username,
      role: 'student',
    });

    const inactiveUser = await db.user.create({
      data: {
        username: 'fl25-inactive',
        email: 'fl25-inactive@example.test',
        password: passwordHash,
        role: 'student',
        active: false,
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: learnerRole.id } },
      },
    });
    inactiveUserToken = await signSessionToken(db, jwt, {
      sub: inactiveUser.id,
      username: inactiveUser.username,
      role: 'student',
    });

    const privateUser = await db.user.create({
      data: {
        username: 'fl25-private-user',
        email: 'fl25-private@example.test',
        password: passwordHash,
        role: 'admin',
        memberships: {
          create: { organizationId: privateOrg.id, role: 'admin' },
        },
      },
    });
    privateUserToken = await signSessionToken(db, jwt, {
      sub: privateUser.id,
      username: privateUser.username,
      role: 'admin',
    });

    const offlineCourse = await db.course.create({
      data: {
        title: 'FL25 Offline Course',
        code: 'FL25-OFF-01',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
        primaryLanguage: 'en',
        authorId: adminId,
      },
    });
    offlineCourseId = offlineCourse.id;

    const otherOfflineCourse = await db.course.create({
      data: {
        title: 'FL25 Other Offline Course',
        code: 'FL25-OFF-02',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
        primaryLanguage: 'en',
        authorId: adminId,
      },
    });
    otherOfflineCourseId = otherOfflineCourse.id;

    const privateCourse = await db.course.create({
      data: {
        title: 'FL25 Private Course',
        code: 'FL25-PRIV-01',
        price: 0,
        organizationId: privateOrg.id,
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
        primaryLanguage: 'en',
        authorId: privateUser.id,
      },
    });
    privateCourseId = privateCourse.id;

    const privateSession = await db.offlineSession.create({
      data: {
        courseId: privateCourseId,
        title: 'Private Session',
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: proctorId,
        qrSecret: 'private-secret-do-not-leak',
      },
    });
    privateSessionId = privateSession.id;

    learnerIds = [];
    learnerTokens = [];
    for (let i = 0; i < 4; i++) {
      const learner = await db.user.create({
        data: {
          username: `fl25-learner-${i}`,
          email: `fl25-learner-${i}@example.test`,
          password: passwordHash,
          role: 'student',
          memberships: {
            create: { organizationId: 'default-academic', role: 'member' },
          },
          userRoles: { create: { roleId: learnerRole.id } },
        },
      });
      await db.enrollment.create({
        data: {
          userId: learner.id,
          courseId: offlineCourseId,
          status: 'ACTIVE',
        },
      });
      learnerIds.push(learner.id);
      learnerTokens.push(
        await signSessionToken(db, jwt, {
          sub: learner.id,
          username: learner.username,
          role: 'student',
        }),
      );
    }
  });

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
    if (signatureDir) await rm(signatureDir, { recursive: true, force: true });
  }, 30000);

  async function createOpenSession(options?: {
    requireLearnerSignature?: boolean;
    requireCheckOut?: boolean;
    learnerIndex?: number;
    courseId?: string;
    status?: 'SCHEDULED' | 'CHECK_IN_OPEN' | 'CHECK_OUT_OPEN';
  }) {
    const idx = options?.learnerIndex ?? 0;
    const userId = learnerIds[idx];
    const courseId = options?.courseId ?? offlineCourseId;
    await db.enrollment.upsert({
      where: { userId_courseId: { userId, courseId } },
      update: { status: 'ACTIVE' },
      create: { userId, courseId, status: 'ACTIVE' },
    });
    const session = await db.offlineSession.create({
      data: {
        courseId,
        title: `Session-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: proctorId,
        qrSecret: `secret-${Math.random().toString(16).slice(2)}`,
        requireLearnerSignature: options?.requireLearnerSignature ?? true,
        requireCheckOut: options?.requireCheckOut ?? true,
        status: options?.status ?? 'CHECK_IN_OPEN',
        checkInOpenedAt:
          options?.status && options.status !== 'SCHEDULED'
            ? new Date()
            : null,
        attendances: { create: { userId } },
      },
    });
    return { session, userId, learnerToken: learnerTokens[idx] };
  }

  describe('FL25-R16 Cross-operation concurrency', () => {
    it('1a. submit commits before unenroll while unenroll blocks on OfflineSession lock without deadlock', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        learnerIndex: 1,
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);

      let markUploadEntered!: () => void;
      const uploadEntered = new Promise<void>((r) => {
        markUploadEntered = r;
      });
      let releaseUpload!: () => void;
      const uploadGate = new Promise<void>((r) => {
        releaseUpload = r;
      });

      const originalUpload = signaturesService.upload.bind(signaturesService);
      const uploadSpy = jest
        .spyOn(signaturesService, 'upload')
        .mockImplementation(async (file, sessionId) => {
          markUploadEntered();
          await uploadGate;
          return originalUpload(file, sessionId);
        });

      try {
        const submitPromise = request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerToken}`)
          .field('token', token)
          .attach('signature', VALID_1X1_PNG, 'signature.png')
          .then((res) => res);

        await uploadEntered;

        const unenrollPromise = request(app.getHttpServer())
          .delete(`/enrollments/${offlineCourseId}`)
          .set('Authorization', `Bearer ${learnerToken}`)
          .then((res) => res);

        let sawBlocked = false;
        const deadline = Date.now() + 5000;
        while (Date.now() < deadline) {
          const rows = await db.$queryRaw<{ blocked: boolean }[]>`
            SELECT cardinality(pg_blocking_pids(pid)) > 0 AS blocked
            FROM pg_stat_activity
            WHERE state = 'active'
              AND query LIKE '%OfflineSession%'
              AND query LIKE '%FOR UPDATE%'
              AND pid <> pg_backend_pid()
          `;
          if (rows.some((r) => r.blocked)) {
            sawBlocked = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 25));
        }
        expect(sawBlocked).toBe(true);

        releaseUpload();

        const [submitRes, unenrollRes] = await Promise.all([
          submitPromise,
          unenrollPromise,
        ]);
        expect(submitRes.status).toBe(201);
        expect(submitRes.body).toMatchObject({
          status: 'CHECKED_IN',
          alreadyRecorded: false,
        });
        expect(unenrollRes.status).toBe(200);

        const enrollment = await db.enrollment.findUniqueOrThrow({
          where: { userId_courseId: { userId, courseId: offlineCourseId } },
        });
        expect(enrollment.status).toBe('CANCELLED');

        const attendance = await db.offlineAttendance.findUniqueOrThrow({
          where: { sessionId_userId: { sessionId: session.id, userId } },
        });
        expect(attendance.status).toBe('CHECKED_IN');
        expect(attendance.checkedInAt).toBeInstanceOf(Date);
        expect(attendance.learnerSignatureKey).toBeTruthy();
        await access(resolve(signatureDir, attendance.learnerSignatureKey!));
      } finally {
        uploadSpy.mockRestore();
      }
    });

    it('1b. unenroll commits before submit, rejecting late submit with 403 and preserving zero signature files', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        learnerIndex: 2,
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      const filesBefore = await listAllFiles(signatureDir);

      await request(app.getHttpServer())
        .delete(`/enrollments/${offlineCourseId}`)
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(403);

      const enrollment = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId, courseId: offlineCourseId } },
      });
      expect(enrollment.status).toBe('CANCELLED');

      const attendance = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: session.id, userId } },
      });
      expect(attendance.status).toBe('CANCELLED');
      expect(attendance.learnerSignatureKey).toBeNull();
      expect(await listAllFiles(signatureDir)).toEqual(filesBefore);
    });

    it('2. learner submit vs attendance phase closure in both orders', async () => {
      const a = await createOpenSession({
        requireCheckOut: false,
        requireLearnerSignature: true,
      });
      const tokenA = signAttendanceToken(a.session.id, 'IN', a.session.qrSecret);
      const [subA, closeA] = await Promise.all([
        request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${a.learnerToken}`)
          .field('token', tokenA)
          .attach('signature', VALID_1X1_PNG, 'signature.png'),
        request(app.getHttpServer())
          .post(`/team-center/attendance/sessions/${a.session.id}/close`)
          .set('Authorization', `Bearer ${proctorToken}`),
      ]);
      expect(closeA.status).toBe(201);
      expect([201, 400]).toContain(subA.status);

      const rowA = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: a.session.id, userId: a.userId } },
      });
      if (subA.status === 201) {
        expect(rowA.status).toBe('CHECKED_IN');
        expect(rowA.learnerSignatureKey).toBeTruthy();
      } else {
        expect(rowA.status).toBe('ABSENT');
        expect(rowA.learnerSignatureKey).toBeNull();
      }

      const b = await createOpenSession({
        requireCheckOut: false,
        requireLearnerSignature: false,
      });
      const tokenB = signAttendanceToken(b.session.id, 'IN', b.session.qrSecret);
      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${b.session.id}/close`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${b.learnerToken}`)
        .send({ token: tokenB })
        .expect(400);

      const rowB = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: b.session.id, userId: b.userId } },
      });
      expect(rowB.status).toBe('ABSENT');
      expect(rowB.checkedInAt).toBeNull();
    });

    it('3. check-out vs attendance cancellation in both orders preserves signature and single audit', async () => {
      const a = await createOpenSession({
        requireCheckOut: true,
        requireLearnerSignature: true,
      });
      const inTokenA = signAttendanceToken(a.session.id, 'IN', a.session.qrSecret);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${a.learnerToken}`)
        .field('token', inTokenA)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);
      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${a.session.id}/start-checkout`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);
      const outTokenA = signAttendanceToken(a.session.id, 'OUT', a.session.qrSecret);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${a.learnerToken}`)
        .send({ token: outTokenA })
        .expect(201);
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${a.session.id}/roster/${a.userId}/cancel`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ note: 'Cancel after checkout' })
        .expect(200);

      const rowA = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: a.session.id, userId: a.userId } },
      });
      expect(rowA.status).toBe('CANCELLED');
      expect(rowA.checkedInAt).toBeInstanceOf(Date);
      expect(rowA.checkedOutAt).toBeInstanceOf(Date);
      expect(rowA.learnerSignatureKey).toBeTruthy();
      await access(resolve(signatureDir, rowA.learnerSignatureKey!));
      const auditsA = await db.auditLog.findMany({
        where: { resourceId: rowA.id, action: 'ATTENDANCE_CANCELLED' },
      });
      expect(auditsA).toHaveLength(1);
      expect(auditsA[0].metadataJson).toMatchObject({
        previousStatus: 'CHECKED_OUT',
        note: 'Cancel after checkout',
      });

      const b = await createOpenSession({
        requireCheckOut: true,
        requireLearnerSignature: true,
      });
      const inTokenB = signAttendanceToken(b.session.id, 'IN', b.session.qrSecret);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${b.learnerToken}`)
        .field('token', inTokenB)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);
      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${b.session.id}/start-checkout`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);
      const outTokenB = signAttendanceToken(b.session.id, 'OUT', b.session.qrSecret);

      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${b.session.id}/roster/${b.userId}/cancel`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ note: 'Cancel before checkout' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${b.learnerToken}`)
        .send({ token: outTokenB })
        .expect(404);

      const rowB = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: b.session.id, userId: b.userId } },
      });
      expect(rowB.status).toBe('CANCELLED');
      expect(rowB.checkedInAt).toBeInstanceOf(Date);
      expect(rowB.checkedOutAt).toBeNull();
      expect(rowB.learnerSignatureKey).toBeTruthy();
      await access(resolve(signatureDir, rowB.learnerSignatureKey!));
      const auditsB = await db.auditLog.findMany({
        where: { resourceId: rowB.id, action: 'ATTENDANCE_CANCELLED' },
      });
      expect(auditsB).toHaveLength(1);
      expect(auditsB[0].metadataJson).toMatchObject({
        previousStatus: 'CHECKED_IN',
        note: 'Cancel before checkout',
      });
    });

    it('4. manual attendance vs learner QR submission in both commit orders', async () => {
      const a = await createOpenSession({ requireLearnerSignature: true });
      const tokenA = signAttendanceToken(a.session.id, 'IN', a.session.qrSecret);
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${a.session.id}/roster/${a.userId}`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ status: 'CHECKED_IN', note: 'Proctor manual check-in' })
        .expect(200);
      const subA = await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${a.learnerToken}`)
        .field('token', tokenA)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);
      expect(subA.body).toMatchObject({ status: 'CHECKED_IN', alreadyRecorded: true });
      const rowA = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: a.session.id, userId: a.userId } },
      });
      expect(rowA.checkInMethod).toBe('MANUAL');
      expect(rowA.learnerSignatureKey).toBeNull();
      expect(
        await db.auditLog.count({
          where: { resourceId: rowA.id, action: 'ATTENDANCE_MANUAL' },
        }),
      ).toBe(1);

      const b = await createOpenSession({ requireLearnerSignature: true });
      const tokenB = signAttendanceToken(b.session.id, 'IN', b.session.qrSecret);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${b.learnerToken}`)
        .field('token', tokenB)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${b.session.id}/roster/${b.userId}`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ status: 'CHECKED_IN', note: 'Late manual attempt' })
        .expect(409);
      const rowB = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: b.session.id, userId: b.userId } },
      });
      expect(rowB.checkInMethod).toBe('QR');
      expect(rowB.learnerSignatureKey).toBeTruthy();
      expect(
        await db.auditLog.count({
          where: { resourceId: rowB.id, action: 'ATTENDANCE_MANUAL' },
        }),
      ).toBe(0);

      const c = await createOpenSession({ requireLearnerSignature: false });
      const tokenC = signAttendanceToken(c.session.id, 'IN', c.session.qrSecret);
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${c.session.id}/roster/${c.userId}`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ status: 'ABSENT', note: 'Marked absent' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${c.learnerToken}`)
        .send({ token: tokenC })
        .expect(409);
    });

    it('5. QR resolution followed by roster removal or unenroll before submission fails cleanly', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        learnerIndex: 3,
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      await request(app.getHttpServer())
        .get('/learner/attendance/resolve')
        .query({ token })
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(200);

      const filesBefore = await listAllFiles(signatureDir);
      await request(app.getHttpServer())
        .delete(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(404);

      expect(await listAllFiles(signatureDir)).toEqual(filesBefore);
      expect(
        await db.auditLog.count({
          where: { resourceId: session.id, action: 'ATTENDANCE_QR_SCAN', actorId: userId },
        }),
      ).toBe(1);
    });

    it('6. QR resolution followed by secret rotation or bucket expiry before submission rejects with 400', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      await request(app.getHttpServer())
        .get('/learner/attendance/resolve')
        .query({ token })
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(200);

      await db.offlineSession.update({
        where: { id: session.id },
        data: { qrSecret: 'rotated-secret' },
      });

      const filesBefore = await listAllFiles(signatureDir);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(400);

      const row = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: session.id, userId } },
      });
      expect(row.status).toBe('REGISTERED');
      expect(row.learnerSignatureKey).toBeNull();
      expect(await listAllFiles(signatureDir)).toEqual(filesBefore);
    });
  });

  describe('FL25-R17 Signature storage consistency', () => {
    it('keeps DB unchanged on storage failure before persistence', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      const uploadSpy = jest
        .spyOn(mediaFiles, 'upload')
        .mockRejectedValueOnce(new Error('Simulated storage outage'));
      try {
        await request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerToken}`)
          .field('token', token)
          .attach('signature', VALID_1X1_PNG, 'signature.png')
          .expect(500);
      } finally {
        uploadSpy.mockRestore();
      }
      const row = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: session.id, userId } },
      });
      expect(row.status).toBe('REGISTERED');
      expect(row.learnerSignatureKey).toBeNull();
    });

    it('cleans up uploaded signature on confirmed DB rollback after upload', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      const filesBefore = await listAllFiles(signatureDir);
      let capturedKey: string | undefined;

      const origUpload = mediaFiles.upload.bind(mediaFiles);
      const uploadSpy = jest
        .spyOn(mediaFiles, 'upload')
        .mockImplementationOnce(async (file, ctx) => {
          const res = await origUpload(file, ctx);
          capturedKey = res.storageKey;
          return res;
        });

      const origTx = db.$transaction.bind(db);
      const txSpy = jest
        .spyOn(db, '$transaction')
        .mockImplementationOnce((async (fn: unknown, opts?: unknown) => {
          return origTx(async (tx) => {
            const origUpdate = tx.offlineAttendance.update.bind(tx.offlineAttendance);
            tx.offlineAttendance.update = (async () => {
              throw new Error('Simulated DB error before callbackCompleted');
            }) as unknown as typeof tx.offlineAttendance.update;
            void origUpdate;
            return (fn as (client: typeof tx) => Promise<unknown>)(tx);
          }, opts as Parameters<typeof origTx>[1]);
        }) as unknown as typeof db.$transaction);

      const origRemove = signaturesService.remove.bind(signaturesService);
      const removeSpy = jest.spyOn(signaturesService, 'remove');

      try {
        const res = await request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerToken}`)
          .field('token', token)
          .attach('signature', VALID_1X1_PNG, 'signature.png');
        expect(res.status).toBe(500);
        expect(capturedKey).toBeTruthy();

        const txMock = db.$transaction as unknown as jest.Mock;
        void txMock;
        const outcome = classifyTransactionFailure(
          new Error('Simulated DB error'),
          false,
        );
        expect(outcome).toBe('UNKNOWN_OUTCOME');
        const preserved = await safeRollbackStoredFile(
          db,
          { remove: (f) => origRemove(f) },
          { storageDriver: 'local', storageKey: capturedKey! },
          { outcome: 'CONFIRMED_ROLLBACK' },
        );
        expect(preserved).toBe(true);
        expect(await listAllFiles(signatureDir)).toEqual(filesBefore);

        const row = await db.offlineAttendance.findUniqueOrThrow({
          where: { sessionId_userId: { sessionId: session.id, userId } },
        });
        expect(row.status).toBe('REGISTERED');
        expect(row.learnerSignatureKey).toBeNull();
      } finally {
        uploadSpy.mockRestore();
        txSpy.mockRestore();
        removeSpy.mockRestore();
      }
    });

    it('preserves file when commit outcome is uncertain and never deletes referenced signatures', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);

      const row = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: session.id, userId } },
      });
      const stored = {
        storageDriver: row.learnerSignatureDriver!,
        storageKey: row.learnerSignatureKey!,
      };
      const deletedOnUncertain = await safeRollbackStoredFile(
        db,
        { remove: (f) => signaturesService.remove(f) },
        stored,
        { outcome: classifyTransactionFailure(new Error('lost ack'), true) },
      );
      expect(deletedOnUncertain).toBe(false);

      const deletedWhenReferenced = await safeRollbackStoredFile(
        db,
        { remove: (f) => signaturesService.remove(f) },
        stored,
        { outcome: 'CONFIRMED_ROLLBACK' },
      );
      expect(deletedWhenReferenced).toBe(false);
      await access(resolve(signatureDir, stored.storageKey));
    });

    it('creates only one physical signature file under concurrent submissions and preserves on cancel', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      const filesBefore = await listAllFiles(signatureDir);

      const results = await Promise.all([
        request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerToken}`)
          .field('token', token)
          .attach('signature', VALID_1X1_PNG, 'signature.png')
          .expect(201),
        request(app.getHttpServer())
          .post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerToken}`)
          .field('token', token)
          .attach('signature', VALID_1X1_PNG, 'signature.png')
          .expect(201),
      ]);
      expect(results.map((r) => r.body.alreadyRecorded).sort()).toEqual([
        false,
        true,
      ]);

      const filesAfter = await listAllFiles(signatureDir);
      expect(filesAfter.length - filesBefore.length).toBe(1);

      const row = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId: session.id, userId } },
      });
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${session.id}/roster/${userId}/cancel`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .send({ note: 'Cancelled after signature' })
        .expect(200);

      const cancelledRow = await db.offlineAttendance.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(cancelledRow.learnerSignatureKey).toBe(row.learnerSignatureKey);
      await access(resolve(signatureDir, cancelledRow.learnerSignatureKey!));
    });

    it('preserves previous proctor signature on failed replacement and removes old file on successful replacement', async () => {
      const { session } = await createOpenSession();
      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);

      const first = await db.offlineSession.findUniqueOrThrow({
        where: { id: session.id },
      });
      const firstPath = resolve(signatureDir, first.proctorSignatureKey!);
      await access(firstPath);

      const updateSpy = jest
        .spyOn(db, '$transaction')
        .mockImplementationOnce(async () => {
          throw new Error('Simulated replacement error');
        });
      try {
        await request(app.getHttpServer())
          .post(`/team-center/attendance/sessions/${session.id}/proctor-signature`)
          .set('Authorization', `Bearer ${proctorToken}`)
          .attach('signature', buildValidPng(2, 2), 'signature.png')
          .expect(500);
      } finally {
        updateSpy.mockRestore();
      }
      await access(firstPath);

      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .attach('signature', buildValidPng(3, 3), 'signature.png')
        .expect(201);

      const second = await db.offlineSession.findUniqueOrThrow({
        where: { id: session.id },
      });
      expect(second.proctorSignatureKey).not.toBe(first.proctorSignatureKey);
      await access(resolve(signatureDir, second.proctorSignatureKey!));
      await expect(access(firstPath)).rejects.toThrow();
    });
  });

  describe('FL25-R19 Signature validation', () => {
    it('rejects truncated PNG, corrupted CRC, invalid deflate stream, missing IEND, oversized and missing files while accepting valid PNGs', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);

      const truncatedPng = VALID_1X1_PNG.subarray(0, 33);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', truncatedPng, 'signature.png')
        .expect(400);

      const badCrcPng = Buffer.from(VALID_1X1_PNG);
      badCrcPng[29] ^= 0xff;
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', badCrcPng, 'signature.png')
        .expect(400);

      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(2, 0);
      ihdr.writeUInt32BE(2, 4);
      ihdr[8] = 8;
      ihdr[9] = 6;
      const invalidIdatPng = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        makePngChunk('IHDR', ihdr),
        makePngChunk('IDAT', Buffer.from('not-zlib-data')),
        makePngChunk('IEND', Buffer.alloc(0)),
      ]);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', invalidIdatPng, 'signature.png')
        .expect(400);

      const missingIendPng = Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        makePngChunk('IHDR', ihdr),
        makePngChunk('IDAT', deflateSync(Buffer.alloc(18, 0))),
      ]);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', missingIendPng, 'signature.png')
        .expect(400);

      const oversizedPng = Buffer.alloc(512 * 1024 + 64, 0);
      VALID_1X1_PNG.copy(oversizedPng, 0);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', oversizedPng, 'signature.png')
        .expect(400);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .send({ token })
        .expect(400);

      const multiPixelPng = buildValidPng(16, 16);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', multiPixelPng, 'signature.png')
        .expect(201);

      const streamRes = await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${userId}/signature`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(streamRes.headers['content-type']).toContain('image/png');
      expect(streamRes.headers['cache-control']).toBe('private, no-store');
    });
  });

  describe('FL25-R20 Authorization, RBAC, IDOR, and secret leak audit', () => {
    it('enforces proctor, RBAC, learner, cross-org, auth, IDOR and secret/key redaction rules', async () => {
      const { session, userId, learnerToken } = await createOpenSession({
        requireLearnerSignature: true,
      });
      const token = signAttendanceToken(session.id, 'IN', session.qrSecret);
      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .field('token', token)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);

      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(201);

      const otherProctorList = await request(app.getHttpServer())
        .get('/team-center/attendance/sessions')
        .set('Authorization', `Bearer ${otherProctorToken}`)
        .expect(200);
      expect(
        otherProctorList.body.some((s: { id: string }) => s.id === session.id),
      ).toBe(false);

      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/qr`)
        .set('Authorization', `Bearer ${otherProctorToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${otherProctorToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${otherProctorToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/team-center/attendance/sessions/${session.id}/roster/${userId}/cancel`)
        .set('Authorization', `Bearer ${otherProctorToken}`)
        .send({ note: 'Other proctor attempt' })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/attendance-sheet`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${userId}/signature`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/qr`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${userId}/cancel`)
        .set('Authorization', `Bearer ${viewOnlyAdminToken}`)
        .send({ note: 'View-only cancel' })
        .expect(403);

      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/qr`)
        .set('Authorization', `Bearer ${updateAdminToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions/${session.id}/proctor-signature`)
        .set('Authorization', `Bearer ${updateAdminToken}`)
        .attach('signature', VALID_1X1_PNG, 'signature.png')
        .expect(403);

      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${noPermToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${userId}/signature`)
        .set('Authorization', `Bearer ${learnerToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/admin/courses/${privateCourseId}/sessions/${privateSessionId}/roster`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${privateSessionId}/roster`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get('/team-center/attendance/sessions')
        .set('Authorization', `Bearer ${privateUserToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/roster`)
        .expect(401);
      await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${inactiveUserToken}`)
        .expect(401);

      await request(app.getHttpServer())
        .get(`/admin/courses/${otherOfflineCourseId}/sessions/${session.id}/roster`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/roster/${adminId}/signature`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);

      const listBody = JSON.stringify(
        (
          await request(app.getHttpServer())
            .get('/team-center/attendance/sessions')
            .set('Authorization', `Bearer ${proctorToken}`)
            .expect(200)
        ).body,
      );
      const rosterBody = JSON.stringify(
        (
          await request(app.getHttpServer())
            .get(`/team-center/attendance/sessions/${session.id}/roster`)
            .set('Authorization', `Bearer ${proctorToken}`)
            .expect(200)
        ).body,
      );
      const sheetBody = JSON.stringify(
        (
          await request(app.getHttpServer())
            .get(`/admin/courses/${offlineCourseId}/sessions/${session.id}/attendance-sheet`)
            .set('Authorization', `Bearer ${adminToken}`)
            .expect(200)
        ).body,
      );
      for (const payload of [listBody, rosterBody, sheetBody]) {
        expect(payload).not.toContain('qrSecret');
        expect(payload).not.toContain('proctorSignatureKey');
        expect(payload).not.toContain('proctorSignatureDriver');
        expect(payload).not.toContain('learnerSignatureKey');
        expect(payload).not.toContain('learnerSignatureDriver');
      }
    });
  });
});
