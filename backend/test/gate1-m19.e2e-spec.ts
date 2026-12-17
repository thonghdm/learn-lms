import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('Gate 1 — M19 Offline Seat Consent Binding', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let worker: AssignmentOperationsWorker;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-gate1-m19';

  const apiPost = (path: string, token?: string) => {
    const req = request(app.getHttpServer())
      .post(path)
      .set('x-internal-api-key', internalKey());
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const apiPatch = (path: string, token?: string) => {
    const req = request(app.getHttpServer())
      .patch(path)
      .set('x-internal-api-key', internalKey());
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };
  const apiGet = (path: string, token?: string) => {
    const req = request(app.getHttpServer())
      .get(path)
      .set('x-internal-api-key', internalKey());
    return token ? req.set('Authorization', `Bearer ${token}`) : req;
  };

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.ORG_TRANSFER_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('gate1_m19');
    db = iso.db;
    process.env.DATABASE_URL = iso.databaseUrl;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    jwt = moduleRef.get(JwtService);
    worker = moduleRef.get(AssignmentOperationsWorker);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: { name: 'Academic Learning', mode: 'ACADEMIC' },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        mode: 'ACADEMIC',
      },
    });
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default' },
    });
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('requires renewed consent when an offline seat is cancelled and rebooked on the same session after admission', async () => {
    const adminId = uid('admin');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('SYS'),
        nameI18n: { en: 'SysAdmin', vi: 'SysAdmin', 'zh-TW': 'SysAdmin' },
        level: 1,
        permissions: {
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
        isSystemAdmin: true,
      },
    });
    await db.user.create({
      data: {
        id: adminId,
        username: uid('admin'),
        email: `${uid('admin')}@example.com`,
        password: 'hash',
        firstName: 'Sys',
        lastName: 'Admin',
        role: 'admin',
        active: true,
        canAccessConsole: true,
      },
    });
    await db.userRole.create({ data: { userId: adminId, roleId } });
    await db.membership.create({
      data: { userId: adminId, organizationId: 'default-academic', role: 'admin', active: true },
    });
    const adminSessionId = uid('sess');
    await db.authSession.create({
      data: {
        id: adminSessionId,
        userId: adminId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({ sub: adminId, jti: adminSessionId, role: 'admin' });

    const learnerId = uid('learner');
    await db.user.create({
      data: {
        id: learnerId,
        username: uid('learner'),
        email: `${uid('learner')}@example.com`,
        password: 'hash',
        firstName: 'Learner',
        lastName: 'One',
        active: true,
      },
    });
    await db.membership.create({
      data: { userId: learnerId, organizationId: 'default-academic', role: 'learner', active: true },
    });

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        code: uid('OFF'),
        title: 'Offline M19 Course',
        price: 0,
        authorId: adminId,
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });

    const session = await db.offlineSession.create({
      data: {
        id: uid('s1'),
        courseId: course.id,
        title: 'Session S1',
        status: 'SCHEDULED',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        capacity: 10,
        proctorUserId: adminId,
        qrSecret: uid('qr'),
      },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        createdById: adminId,
      },
    });

    const enrollment = await db.enrollment.create({
      data: {
        id: uid('enr'),
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
      },
    });
    await db.enrollmentSource.create({
      data: {
        id: uid('src'),
        enrollmentId: enrollment.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
        status: 'ACTIVE',
      },
    });

    const att = await db.offlineAttendance.create({
      data: {
        id: uid('att'),
        sessionId: session.id,
        userId: learnerId,
        status: 'REGISTERED',
      },
    });

    const prevRes = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      token,
    ).send({
      expectedRevision: 1,
    });
    expect(prevRes.status).toBe(200);

    const opRes = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/delete`,
      token,
    ).send({
      expectedRevision: 1,
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      previewId: prevRes.body.previewId,
      previewHash: prevRes.body.previewHash,
      offlineSeatConsent: true,
      idempotencyKey: uid('idem'),
    });
    expect(opRes.status).toBe(201);
    const operationId = opRes.body.id;

    await db.offlineAttendance.update({
      where: { id: att.id },
      data: { status: 'CANCELLED' },
    });
    await new Promise((r) => setTimeout(r, 25));
    await db.offlineAttendance.update({
      where: { id: att.id },
      data: { status: 'REGISTERED' },
    });

    await worker.tick();

    const opAfterTick = await apiGet(
      `/admin/assignment-operations/${operationId}`,
      token,
    );
    expect(opAfterTick.status).toBe(200);
    expect(opAfterTick.body.status).toBe('NEEDS_REVIEW');
    expect(opAfterTick.body.failureCode).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    const attAfterPause = await db.offlineAttendance.findUnique({
      where: { id: att.id },
    });
    expect(attAfterPause?.status).toBe('REGISTERED');

    const remRes = await apiGet(
      `/admin/assignment-operations/${operationId}/remaining-preview`,
      token,
    );
    expect(remRes.status).toBe(200);
    expect(remRes.body.requiresRenewedOfflineConsent).toBe(true);

    const retryRes = await apiPost(
      `/admin/assignment-operations/${operationId}/retry`,
      token,
    ).send({
      remainingPreviewHash: remRes.body.remainingPreviewHash,
      renewedOfflineSeatConsent: true,
    });
    expect(retryRes.status).toBe(200);

    await worker.tick();

    const opFinal = await apiGet(
      `/admin/assignment-operations/${operationId}`,
      token,
    );
    expect(opFinal.status).toBe(200);
    expect(opFinal.body.status).toBe('COMPLETED');

    const attFinal = await db.offlineAttendance.findUnique({
      where: { id: att.id },
    });
    expect(attFinal?.status).toBe('CANCELLED');
  });

  it('requires renewed consent on EDIT_RULE when an offline seat is rebooked on the same session and rejects retry without renewed consent', async () => {
    const adminId = uid('admin');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('SYS'),
        nameI18n: { en: 'SysAdmin', vi: 'SysAdmin', 'zh-TW': 'SysAdmin' },
        level: 1,
        permissions: {
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
        isSystemAdmin: true,
      },
    });
    await db.user.create({
      data: {
        id: adminId,
        username: uid('admin'),
        email: `${uid('admin')}@example.com`,
        password: 'hash',
        firstName: 'Sys',
        lastName: 'Admin',
        role: 'admin',
        active: true,
        canAccessConsole: true,
      },
    });
    await db.userRole.create({ data: { userId: adminId, roleId } });
    await db.membership.create({
      data: { userId: adminId, organizationId: 'default-academic', role: 'admin', active: true },
    });
    const adminSessionId = uid('sess');
    await db.authSession.create({
      data: {
        id: adminSessionId,
        userId: adminId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({ sub: adminId, jti: adminSessionId, role: 'admin' });

    const learner1 = uid('l1');
    const learner2 = uid('l2');
    await db.user.createMany({
      data: [
        {
          id: learner1,
          username: uid('l1'),
          email: `${uid('l1')}@example.com`,
          password: 'hash',
          firstName: 'L1',
          lastName: 'User',
          active: true,
        },
        {
          id: learner2,
          username: uid('l2'),
          email: `${uid('l2')}@example.com`,
          password: 'hash',
          firstName: 'L2',
          lastName: 'User',
          active: true,
        },
      ],
    });
    await db.membership.createMany({
      data: [
        { userId: learner1, organizationId: 'default-academic', role: 'learner', active: true },
        { userId: learner2, organizationId: 'default-academic', role: 'learner', active: true },
      ],
    });

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        code: uid('OFF'),
        title: 'Offline M19 Edit Course',
        price: 0,
        authorId: adminId,
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    const session = await db.offlineSession.create({
      data: {
        id: uid('s1'),
        courseId: course.id,
        title: 'Session E1',
        status: 'SCHEDULED',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        capacity: 10,
        proctorUserId: adminId,
        qrSecret: uid('qr'),
      },
    });
    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learner1, learner2],
        policy: 'AUTO_ENROLL',
        createdById: adminId,
      },
    });
    const enr1 = await db.enrollment.create({
      data: { id: uid('enr1'), userId: learner1, courseId: course.id, status: 'ACTIVE' },
    });
    await db.enrollmentSource.create({
      data: {
        id: uid('src1'),
        enrollmentId: enr1.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
        status: 'ACTIVE',
      },
    });
    const att1 = await db.offlineAttendance.create({
      data: { id: uid('att1'), sessionId: session.id, userId: learner1, status: 'REGISTERED' },
    });

    const proposedPayload = {
      targetType: 'INDIVIDUAL',
      userIds: [learner2],
      policy: 'AUTO_ENROLL',
    };
    const prevRes = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      token,
    ).send({
      expectedRevision: 1,
      ...proposedPayload,
    });
    expect(prevRes.status).toBe(200);

    const opRes = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/edit`,
      token,
    ).send({
      expectedRevision: 1,
      proposedPayload,
      removalMode: 'REVOKE_ELIGIBLE',
      previewId: prevRes.body.previewId,
      previewHash: prevRes.body.previewHash,
      offlineSeatConsent: true,
      idempotencyKey: uid('idem-edit'),
    });
    expect(opRes.status).toBe(201);
    const operationId = opRes.body.id;

    await db.offlineAttendance.update({ where: { id: att1.id }, data: { status: 'CANCELLED' } });
    await new Promise((r) => setTimeout(r, 25));
    await db.offlineAttendance.update({ where: { id: att1.id }, data: { status: 'REGISTERED' } });

    await worker.tick();

    const opPaused = await apiGet(`/admin/assignment-operations/${operationId}`, token);
    expect(opPaused.status).toBe(200);
    expect(opPaused.body.status).toBe('NEEDS_REVIEW');
    expect(opPaused.body.failureCode).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    const remRes = await apiGet(
      `/admin/assignment-operations/${operationId}/remaining-preview`,
      token,
    );
    expect(remRes.status).toBe(200);
    expect(remRes.body.requiresRenewedOfflineConsent).toBe(true);

    const badRetry = await apiPost(
      `/admin/assignment-operations/${operationId}/retry`,
      token,
    ).send({
      remainingPreviewHash: remRes.body.remainingPreviewHash,
      renewedOfflineSeatConsent: false,
    });
    expect(badRetry.status).toBe(400);
    expect(badRetry.body.code).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    const retryRes = await apiPost(
      `/admin/assignment-operations/${operationId}/retry`,
      token,
    ).send({
      remainingPreviewHash: remRes.body.remainingPreviewHash,
      renewedOfflineSeatConsent: true,
    });
    expect(retryRes.status).toBe(200);

    await worker.tick();

    const opFinal = await apiGet(`/admin/assignment-operations/${operationId}`, token);
    expect(opFinal.status).toBe(200);
    expect(opFinal.body.status).toBe('COMPLETED');
    expect((await db.offlineAttendance.findUnique({ where: { id: att1.id } }))?.status).toBe('CANCELLED');
    expect(apiPatch).toBeDefined();
  });

  it('fails closed on legacy or missing offline seat consent and requires renewed confirmation', async () => {
    const adminId = uid('admin');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('SYS'),
        nameI18n: { en: 'SysAdmin', vi: 'SysAdmin', 'zh-TW': 'SysAdmin' },
        level: 1,
        permissions: {
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
        isSystemAdmin: true,
      },
    });
    await db.user.create({
      data: {
        id: adminId,
        username: uid('admin'),
        email: `${uid('admin')}@example.com`,
        password: 'hash',
        firstName: 'Sys',
        lastName: 'Admin',
        role: 'admin',
        active: true,
        canAccessConsole: true,
      },
    });
    await db.userRole.create({ data: { userId: adminId, roleId } });
    await db.membership.create({
      data: { userId: adminId, organizationId: 'default-academic', role: 'admin', active: true },
    });
    const adminSessionId = uid('sess');
    await db.authSession.create({
      data: {
        id: adminSessionId,
        userId: adminId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({ sub: adminId, jti: adminSessionId, role: 'admin' });

    const learnerId = uid('learner');
    await db.user.create({
      data: {
        id: learnerId,
        username: uid('learner'),
        email: `${uid('learner')}@example.com`,
        password: 'hash',
        firstName: 'Learner',
        lastName: 'Legacy',
        active: true,
      },
    });
    await db.membership.create({
      data: { userId: learnerId, organizationId: 'default-academic', role: 'learner', active: true },
    });

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        code: uid('OFF'),
        title: 'Offline M19 Legacy Course',
        price: 0,
        authorId: adminId,
        deliveryMode: 'OFFLINE',
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    const session = await db.offlineSession.create({
      data: {
        id: uid('s1'),
        courseId: course.id,
        title: 'Session Legacy',
        status: 'SCHEDULED',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        capacity: 10,
        proctorUserId: adminId,
        qrSecret: uid('qr'),
      },
    });
    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        createdById: adminId,
      },
    });
    const enrollment = await db.enrollment.create({
      data: { id: uid('enr'), userId: learnerId, courseId: course.id, status: 'ACTIVE' },
    });
    await db.enrollmentSource.create({
      data: {
        id: uid('src'),
        enrollmentId: enrollment.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
        status: 'ACTIVE',
      },
    });
    const att = await db.offlineAttendance.create({
      data: { id: uid('att'), sessionId: session.id, userId: learnerId, status: 'REGISTERED' },
    });

    const prevRes = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      token,
    ).send({ expectedRevision: 1 });
    expect(prevRes.status).toBe(200);

    const opRes = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/delete`,
      token,
    ).send({
      expectedRevision: 1,
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      previewId: prevRes.body.previewId,
      previewHash: prevRes.body.previewHash,
      offlineSeatConsent: true,
      idempotencyKey: uid('idem-legacy'),
    });
    expect(opRes.status).toBe(201);
    const operationId = opRes.body.id;

    await db.assignmentOperation.update({
      where: { id: operationId },
      data: {
        consentedOfflineSeats: [
          {
            userId: learnerId,
            courseId: course.id,
            sessionIds: [session.id],
          },
        ],
      },
    });

    await worker.tick();

    const opPaused = await apiGet(`/admin/assignment-operations/${operationId}`, token);
    expect(opPaused.status).toBe(200);
    expect(opPaused.body.status).toBe('NEEDS_REVIEW');
    expect(opPaused.body.failureCode).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');
    expect((await db.offlineAttendance.findUnique({ where: { id: att.id } }))?.status).toBe('REGISTERED');

    const remRes = await apiGet(
      `/admin/assignment-operations/${operationId}/remaining-preview`,
      token,
    );
    expect(remRes.status).toBe(200);
    expect(remRes.body.requiresRenewedOfflineConsent).toBe(true);

    const retryRes = await apiPost(
      `/admin/assignment-operations/${operationId}/retry`,
      token,
    ).send({
      remainingPreviewHash: remRes.body.remainingPreviewHash,
      renewedOfflineSeatConsent: true,
    });
    expect(retryRes.status).toBe(200);

    await worker.tick();

    const opFinal = await apiGet(`/admin/assignment-operations/${operationId}`, token);
    expect(opFinal.status).toBe(200);
    expect(opFinal.body.status).toBe('COMPLETED');
    expect((await db.offlineAttendance.findUnique({ where: { id: att.id } }))?.status).toBe('CANCELLED');
  });
});
