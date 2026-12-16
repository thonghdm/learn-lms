import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signAttendanceToken } from '../src/attendance/attendance-qr';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { AuditScope } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import supertest from 'supertest';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

jest.setTimeout(60000);

const TEST_INTERNAL_API_KEY =
  process.env.INTERNAL_API_KEY?.trim() ||
  'fl24-e2e-internal-key-0123456789abcdef';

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

describe('FL-24 offline sessions (e2e)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let testDb: IsolatedPostgresTestDb | undefined;
  let jwt: JwtService;
  let passwordHash: string;
  let signatureDir: string;

  let adminId: string;
  let adminToken: string;
  let proctorId: string;
  let proctorToken: string;
  let otherProctorToken: string;
  let noPermId: string;
  let noPermToken: string;
  let privateUserId: string;
  let privateCourseId: string;

  let unitAId: string;
  let unitBId: string;
  let offlineCourseId: string;
  let onlineCourseId: string;
  let draftOfflineCourseId: string;
  let archivedOfflineCourseId: string;

  let learnerIds: string[] = [];
  let learnerTokens: string[] = [];

  beforeAll(async () => {
    signatureDir = await mkdtemp(join(tmpdir(), 'fl25-signatures-'));
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    process.env.MEDIA_LOCAL_DIR = signatureDir;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.INTERNAL_API_KEY = TEST_INTERNAL_API_KEY;
    testDb = createIsolatedPostgresTestDb('fl24');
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

    passwordHash = await bcrypt.hash('password123', 4);
    jwt = new JwtService({ secret: jwtConstants.secret });

    const adminRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL24 Admin', en: 'FL24 Admin' },
        code: 'fl24_admin',
        level: 1,
        isSystemAdmin: true,
        permissions: {},
      },
    });
    const learnerRole = await db.role.create({
      data: {
        nameI18n: { vi: 'FL24 Learner', en: 'FL24 Learner' },
        code: 'fl24_learner',
        level: 2,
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
        id: 'fl24-private-org',
        name: 'Private Org',
        timezone: 'UTC',
      },
    });

    const unitA = await db.orgUnit.create({
      data: {
        code: 'FL24-UNIT-A',
        nameI18n: { vi: 'Đơn vị A', en: 'Unit A' },
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: 'FL24-UNIT-B',
        nameI18n: { vi: 'Đơn vị B', en: 'Unit B' },
      },
    });
    unitAId = unitA.id;
    unitBId = unitB.id;

    const admin = await db.user.create({
      data: {
        username: 'fl24-admin',
        email: 'fl24-admin@example.test',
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

    const proctor = await db.user.create({
      data: {
        username: 'fl24-proctor',
        email: 'fl24-proctor@example.test',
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
        username: 'fl24-other-proctor',
        email: 'fl24-other-proctor@example.test',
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

    const noPerm = await db.user.create({
      data: {
        username: 'fl24-noperm',
        email: 'fl24-noperm@example.test',
        password: passwordHash,
        role: 'student',
        memberships: {
          create: { organizationId: 'default-academic', role: 'member' },
        },
        userRoles: { create: { roleId: learnerRole.id } },
      },
    });
    noPermId = noPerm.id;
    noPermToken = await signSessionToken(db, jwt, {
      sub: noPerm.id,
      username: noPerm.username,
      role: 'student',
    });

    const privateUser = await db.user.create({
      data: {
        username: 'fl24-private-user',
        email: 'fl24-private-user@example.test',
        password: passwordHash,
        role: 'student',
        memberships: {
          create: { organizationId: privateOrg.id, role: 'member' },
        },
      },
    });
    privateUserId = privateUser.id;

    const offlineCourse = await db.course.create({
      data: {
        title: 'FL24 Offline Course',
        code: 'FL24-OFF-1',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
        authorId: adminId,
      },
    });
    offlineCourseId = offlineCourse.id;

    const onlineCourse = await db.course.create({
      data: {
        title: 'FL24 Online Course',
        code: 'FL24-ON-1',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'ONLINE',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
        authorId: adminId,
      },
    });
    onlineCourseId = onlineCourse.id;

    const draftCourse = await db.course.create({
      data: {
        title: 'FL24 Draft Offline Course',
        code: 'FL24-DRAFT-1',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'DRAFT',
        isPublic: false,
        enrollmentMode: 'PUBLIC',
        authorId: adminId,
      },
    });
    draftOfflineCourseId = draftCourse.id;

    const archivedCourse = await db.course.create({
      data: {
        title: 'FL24 Archived Offline Course',
        code: 'FL24-ARCH-1',
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'ARCHIVED',
        isPublic: false,
        enrollmentMode: 'PUBLIC',
        authorId: adminId,
      },
    });
    archivedOfflineCourseId = archivedCourse.id;

    const privateCourse = await db.course.create({
      data: {
        title: 'FL24 Private Offline Course',
        code: 'FL24-PRIV-1',
        price: 0,
        organizationId: privateOrg.id,
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: false,
        authorId: privateUserId,
      },
    });
    privateCourseId = privateCourse.id;

    for (let i = 0; i < 6; i++) {
      const learner = await db.user.create({
        data: {
          username: `fl24-learner-${i}`,
          email: `fl24-learner-${i}@example.test`,
          password: passwordHash,
          role: 'student',
          orgUnitId: unitAId,
          memberships: {
            create: { organizationId: 'default-academic', role: 'member' },
          },
          userRoles: { create: { roleId: learnerRole.id } },
          enrollments: {
            create: [
              { courseId: offlineCourseId, status: 'ACTIVE' },
              { courseId: draftOfflineCourseId, status: 'ACTIVE' },
            ],
          },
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
  }, 60000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
    if (signatureDir) await rm(signatureDir, { recursive: true, force: true });
  }, 30000);

  describe('FL-25 attendance', () => {
    async function setupAttendance() {
      const userId = learnerIds[0];
      const session = await db.offlineSession.create({
        data: {
          courseId: offlineCourseId,
          title: 'FL-25',
          startsAt: new Date(Date.now() - 60000),
          endsAt: new Date(Date.now() + 3600000),
          proctorUserId: proctorId,
          qrSecret: 'test-secret',
          attendances: { create: { userId } },
        },
      });
      const client = request(app.getHttpServer());
      const base = `/team-center/attendance/sessions/${session.id}`;
      const auth = `Bearer ${proctorToken}`;
      const phase = (name: string) =>
        client.post(`${base}/${name}`).set('Authorization', auth);
      const qr = (token = proctorToken) =>
        client.get(`${base}/qr`).set('Authorization', `Bearer ${token}`);
      const submit = (token: string, signature?: Buffer) => {
        const req = client.post('/learner/attendance/submit')
          .set('Authorization', `Bearer ${learnerTokens[0]}`);
        return signature
          ? req.field('token', token).attach('signature', signature, 'signature.png')
          : req.send({ token });
      };
      const patch = (note: string, cancel = false) =>
        client.patch(`${base}/roster/${userId}${cancel ? '/cancel' : ''}`)
          .set('Authorization', auth)
          .send(cancel ? { note } : { note, status: 'CHECKED_IN' });
      const where = { sessionId_userId: { sessionId: session.id, userId } };
      const read = () => db.offlineAttendance.findUniqueOrThrow({ where });
      return { session, phase, qr, submit, patch, where, read };
    }

    it('rejects trailing QR fields and expired buckets', async () => {
      const { phase, qr, submit, session } = await setupAttendance();
      await phase('start-checkin').expect(201);
      const { token, serverNow, expiresAt } = (await qr().expect(200)).body;
      const bucket = Math.floor(Date.parse(serverNow) / 60000);
      expect(Date.parse(expiresAt)).toBe((bucket + 2) * 60000);
      await db.offlineSession.update({ where: { id: session.id }, data: { requireLearnerSignature: false } });
      await submit(signAttendanceToken(session.id, 'IN', session.qrSecret, 1)).expect(400);
      await submit(token.replace(':IN:', ':IN:0')).expect(400);
      await submit(token + '::ignored').expect(400);
    });

    it('rejects whitespace manual and cancellation reasons', async () => {
      const { phase, patch, read } = await setupAttendance();
      await phase('start-checkin').expect(201);
      await patch('   ').expect(400);
      await patch('Verified').expect(200);
      await patch(' \t ', true).expect(400);
      expect((await read()).status).toBe('CHECKED_IN');
    });

    it('serializes transitions, QR receipts and cancellation with academic history', async () => {
      const { phase, qr, submit, patch, read } = await setupAttendance();
      const opened = await Promise.all([phase('start-checkin'), phase('start-checkin')]);
      expect(opened.map(r => r.status).sort()).toEqual([201, 409]);
      await qr(otherProctorToken).expect(403);
      const entry = (await qr().expect(200)).body.token;
      await submit(entry).expect(400);
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxoAAAAASUVORK5CYII=',
        'base64',
      );
      async function race(token: string, signature?: Buffer) {
        const results = await Promise.all([
          submit(token, signature).expect(201),
          submit(token, signature).expect(201),
        ]);
        expect(results.map(r => r.body.alreadyRecorded).sort()).toEqual([false, true]);
      }
      await race(entry, png);
      const { checkedInAt, learnerSignedAt, learnerSignatureKey } = await read();
      expect(learnerSignedAt).toBeInstanceOf(Date);
      expect(learnerSignatureKey).toBeTruthy();
      expect(checkedInAt).toBeInstanceOf(Date);
      await phase('start-checkout').expect(201);
      await submit(entry).expect(400);
      await race((await qr().expect(200)).body.token);
      const { id, checkedOutAt } = await read();
      expect(checkedOutAt).toBeInstanceOf(Date);
      await phase('close').expect(201);
      const learner = { userId: learnerIds[0], courseId: offlineCourseId };
      expect(await db.enrollment.findFirstOrThrow({ where: learner })).toMatchObject({
        status: 'ACTIVE', progress: 0,
      });
      expect(await db.certificate.count({ where: learner })).toBe(0);
      const note = 'Duplicate registration';
      const cancelled = await Promise.all([patch(note, true), patch(note, true)]);
      expect(cancelled.map(r => r.status).sort()).toEqual([200, 409]);
      expect(await read()).toMatchObject({
        status: 'CANCELLED', checkedInAt, checkedOutAt, learnerSignedAt,
        learnerSignatureKey, learnerSignatureDriver: 'local', note,
      });
      const logs = await db.auditLog.findMany({ where: { resourceId: id, action: 'ATTENDANCE_CANCELLED' } });
      expect(logs).toMatchObject([{
        actorId: proctorId, auditScope: 'ACADEMIC', organizationId: 'default-academic',
        metadataJson: { previousStatus: 'CHECKED_OUT', note },
      }]);
    });
  });

  const futureRange = (offsetHoursStart = 24, durationHours = 2) => {
    const start = new Date(Date.now() + offsetHoursStart * 3600_000);
    const end = new Date(start.getTime() + durationHours * 3600_000);
    return { startsAt: start.toISOString(), endsAt: end.toISOString() };
  };

  it('rejects session creation on ONLINE (400), ARCHIVED (409), private org (404), and unauthorized user (403)', async () => {
    const range = futureRange();
    await request(app.getHttpServer())
      .post(`/admin/courses/${onlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Online reject',
        proctorUserId: proctorId,
        ...range,
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/admin/courses/${archivedOfflineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Archived reject',
        proctorUserId: proctorId,
        ...range,
      })
      .expect(409);

    await request(app.getHttpServer())
      .post(`/admin/courses/${privateCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Private reject',
        proctorUserId: proctorId,
        ...range,
      })
      .expect(404);

    await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${noPermToken}`)
      .send({
        title: 'No perm reject',
        proctorUserId: proctorId,
        ...range,
      })
      .expect(403);
  });

  it('rejects non-academic proctor (400) and enforces proctor scope on Team Center', async () => {
    const range = futureRange();
    await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Invalid proctor',
        proctorUserId: privateUserId,
        ...range,
      })
      .expect(400);

    const created = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Scoped Session',
        proctorUserId: proctorId,
        capacity: 5,
        ...range,
      })
      .expect(201);

    const proctorList = await request(app.getHttpServer())
      .get('/team-center/attendance/sessions')
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(200);
    expect(proctorList.body.some((s: { id: string }) => s.id === created.body.id)).toBe(true);

    const otherList = await request(app.getHttpServer())
      .get('/team-center/attendance/sessions')
      .set('Authorization', `Bearer ${otherProctorToken}`)
      .expect(200);
    expect(otherList.body.some((s: { id: string }) => s.id === created.body.id)).toBe(false);

    await request(app.getHttpServer())
      .get(`/team-center/attendance/sessions/${created.body.id}/roster`)
      .set('Authorization', `Bearer ${otherProctorToken}`)
      .expect(403);
  });

  it('validates timezone offsets and stores exact UTC instants with organization timezone', async () => {
    await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Naive Timestamp',
        proctorUserId: proctorId,
        startsAt: '2027-05-10T09:00:00',
        endsAt: '2027-05-10T11:00:00',
      })
      .expect(400);

    const created = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'VN Timezone Session',
        proctorUserId: proctorId,
        startsAt: '2027-05-10T09:00:00+07:00',
        endsAt: '2027-05-10T11:00:00+07:00',
      })
      .expect(201);

    expect(created.body.startsAt).toBe('2027-05-10T02:00:00.000Z');
    expect(created.body.endsAt).toBe('2027-05-10T04:00:00.000Z');

    const listRes = await request(app.getHttpServer())
      .get(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const found = listRes.body.find((s: { id: string }) => s.id === created.body.id);
    expect(found.course.timezone).toBe('Asia/Ho_Chi_Minh');
  });

  it('enforces capacity under real PostgreSQL concurrency and handles duplicate register + cancel', async () => {
    const range = futureRange(48, 2);
    const created = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Concurrent Capacity Session',
        proctorUserId: proctorId,
        capacity: 2,
        ...range,
      })
      .expect(201);
    const sessionId = created.body.id;

    const draftSession = await request(app.getHttpServer())
      .post(`/admin/courses/${draftOfflineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Draft Course Session',
        proctorUserId: proctorId,
        capacity: 5,
        ...range,
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${draftSession.body.id}/register`)
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .expect(403);

    const raceResults = await Promise.all(
      learnerTokens.slice(0, 5).map((token) =>
        request(app.getHttpServer())
          .post(`/learner/offline-sessions/${sessionId}/register`)
          .set('Authorization', `Bearer ${token}`),
      ),
    );
    const succeeded = raceResults.filter((r) => r.status === 201);
    const conflicts = raceResults.filter((r) => r.status === 409);
    expect(succeeded).toHaveLength(2);
    expect(conflicts).toHaveLength(3);

    const activeCount = await db.offlineAttendance.count({
      where: { sessionId, status: { not: 'CANCELLED' } },
    });
    expect(activeCount).toBe(2);

    const winnerIdx = raceResults.findIndex((r) => r.status === 201);
    const loserIdx = raceResults.findIndex((r) => r.status === 409);

    const dupResults = await Promise.all([
      request(app.getHttpServer())
        .post(`/learner/offline-sessions/${sessionId}/register`)
        .set('Authorization', `Bearer ${learnerTokens[winnerIdx]}`),
      request(app.getHttpServer())
        .post(`/learner/offline-sessions/${sessionId}/register`)
        .set('Authorization', `Bearer ${learnerTokens[winnerIdx]}`),
    ]);
    expect(dupResults.every((r) => r.status === 201)).toBe(true);
    expect(
      await db.offlineAttendance.count({
        where: { sessionId, status: { not: 'CANCELLED' } },
      }),
    ).toBe(2);

    const cancelRes = await request(app.getHttpServer())
      .delete(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[winnerIdx]}`)
      .expect(200);
    expect(cancelRes.body.registeredCount).toBe(1);
    expect(cancelRes.body.remainingSeats).toBe(1);

    await request(app.getHttpServer())
      .delete(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[winnerIdx]}`)
      .expect(404);

    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[loserIdx]}`)
      .expect(201);

    const rosterRes = await request(app.getHttpServer())
      .get(`/team-center/attendance/sessions/${sessionId}/roster`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(200);
    expect(rosterRes.body.summary.expected).toBe(2);
    expect(
      rosterRes.body.items.some(
        (item: { userId: string }) => item.userId === learnerIds[winnerIdx],
      ),
    ).toBe(false);
  });

  it('preserves historical attendance on session cancel, keeps Enrollment intact, and blocks FL-25 overwrite', async () => {
    const now = Date.now();
    const created = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Live Attendance Session',
        proctorUserId: proctorId,
        capacity: 5,
        requireLearnerSignature: false,
        requireCheckOut: false,
        startsAt: new Date(now - 30 * 60_000).toISOString(),
        endsAt: new Date(now + 90 * 60_000).toISOString(),
      })
      .expect(201);
    const sessionId = created.body.id;

    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[1]}`)
      .expect(201);
    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[2]}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/team-center/attendance/sessions/${sessionId}/start-checkin`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(201);

    const qrRes = await request(app.getHttpServer())
      .get(`/team-center/attendance/sessions/${sessionId}/qr`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/learner/attendance/submit')
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .send({ token: qrRes.body.token })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/team-center/attendance/sessions/${sessionId}/roster/${learnerIds[1]}/cancel`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .send({ note: 'Cancelled by proctor' })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/team-center/attendance/sessions/${sessionId}/roster/${learnerIds[0]}/cancel`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .send({ note: 'Left room early' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .expect(409);

    await request(app.getHttpServer())
      .post(`/learner/attendance/submit`)
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .send({ token: qrRes.body.token })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/admin/courses/${offlineCourseId}/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/admin/courses/${offlineCourseId}/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const savedSession = await db.offlineSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(savedSession.status).toBe('CANCELLED');

    const att0 = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId, userId: learnerIds[0] } },
    });
    expect(att0.status).toBe('CANCELLED');
    expect(att0.checkedInAt).not.toBeNull();
    expect(att0.note).toBe('Left room early');

    const att2 = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId, userId: learnerIds[2] } },
    });
    expect(att2.status).toBe('CANCELLED');

    const enrollmentCount = await db.enrollment.count({
      where: { userId: learnerIds[0], courseId: offlineCourseId },
    });
    expect(enrollmentCount).toBe(1);
  });

  it('preserves session seat and roster after OrgUnit transfer and cancels open seat on course unenroll', async () => {
    const range = futureRange(72, 2);
    const created = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Transfer & Unenroll Session',
        proctorUserId: proctorId,
        capacity: 5,
        ...range,
      })
      .expect(201);
    const sessionId = created.body.id;

    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${sessionId}/register`)
      .set('Authorization', `Bearer ${learnerTokens[4]}`)
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/admin/users/${learnerIds[4]}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orgUnitId: unitBId })
      .expect(200);

    const rosterAfterTransfer = await request(app.getHttpServer())
      .get(`/team-center/attendance/sessions/${sessionId}/roster`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(200);
    const transferredItem = rosterAfterTransfer.body.items.find(
      (i: { userId: string }) => i.userId === learnerIds[4],
    );
    expect(transferredItem).toBeDefined();
    expect(transferredItem.status).toBe('REGISTERED');
    expect(transferredItem.user.orgUnit.nameI18n.en).toBe('Unit B');

    await request(app.getHttpServer())
      .delete(`/enrollments/${offlineCourseId}`)
      .set('Authorization', `Bearer ${learnerTokens[4]}`)
      .expect(200);

    const attAfterUnenroll = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId, userId: learnerIds[4] } },
    });
    expect(attAfterUnenroll.status).toBe('CANCELLED');
  });

  it('supports admin update, reorder, roster assign/unassign, and hard-delete of unused sessions with audit logs', async () => {
    const range = futureRange(96, 2);
    const s1 = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Admin Flow S1',
        proctorUserId: proctorId,
        capacity: 4,
        ...range,
      })
      .expect(201);
    const s2 = await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Admin Flow S2',
        proctorUserId: proctorId,
        capacity: 4,
        ...range,
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/admin/courses/${offlineCourseId}/sessions/${s1.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Admin Flow S1 Updated' })
      .expect(200);

    const existingList = await request(app.getHttpServer())
      .get(`/admin/courses/${offlineCourseId}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const allIds = existingList.body.map((s: { id: string }) => s.id);
    const reversedIds = [...allIds].reverse();
    await request(app.getHttpServer())
      .put(`/admin/courses/${offlineCourseId}/sessions/reorder`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ orderedIds: reversedIds })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/admin/courses/${offlineCourseId}/sessions/${s1.body.id}/roster`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userIds: [learnerIds[0]] })
      .expect(201);

    await request(app.getHttpServer())
      .delete(
        `/admin/courses/${offlineCourseId}/sessions/${s1.body.id}/roster/${learnerIds[0]}`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const delRes = await request(app.getHttpServer())
      .delete(`/admin/courses/${offlineCourseId}/sessions/${s2.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(delRes.body.deleted).toBe(true);
    expect(
      await db.offlineSession.findUnique({ where: { id: s2.body.id } }),
    ).toBeNull();
  });

  it('records ACADEMIC audit logs for FL-24 operations', async () => {
    const actions = [
      'OFFLINE_SESSION_CREATE',
      'OFFLINE_SESSION_UPDATE',
      'OFFLINE_SESSION_REORDER',
      'OFFLINE_SESSION_ROSTER_ASSIGN',
      'OFFLINE_SESSION_ROSTER_REMOVE',
      'OFFLINE_SESSION_DELETE',
      'OFFLINE_SESSION_REGISTER',
      'OFFLINE_SESSION_UNREGISTER',
      'OFFLINE_SESSION_CANCEL',
    ];
    for (const action of actions) {
      const log = await db.auditLog.findFirst({
        where: {
          action,
          auditScope: AuditScope.ACADEMIC,
          organizationId: 'default-academic',
        },
      });
      expect(log).not.toBeNull();
    }
  });

  describe('PostgreSQL concurrency races', () => {
    const createEnrolledRaceLearner = async (suffix: string) => {
      const learnerRole = await db.role.findFirstOrThrow({
        where: { code: 'fl24_learner' },
      });
      const user = await db.user.create({
        data: {
          username: `fl24-race-${suffix}`,
          email: `fl24-race-${suffix}@example.test`,
          password: passwordHash,
          role: 'student',
          orgUnitId: unitAId,
          memberships: {
            create: { organizationId: 'default-academic', role: 'member' },
          },
          userRoles: { create: { roleId: learnerRole.id } },
          enrollments: {
            create: { courseId: offlineCourseId, status: 'ACTIVE' },
          },
        },
      });
      const token = await signSessionToken(db, jwt, {
        sub: user.id,
        username: user.username,
        role: 'student',
      });
      return { id: user.id, token };
    };

    it('serializes learner registration racing with enrollment cancellation and preserves prior attendance history', async () => {
      const now = Date.now();
      const historySession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race History Preserved Session',
          proctorUserId: proctorId,
          capacity: 10,
          requireLearnerSignature: false,
          requireCheckOut: false,
          startsAt: new Date(now - 30 * 60_000).toISOString(),
          endsAt: new Date(now + 90 * 60_000).toISOString(),
        })
        .expect(201);

      const targetSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race Register vs Unenroll',
          proctorUserId: proctorId,
          capacity: 10,
          ...futureRange(120, 2),
        })
        .expect(201);

      const learners = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          createEnrolledRaceLearner(`reg-unenroll-${i}-${Date.now()}`),
        ),
      );

      await request(app.getHttpServer())
        .post(`/learner/offline-sessions/${historySession.body.id}/register`)
        .set('Authorization', `Bearer ${learners[0].token}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${historySession.body.id}/start-checkin`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);

      const qrRes = await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${historySession.body.id}/qr`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learners[0].token}`)
        .send({ token: qrRes.body.token })
        .expect(201);

      for (const learner of learners) {
        const [regRes, unenrollRes] = await Promise.all([
          request(app.getHttpServer())
            .post(`/learner/offline-sessions/${targetSession.body.id}/register`)
            .set('Authorization', `Bearer ${learner.token}`),
          request(app.getHttpServer())
            .delete(`/enrollments/${offlineCourseId}`)
            .set('Authorization', `Bearer ${learner.token}`),
        ]);

        expect([201, 403]).toContain(regRes.status);
        expect(unenrollRes.status).toBe(200);

        const enrollment = await db.enrollment.findUniqueOrThrow({
          where: {
            userId_courseId: { userId: learner.id, courseId: offlineCourseId },
          },
        });
        expect(enrollment.status).toBe('CANCELLED');

        const activeSeat = await db.offlineAttendance.findFirst({
          where: {
            sessionId: targetSession.body.id,
            userId: learner.id,
            status: { not: 'CANCELLED' },
          },
        });
        expect(activeSeat).toBeNull();
      }

      const preservedHistory = await db.offlineAttendance.findUniqueOrThrow({
        where: {
          sessionId_userId: {
            sessionId: historySession.body.id,
            userId: learners[0].id,
          },
        },
      });
      expect(preservedHistory.status).toBe('CHECKED_IN');
      expect(preservedHistory.checkedInAt).not.toBeNull();
    });

    it('serializes admin roster assignment racing with enrollment cancellation', async () => {
      const targetSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race Roster vs Unenroll',
          proctorUserId: proctorId,
          capacity: 10,
          ...futureRange(140, 2),
        })
        .expect(201);

      const learners = await Promise.all(
        Array.from({ length: 4 }, (_, i) =>
          createEnrolledRaceLearner(`roster-unenroll-${i}-${Date.now()}`),
        ),
      );

      for (const learner of learners) {
        const [rosterRes, unenrollRes] = await Promise.all([
          request(app.getHttpServer())
            .post(`/admin/courses/${offlineCourseId}/sessions/${targetSession.body.id}/roster`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ userIds: [learner.id] }),
          request(app.getHttpServer())
            .delete(`/enrollments/${offlineCourseId}`)
            .set('Authorization', `Bearer ${learner.token}`),
        ]);

        expect([201, 400]).toContain(rosterRes.status);
        expect(unenrollRes.status).toBe(200);

        const enrollment = await db.enrollment.findUniqueOrThrow({
          where: {
            userId_courseId: { userId: learner.id, courseId: offlineCourseId },
          },
        });
        expect(enrollment.status).toBe('CANCELLED');

        const activeSeat = await db.offlineAttendance.findFirst({
          where: {
            sessionId: targetSession.body.id,
            userId: learner.id,
            status: { not: 'CANCELLED' },
          },
        });
        expect(activeSeat).toBeNull();
      }
    });

    it('serializes registration racing with session cancellation and preserves attendance history', async () => {
      const unusedSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race Register vs Delete Unused',
          proctorUserId: proctorId,
          capacity: 5,
          ...futureRange(160, 2),
        })
        .expect(201);

      const [r1, d1] = await Promise.all([
        request(app.getHttpServer())
          .post(`/learner/offline-sessions/${unusedSession.body.id}/register`)
          .set('Authorization', `Bearer ${learnerTokens[0]}`),
        request(app.getHttpServer())
          .delete(`/admin/courses/${offlineCourseId}/sessions/${unusedSession.body.id}`)
          .set('Authorization', `Bearer ${adminToken}`),
      ]);

      expect([201, 404, 409]).toContain(r1.status);
      expect(d1.status).toBe(200);

      const unusedRow = await db.offlineSession.findUnique({
        where: { id: unusedSession.body.id },
      });
      if (d1.body.deleted) {
        expect(unusedRow).toBeNull();
      } else {
        expect(unusedRow?.status).toBe('CANCELLED');
        const activeUnusedSeats = await db.offlineAttendance.count({
          where: {
            sessionId: unusedSession.body.id,
            status: { not: 'CANCELLED' },
          },
        });
        expect(activeUnusedSeats).toBe(0);
      }

      const now = Date.now();
      const historySession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race Register vs Cancel With History',
          proctorUserId: proctorId,
          capacity: 5,
          requireLearnerSignature: false,
          requireCheckOut: false,
          startsAt: new Date(now - 30 * 60_000).toISOString(),
          endsAt: new Date(now + 90 * 60_000).toISOString(),
        })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/learner/offline-sessions/${historySession.body.id}/register`)
        .set('Authorization', `Bearer ${learnerTokens[1]}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${historySession.body.id}/start-checkin`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);

      const qrRes = await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${historySession.body.id}/qr`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerTokens[1]}`)
        .send({ token: qrRes.body.token })
        .expect(201);

      const [r2, d2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/learner/offline-sessions/${historySession.body.id}/register`)
          .set('Authorization', `Bearer ${learnerTokens[2]}`),
        request(app.getHttpServer())
          .delete(`/admin/courses/${offlineCourseId}/sessions/${historySession.body.id}`)
          .set('Authorization', `Bearer ${adminToken}`),
      ]);

      expect([201, 409]).toContain(r2.status);
      expect(d2.status).toBe(200);

      const cancelledSession = await db.offlineSession.findUniqueOrThrow({
        where: { id: historySession.body.id },
      });
      expect(cancelledSession.status).toBe('CANCELLED');

      const attCheckedIn = await db.offlineAttendance.findUniqueOrThrow({
        where: {
          sessionId_userId: {
            sessionId: historySession.body.id,
            userId: learnerIds[1],
          },
        },
      });
      expect(attCheckedIn.status).toBe('CHECKED_IN');
      expect(attCheckedIn.checkedInAt).not.toBeNull();

      const remainingRegistered = await db.offlineAttendance.count({
        where: {
          sessionId: historySession.body.id,
          status: 'REGISTERED',
        },
      });
      expect(remainingRegistered).toBe(0);
    });

    it('serializes capacity reduction racing with learner registrations without exceeding capacity', async () => {
      const targetSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Race Capacity Reduction',
          proctorUserId: proctorId,
          capacity: 5,
          ...futureRange(180, 2),
        })
        .expect(201);

      const [capRes, ...regResults] = await Promise.all([
        request(app.getHttpServer())
          .patch(`/admin/courses/${offlineCourseId}/sessions/${targetSession.body.id}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ capacity: 1 }),
        ...learnerTokens.slice(0, 4).map((token) =>
          request(app.getHttpServer())
            .post(`/learner/offline-sessions/${targetSession.body.id}/register`)
            .set('Authorization', `Bearer ${token}`),
        ),
      ]);

      expect([200, 409]).toContain(capRes.status);
      for (const res of regResults) {
        expect([201, 409]).toContain(res.status);
      }

      const finalSession = await db.offlineSession.findUniqueOrThrow({
        where: { id: targetSession.body.id },
      });
      const finalActiveCount = await db.offlineAttendance.count({
        where: {
          sessionId: targetSession.body.id,
          status: { not: 'CANCELLED' },
        },
      });
      expect(finalActiveCount).toBeLessThanOrEqual(finalSession.capacity ?? 0);
    });

    const waitForBlockedOnTx = async (
      txHold: Parameters<Parameters<typeof db.$transaction>[0]>[0],
      sessionId: string,
    ) => {
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        const waiting = await txHold.$queryRaw<{ pid: number }[]>`
          SELECT pid FROM pg_stat_activity
          WHERE pid <> pg_backend_pid()
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        `;
        if (waiting.length > 0) return;
        await new Promise((r) => setTimeout(r, 25));
      }
      throw new Error(`Timed out waiting for lock waiter on session ${sessionId}`);
    };

    it('restricts OrgUnit re-query to locked candidates and excludes newly appearing candidates racing with unenrollment', async () => {
      const unitMove = await db.orgUnit.create({
        data: {
          code: `FL24-MOVE-${Date.now()}`,
          nameI18n: { vi: 'Đơn vị Move', en: 'Unit Move' },
        },
      });
      const learnerStay = await createEnrolledRaceLearner(`stay-${Date.now()}`);
      const learnerLeave = await createEnrolledRaceLearner(`leave-${Date.now()}`);
      const learnerJoin = await createEnrolledRaceLearner(`join-${Date.now()}`);

      await db.user.update({
        where: { id: learnerStay.id },
        data: { orgUnitId: unitMove.id },
      });
      await db.user.update({
        where: { id: learnerLeave.id },
        data: { orgUnitId: unitMove.id },
      });
      await db.user.update({
        where: { id: learnerJoin.id },
        data: { orgUnitId: unitBId },
      });

      const targetSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'R06 OrgUnit Race Session',
          proctorUserId: proctorId,
          capacity: 5,
          ...futureRange(200, 2),
        })
        .expect(201);
      const sessionId = targetSession.body.id;

      let rosterReq!: Promise<supertest.Response>;
      let unenrollReq!: Promise<supertest.Response>;

      await db.$transaction(
        async (txHold) => {
          await txHold.$queryRaw`
            SELECT "id" FROM "OfflineSession" WHERE "id" = ${sessionId} FOR UPDATE
          `;
          rosterReq = request(app.getHttpServer())
            .post(`/admin/courses/${offlineCourseId}/sessions/${sessionId}/roster`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ orgUnitIds: [unitMove.id] })
            .then((r) => r);

          await waitForBlockedOnTx(txHold, sessionId);

          await db.user.update({
            where: { id: learnerLeave.id },
            data: { orgUnitId: unitBId },
          });
          await db.user.update({
            where: { id: learnerJoin.id },
            data: { orgUnitId: unitMove.id },
          });
          unenrollReq = request(app.getHttpServer())
            .delete(`/enrollments/${offlineCourseId}`)
            .set('Authorization', `Bearer ${learnerJoin.token}`)
            .then((r) => r);
        },
        { timeout: 15000 },
      );

      const [rosterRes, unenrollRes] = await Promise.all([
        rosterReq,
        unenrollReq,
      ]);

      expect(rosterRes.status).toBe(201);
      expect(unenrollRes.status).toBe(200);

      const stayAtt = await db.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId, userId: learnerStay.id } },
      });
      expect(stayAtt?.status).toBe('REGISTERED');

      const leaveAtt = await db.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId, userId: learnerLeave.id } },
      });
      expect(leaveAtt).toBeNull();

      const joinEnrollment = await db.enrollment.findUniqueOrThrow({
        where: {
          userId_courseId: { userId: learnerJoin.id, courseId: offlineCourseId },
        },
      });
      expect(joinEnrollment.status).toBe('CANCELLED');

      const joinActiveAtt = await db.offlineAttendance.findFirst({
        where: {
          sessionId,
          userId: learnerJoin.id,
          status: { not: 'CANCELLED' },
        },
      });
      expect(joinActiveAtt).toBeNull();
    });

    it('rejects newly created Enrollment rows appearing after an empty lockEnrollmentsForShare result', async () => {
      const learnerRole = await db.role.findFirstOrThrow({
        where: { code: 'fl24_learner' },
      });
      const lateUser = await db.user.create({
        data: {
          username: `fl24-late-${Date.now()}`,
          email: `fl24-late-${Date.now()}@example.test`,
          password: passwordHash,
          role: 'student',
          orgUnitId: unitAId,
          memberships: {
            create: { organizationId: 'default-academic', role: 'member' },
          },
          userRoles: { create: { roleId: learnerRole.id } },
        },
      });

      const targetSession = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'R06 Late Enrollment Session',
          proctorUserId: proctorId,
          capacity: 5,
          ...futureRange(220, 2),
        })
        .expect(201);
      const sessionId = targetSession.body.id;

      let rosterReq!: Promise<supertest.Response>;

      await db.$transaction(
        async (txHold) => {
          await txHold.$queryRaw`
            SELECT "id" FROM "OfflineSession" WHERE "id" = ${sessionId} FOR UPDATE
          `;
          rosterReq = request(app.getHttpServer())
            .post(`/admin/courses/${offlineCourseId}/sessions/${sessionId}/roster`)
            .set('Authorization', `Bearer ${adminToken}`)
            .send({ userIds: [lateUser.id] })
            .then((r) => r);

          await waitForBlockedOnTx(txHold, sessionId);

          await db.enrollment.create({
            data: {
              userId: lateUser.id,
              courseId: offlineCourseId,
              status: 'ACTIVE',
            },
          });
        },
        { timeout: 15000 },
      );

      const rosterRes = await rosterReq;
      expect(rosterRes.status).toBe(400);

      const att = await db.offlineAttendance.findUnique({
        where: { sessionId_userId: { sessionId, userId: lateUser.id } },
      });
      expect(att).toBeNull();
    });

    it('preserves explicit-user roster assignment, capacity limits, and attendance history', async () => {
      const now = Date.now();
      const created = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'R06 Explicit Capacity & History',
          proctorUserId: proctorId,
          capacity: 2,
          requireLearnerSignature: false,
          requireCheckOut: false,
          startsAt: new Date(now - 30 * 60_000).toISOString(),
          endsAt: new Date(now + 90 * 60_000).toISOString(),
        })
        .expect(201);
      const sessionId = created.body.id;

      const l0 = await createEnrolledRaceLearner(`cap-0-${Date.now()}`);
      const l1 = await createEnrolledRaceLearner(`cap-1-${Date.now()}`);
      const l2 = await createEnrolledRaceLearner(`cap-2-${Date.now()}`);

      await request(app.getHttpServer())
        .post(`/learner/offline-sessions/${sessionId}/register`)
        .set('Authorization', `Bearer ${l0.token}`)
        .expect(201);

      await request(app.getHttpServer())
        .post(`/team-center/attendance/sessions/${sessionId}/start-checkin`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(201);

      const qrRes = await request(app.getHttpServer())
        .get(`/team-center/attendance/sessions/${sessionId}/qr`)
        .set('Authorization', `Bearer ${proctorToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${l0.token}`)
        .send({ token: qrRes.body.token })
        .expect(201);

      const assignRes = await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions/${sessionId}/roster`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userIds: [l1.id] })
        .expect(201);
      expect(assignRes.body.registeredCount).toBe(2);

      await request(app.getHttpServer())
        .post(`/admin/courses/${offlineCourseId}/sessions/${sessionId}/roster`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ userIds: [l2.id] })
        .expect(409);

      const att0 = await db.offlineAttendance.findUniqueOrThrow({
        where: { sessionId_userId: { sessionId, userId: l0.id } },
      });
      expect(att0.status).toBe('CHECKED_IN');
      expect(att0.checkedInAt).not.toBeNull();
    });
  });

  it('rejects deleting or cancelling sessions on ARCHIVED courses (409) without mutating rows or writing audit logs', async () => {
    const tempArchivedCourse = await db.course.create({
      data: {
        title: 'FL24 R07 Temp Archived Offline Course',
        code: `FL24-R07-ARCH-${Date.now()}`,
        price: 0,
        organizationId: 'default-academic',
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'PUBLIC',
        authorId: adminId,
      },
    });
    const learner = await db.user.findFirstOrThrow({
      where: { id: learnerIds[0] },
    });
    await db.enrollment.create({
      data: {
        userId: learner.id,
        courseId: tempArchivedCourse.id,
        status: 'ACTIVE',
      },
    });

    const unusedSession = await request(app.getHttpServer())
      .post(`/admin/courses/${tempArchivedCourse.id}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'R07 Unused Archived Session',
        proctorUserId: proctorId,
        capacity: 5,
        ...futureRange(240, 2),
      })
      .expect(201);

    const now = Date.now();
    const historySession = await request(app.getHttpServer())
      .post(`/admin/courses/${tempArchivedCourse.id}/sessions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'R07 History Archived Session',
        proctorUserId: proctorId,
        capacity: 5,
        requireLearnerSignature: false,
        requireCheckOut: false,
        startsAt: new Date(now - 30 * 60_000).toISOString(),
        endsAt: new Date(now + 90 * 60_000).toISOString(),
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/learner/offline-sessions/${historySession.body.id}/register`)
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .expect(201);

    await request(app.getHttpServer())
      .post(`/team-center/attendance/sessions/${historySession.body.id}/start-checkin`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(201);

    const qrRes = await request(app.getHttpServer())
      .get(`/team-center/attendance/sessions/${historySession.body.id}/qr`)
      .set('Authorization', `Bearer ${proctorToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/learner/attendance/submit')
      .set('Authorization', `Bearer ${learnerTokens[0]}`)
      .send({ token: qrRes.body.token })
      .expect(201);

    await db.course.update({
      where: { id: tempArchivedCourse.id },
      data: { status: 'ARCHIVED', isPublic: false },
    });

    await request(app.getHttpServer())
      .delete(`/admin/courses/${tempArchivedCourse.id}/sessions/${unusedSession.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const unusedAfter = await db.offlineSession.findUnique({
      where: { id: unusedSession.body.id },
    });
    expect(unusedAfter).not.toBeNull();
    expect(unusedAfter?.status).toBe('SCHEDULED');

    const unusedAuditCount = await db.auditLog.count({
      where: {
        resourceId: unusedSession.body.id,
        action: { in: ['OFFLINE_SESSION_DELETE', 'OFFLINE_SESSION_CANCEL'] },
      },
    });
    expect(unusedAuditCount).toBe(0);

    await request(app.getHttpServer())
      .delete(`/admin/courses/${tempArchivedCourse.id}/sessions/${historySession.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);

    const historyAfter = await db.offlineSession.findUniqueOrThrow({
      where: { id: historySession.body.id },
    });
    expect(historyAfter.status).toBe('CHECK_IN_OPEN');

    const attAfter = await db.offlineAttendance.findUniqueOrThrow({
      where: {
        sessionId_userId: {
          sessionId: historySession.body.id,
          userId: learner.id,
        },
      },
    });
    expect(attAfter.status).toBe('CHECKED_IN');

    const historyAuditCount = await db.auditLog.count({
      where: {
        resourceId: historySession.body.id,
        action: { in: ['OFFLINE_SESSION_DELETE', 'OFFLINE_SESSION_CANCEL'] },
      },
    });
    expect(historyAuditCount).toBe(0);
  });
});
