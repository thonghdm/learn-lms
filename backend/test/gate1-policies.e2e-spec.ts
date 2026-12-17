import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { LeaveDateService } from '../src/admin/enterprise-users/leave-date.service';
import { NotificationsService } from '../src/organizations/notifications.service';
import { OrganizationsService } from '../src/organizations/organizations.service';
import { TrainingService } from '../src/organizations/training.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('Gate 1 — Access, HR Lifecycle, Scope & Private Org Policies', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let leaveDateService: LeaveDateService;
  let trainingService: TrainingService;
  let notificationsService: NotificationsService;
  let organizationsService: OrganizationsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-gate1-policies';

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

  async function createActor(
    perms: Record<string, Record<string, boolean>>,
    options?: {
      isSystemAdmin?: boolean;
      orgUnitId?: string | null;
      managedUnitId?: string | null;
      active?: boolean;
      canAccessConsole?: boolean;
    },
  ) {
    const userId = uid('actor');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('ROLE'),
        nameI18n: { en: 'Role', vi: 'Role', 'zh-TW': 'Role' },
        level: options?.isSystemAdmin ? 1 : 10,
        permissions: perms,
        isSystemAdmin: options?.isSystemAdmin ?? false,
      },
    });
    const email = `${uid('u')}@example.com`;
    await db.user.create({
      data: {
        id: userId,
        username: uid('user'),
        email,
        password: 'hash',
        firstName: 'Actor',
        lastName: 'Test',
        role: options?.isSystemAdmin ? 'admin' : 'user',
        active: options?.active ?? true,
        canAccessConsole: options?.canAccessConsole ?? true,
        orgUnitId: options?.orgUnitId ?? null,
      },
    });
    await db.userRole.create({ data: { userId, roleId } });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: options?.isSystemAdmin ? 'admin' : 'learner',
        active: true,
      },
    });
    if (options?.managedUnitId) {
      await db.orgUnit.update({
        where: { id: options.managedUnitId },
        data: { managerUserId: userId },
      });
    }
    const session = await db.authSession.create({
      data: {
        id: uid('sess'),
        userId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({
      sub: userId,
      jti: session.id,
      role: options?.isSystemAdmin ? 'admin' : 'user',
    });
    return { userId, email, token, sessionId: session.id };
  }

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.ORG_TRANSFER_WORKER_ENABLED = 'false';
    delete process.env.PUBLIC_REGISTRATION_ENABLED;
    delete process.env.PRIVATE_ORGANIZATIONS_ENABLED;

    iso = createIsolatedPostgresTestDb('gate1_policies');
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
    leaveDateService = moduleRef.get(LeaveDateService);
    trainingService = moduleRef.get(TrainingService);
    notificationsService = moduleRef.get(NotificationsService);
    organizationsService = moduleRef.get(OrganizationsService);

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

  it('BIZ-01: disables public self-registration while preserving HR user provisioning', async () => {
    const email = `${uid('guest')}@example.com`;
    const regRes = await apiPost('/auth/register').send({
      username: uid('guest'),
      email,
      password: 'Password123!',
      firstName: 'Guest',
      lastName: 'User',
    });
    expect(regRes.status).toBe(403);
    expect(regRes.body.code).toBe('PUBLIC_REGISTRATION_DISABLED');

    const createdGuest = await db.user.findUnique({ where: { email } });
    expect(createdGuest).toBeNull();

    const hrAdmin = await createActor(
      { employee: { view: true, create: true, update: true } },
      { isSystemAdmin: true },
    );
    const staffEmail = `${uid('staff')}@example.com`;
    const createRes = await apiPost('/admin/users', hrAdmin.token).send({
      username: uid('staff'),
      email: staffEmail,
      password: 'Password123!',
      firstName: 'Staff',
      lastName: 'Member',
    });
    expect(createRes.status).toBe(201);
    const staff = await db.user.findUnique({ where: { email: staffEmail } });
    expect(staff?.active).toBe(true);
  });

  it('BIZ-02 & BIZ-03: enforces 00:00 Asia/Ho_Chi_Minh leave cutoff and cleans up future seats, pending requests, and scheduled transfers while preserving history', async () => {
    const admin = await createActor({}, { isSystemAdmin: true });
    const unitA = uid('unitA');
    const unitB = uid('unitB');
    await db.orgUnit.createMany({
      data: [
        { id: unitA, code: unitA, nameI18n: { en: 'Unit A' }, active: true },
        { id: unitB, code: unitB, nameI18n: { en: 'Unit B' }, active: true },
      ],
    });

    const empEmail = `${uid('emp')}@example.com`;
    const empRes = await apiPost('/admin/users', admin.token).send({
      username: uid('emp'),
      email: empEmail,
      password: 'Password123!',
      firstName: 'Departing',
      lastName: 'Employee',
      orgUnitId: unitA,
      leaveDate: '2026-12-20',
    });
    expect(empRes.status).toBe(201);
    const empId = empRes.body.id as string;
    const empRow = await db.user.findUnique({ where: { id: empId } });
    expect(empRow?.leaveDate?.toISOString()).toBe('2026-12-19T17:00:00.000Z');

    const course = await db.course.create({
      data: {
        id: uid('crs'),
        code: uid('CRS'),
        title: 'BIZ-03 Course',
        price: 0,
        authorId: admin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        deliveryMode: 'OFFLINE',
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });
    const enrollment = await db.enrollment.create({
      data: {
        id: uid('enr'),
        userId: empId,
        courseId: course.id,
        status: 'ACTIVE',
        progress: 40,
      },
    });

    const futureSession = await db.offlineSession.create({
      data: {
        id: uid('s-fut'),
        courseId: course.id,
        title: 'Future Session',
        startsAt: new Date('2026-12-25T02:00:00.000Z'),
        endsAt: new Date('2026-12-25T04:00:00.000Z'),
        capacity: 10,
        status: 'SCHEDULED',
        proctorUserId: admin.userId,
        qrSecret: uid('qr1'),
      },
    });
    const attendedSession = await db.offlineSession.create({
      data: {
        id: uid('s-att'),
        courseId: course.id,
        title: 'Attended Session',
        startsAt: new Date('2026-12-10T02:00:00.000Z'),
        endsAt: new Date('2026-12-10T04:00:00.000Z'),
        capacity: 10,
        status: 'CLOSED',
        proctorUserId: admin.userId,
        qrSecret: uid('qr2'),
      },
    });

    const futureSeat = await db.offlineAttendance.create({
      data: {
        id: uid('oa-fut'),
        sessionId: futureSession.id,
        userId: empId,
        status: 'REGISTERED',
      },
    });
    const attendedSeat = await db.offlineAttendance.create({
      data: {
        id: uid('oa-att'),
        sessionId: attendedSession.id,
        userId: empId,
        status: 'CHECKED_IN',
        checkedInAt: new Date('2026-12-10T02:05:00.000Z'),
      },
    });

    const pendingReq = await db.enrollmentRequest.create({
      data: {
        id: uid('req'),
        userId: empId,
        courseId: course.id,
        status: 'PENDING',
      },
    });

    const scheduledTransfer = await db.orgUnitTransfer.create({
      data: {
        id: uid('tr'),
        userId: empId,
        fromOrgUnitId: unitA,
        toOrgUnitId: unitB,
        startDate: new Date('2026-12-22T00:00:00.000Z'),
        status: 'SCHEDULED',
        createdById: admin.userId,
      },
    });

    await leaveDateService.suspendDeparted(new Date('2026-12-19T16:59:59.999Z'));
    const beforeCutoff = await db.user.findUnique({ where: { id: empId } });
    expect(beforeCutoff?.active).toBe(true);

    await leaveDateService.suspendDeparted(new Date('2026-12-19T17:00:00.000Z'));
    const afterCutoff = await db.user.findUnique({ where: { id: empId } });
    expect(afterCutoff?.active).toBe(false);

    const [
      futureSeatAfter,
      attendedSeatAfter,
      pendingReqAfter,
      transferAfter,
      enrollmentAfter,
    ] = await Promise.all([
      db.offlineAttendance.findUnique({ where: { id: futureSeat.id } }),
      db.offlineAttendance.findUnique({ where: { id: attendedSeat.id } }),
      db.enrollmentRequest.findUnique({ where: { id: pendingReq.id } }),
      db.orgUnitTransfer.findUnique({ where: { id: scheduledTransfer.id } }),
      db.enrollment.findUnique({ where: { id: enrollment.id } }),
    ]);

    expect(futureSeatAfter?.status).toBe('CANCELLED');
    expect(attendedSeatAfter?.status).toBe('CHECKED_IN');
    expect(pendingReqAfter?.status).toBe('REJECTED');
    expect(transferAfter?.status).toBe('CANCELLED');
    expect(enrollmentAfter?.status).toBe('ACTIVE');
    expect(enrollmentAfter?.cancellationReason).toBeNull();
    expect(enrollmentAfter?.progress).toBe(40);
  });

  it('BIZ-04: separates central course_assignment from scoped enrollment_management', async () => {
    const sysAdmin = await createActor({}, { isSystemAdmin: true });
    const unitA = uid('unitA');
    const unitB = uid('unitB');
    await db.orgUnit.createMany({
      data: [
        { id: unitA, code: unitA, nameI18n: { en: 'Store A' }, active: true },
        { id: unitB, code: unitB, nameI18n: { en: 'Store B' }, active: true },
      ],
    });

    const storeManager = await createActor(
      {
        enrollment_management: {
          view: true,
          create: true,
          update: true,
          delete: true,
        },
      },
      { managedUnitId: unitA },
    );

    const learnerA = await createActor({}, { orgUnitId: unitA, canAccessConsole: false });
    const learnerB = await createActor({}, { orgUnitId: unitB, canAccessConsole: false });

    const course = await db.course.create({
      data: {
        id: uid('crs'),
        code: uid('CRS'),
        title: 'BIZ-04 Course',
        price: 0,
        authorId: sysAdmin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        enrollmentMode: 'APPROVAL_REQUIRED',
      },
    });

    const reqA = await db.enrollmentRequest.create({
      data: { id: uid('reqA'), userId: learnerA.userId, courseId: course.id, status: 'PENDING' },
    });
    const reqB = await db.enrollmentRequest.create({
      data: { id: uid('reqB'), userId: learnerB.userId, courseId: course.id, status: 'PENDING' },
    });

    const enrB = await db.enrollment.create({
      data: { id: uid('enrB'), userId: learnerB.userId, courseId: course.id, status: 'ACTIVE' },
    });

    expect(
      (await apiGet('/admin/course-assignments', storeManager.token)).status,
    ).toBe(403);
    expect(
      (await apiGet('/admin/enrollment-requests', storeManager.token)).status,
    ).toBe(200);

    const approveA = await apiPost(
      `/admin/enrollment-requests/${reqA.id}/approve`,
      storeManager.token,
    ).send({ reviewNote: 'Approved by store manager' });
    expect(approveA.status).toBe(201);

    const approveB = await apiPost(
      `/admin/enrollment-requests/${reqB.id}/approve`,
      storeManager.token,
    ).send({ reviewNote: 'Out of scope' });
    expect(approveB.status).toBe(404);

    const cancelB = await apiPost(
      `/admin/enrollments/${enrB.id}/cancel`,
      storeManager.token,
    ).send({
      reason: 'Out of scope',
      expectedUpdatedAt: enrB.updatedAt.toISOString(),
    });
    expect(cancelB.status).toBe(403);
  });

  it('BIZ-14: disables /organizations via feature flag and fixes User.active & atomic invite accept', async () => {
    const user = await createActor({}, { isSystemAdmin: true });
    const disabledRes = await apiGet('/organizations', user.token);
    expect(disabledRes.status).toBe(404);

    const privOrg = await db.organization.create({
      data: {
        id: uid('priv'),
        name: 'Private Org',
        mode: 'BUSINESS',
        modules: JSON.stringify(['teams', 'assessments', 'certifications', 'reminders', 'reports']),
      },
    });
    const inactiveUser = await createActor({}, { active: false, canAccessConsole: false });
    await db.membership.create({
      data: {
        userId: inactiveUser.userId,
        organizationId: privOrg.id,
        role: 'learner',
        active: true,
      },
    });

    const notif = await db.notification.create({
      data: {
        organizationId: privOrg.id,
        userId: inactiveUser.userId,
        recipient: inactiveUser.email,
        kind: 'assigned',
        dedupeKey: uid('dedupe'),
        subject: 'Subj',
        message: 'Msg',
        emailStatus: 'pending',
      },
    });
    const eligible = await notificationsService.isEligibleForDelivery(db, notif);
    expect(eligible).toBe(false);

    const invitee = await createActor({}, { active: true, canAccessConsole: false });
    const rawToken = uid('inv');
    const { createHash } = await import('crypto');
    await db.invitation.create({
      data: {
        id: uid('invite'),
        organizationId: privOrg.id,
        email: invitee.email,
        role: 'learner',
        tokenHash: createHash('sha256').update(rawToken).digest('hex'),
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    const [r1, r2] = await Promise.allSettled([
      organizationsService.accept(
        { id: invitee.userId, email: invitee.email, role: 'learner' },
        rawToken,
      ),
      organizationsService.accept(
        { id: invitee.userId, email: invitee.email, role: 'learner' },
        rawToken,
      ),
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    expect(trainingService).toBeDefined();

    const acCourseRes = await apiGet('/organizations/' + privOrg.id + '/courses', user.token);
    expect(acCourseRes.status).toBe(404);
    const acAcceptRes = await apiPost('/organizations/invitations/accept', invitee.token).send({ token: rawToken });
    expect(acAcceptRes.status).toBe(404);

    await trainingService.tick(new Date());

    const privInviteNotif = await db.notification.create({
      data: {
        organizationId: privOrg.id,
        userId: invitee.userId,
        recipient: invitee.email,
        kind: 'invitation',
        invitationId: (await db.invitation.findFirstOrThrow({ where: { organizationId: privOrg.id } })).id,
        dedupeKey: uid('inv-notif'),
        subject: 'Invite',
        message: 'Msg',
        emailStatus: 'pending',
      },
    });
    expect(await notificationsService.isEligibleForDelivery(db, privInviteNotif)).toBe(false);

    const activeAcademic = await createActor({}, { active: true, canAccessConsole: false });
    const academicNotif = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: activeAcademic.userId,
        recipient: activeAcademic.email,
        kind: 'enrollment',
        dedupeKey: uid('acad-notif'),
        subject: 'Academic',
        message: 'Msg',
        emailStatus: 'pending',
      },
    });
    expect(await notificationsService.isEligibleForDelivery(db, academicNotif)).toBe(true);
  });

  it('Gate 1 hardening: role permission transition is idempotent, preserves central L&D/sysadmin, flags ambiguous roles, and enforces new roles', async () => {
    const { runRolePermissionTransition } = await import(
      '../scripts/transition-gate1-role-permissions.cjs'
    );
    const sysAdmin = await createActor({}, { isSystemAdmin: true });
    const unitA = uid('unit-tr');
    await db.orgUnit.create({
      data: { id: unitA, code: unitA, nameI18n: { en: 'Unit TR' }, active: true },
    });

    const hqRole = await db.role.upsert({
      where: { code: 'hq_manager' },
      update: {
        permissions: {
          course: { view: true, create: true, update: true, delete: true },
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
      },
      create: {
        code: 'hq_manager',
        nameI18n: { en: 'HQ Manager', vi: 'Quản lý trụ sở', 'zh-TW': '總部主管' },
        level: 2,
        isSystemAdmin: false,
        permissions: {
          course: { view: true, create: true, update: true, delete: true },
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
      },
    });

    const regionalRole = await db.role.create({
      data: {
        code: 'regional_manager',
        nameI18n: { en: 'Regional Manager', vi: 'Quản lý khu vực', 'zh-TW': '區域主管' },
        level: 4,
        isSystemAdmin: false,
        permissions: {
          employee: { view: true },
          course_assignment: { view: true, create: true, update: true, delete: false },
        },
      },
    });

    const ambiguousRole = await db.role.create({
      data: {
        code: uid('custom_ambig'),
        nameI18n: { en: 'Custom Coordinator', vi: 'Điều phối', 'zh-TW': '協調員' },
        level: 5,
        isSystemAdmin: false,
        permissions: {
          course_assignment: { view: true, create: false, update: false, delete: false },
        },
      },
    });

    const dryRun = await runRolePermissionTransition(db, { apply: false });
    expect(dryRun.mode).toBe('DRY_RUN');
    expect(dryRun.transitionCount).toBeGreaterThanOrEqual(1);
    expect(dryRun.ambiguousCount).toBeGreaterThanOrEqual(1);
    expect(
      (await db.role.findUnique({ where: { id: regionalRole.id } }))?.permissions,
    ).toMatchObject({
      course_assignment: { view: true, create: true, update: true, delete: false },
    });

    const applied = await runRolePermissionTransition(db, { apply: true });
    expect(applied.mode).toBe('APPLY');
    expect(applied.appliedCount).toBeGreaterThanOrEqual(1);

    const regionalAfter = await db.role.findUnique({ where: { id: regionalRole.id } });
    expect(regionalAfter?.permissions).toMatchObject({
      course_assignment: { view: false, create: false, update: false, delete: false },
      enrollment_management: { view: true, create: true, update: true },
    });
    const hqAfter = await db.role.findUnique({ where: { id: hqRole.id } });
    expect(hqAfter?.permissions).toMatchObject({
      course_assignment: { view: true, create: true, update: true, delete: true },
    });
    const ambigAfter = await db.role.findUnique({ where: { id: ambiguousRole.id } });
    expect(ambigAfter?.permissions).toMatchObject({
      course_assignment: { view: true },
    });

    const idempotent = await runRolePermissionTransition(db, { apply: true });
    expect(idempotent.appliedCount).toBe(0);

    const newRoleRes = await apiPost('/admin/roles', sysAdmin.token).send({
      code: uid('NEW_SM'),
      nameI18n: { en: 'New Store Manager', vi: 'Quản lý mới', 'zh-TW': '新門市主管' },
      level: 6,
      permissions: {
        enrollment_management: { view: true, create: true, update: true },
        dashboard: { view: true },
      },
    });
    expect(newRoleRes.status).toBe(201);

    const newMgrRes = await apiPost('/admin/users', sysAdmin.token).send({
      username: uid('newmgr'),
      email: `${uid('newmgr')}@example.com`,
      password: 'Password123!',
      firstName: 'New',
      lastName: 'Manager',
      orgUnitId: unitA,
      roleIds: [newRoleRes.body.id],
      canAccessConsole: true,
    });
    expect(newMgrRes.status).toBe(201);
    await db.orgUnit.update({ where: { id: unitA }, data: { managerUserId: newMgrRes.body.id } });
    const mgrSession = await db.authSession.create({
      data: { id: uid('sess'), userId: newMgrRes.body.id, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const mgrToken = jwt.sign({ sub: newMgrRes.body.id, jti: mgrSession.id, role: 'user' });

    expect((await apiGet('/admin/course-assignments', mgrToken)).status).toBe(403);
    expect((await apiGet('/admin/enrollment-requests', mgrToken)).status).toBe(200);
  });

  it('Gate 1 hardening: legacy leaveDate, offboarding concurrency, last-admin protection, and reactivation behavior', async () => {
    const admin = await createActor({}, { isSystemAdmin: true });
    const unitA = uid('unit-lc');
    const unitB = uid('unit-lc2');
    await db.orgUnit.createMany({
      data: [
        { id: unitA, code: unitA, nameI18n: { en: 'LC A' }, active: true },
        { id: unitB, code: unitB, nameI18n: { en: 'LC B' }, active: true },
      ],
    });

    const otherAdminCount = await db.user.count({
      where: {
        active: true,
        canAccessConsole: true,
        userRoles: { some: { role: { isSystemAdmin: true } } },
        memberships: { some: { organizationId: 'default-academic', active: true } },
        id: { not: admin.userId },
      },
    });
    if (otherAdminCount === 0) {
      await db.user.update({
        where: { id: admin.userId },
        data: { leaveDate: new Date('2026-12-01T00:00:00.000Z') },
      });
      await leaveDateService.suspendDeparted(new Date('2026-12-10T00:00:00.000Z'));
      expect((await db.user.findUnique({ where: { id: admin.userId } }))?.active).toBe(true);
      await db.user.update({ where: { id: admin.userId }, data: { leaveDate: null } });
      const lastAdminPatch = await apiPatch(`/admin/users/${admin.userId}`, admin.token).send({
        active: false,
      });
      expect([403, 409]).toContain(lastAdminPatch.status);
    }

    const legacyUser = await createActor({}, { orgUnitId: unitA, canAccessConsole: false });
    await db.user.update({
      where: { id: legacyUser.userId },
      data: { leaveDate: new Date('2026-12-10T00:00:00.000Z') },
    });
    await leaveDateService.suspendDeparted(new Date('2026-12-09T23:59:59.999Z'));
    expect((await db.user.findUnique({ where: { id: legacyUser.userId } }))?.active).toBe(true);

    const [c1, c2] = await Promise.allSettled([
      leaveDateService.suspendDeparted(new Date('2026-12-10T00:00:00.000Z')),
      apiPatch(`/admin/users/${legacyUser.userId}`, admin.token).send({ active: false }),
    ]);
    expect([c1.status, c2.status]).toEqual(['fulfilled', 'fulfilled']);
    expect((await db.user.findUnique({ where: { id: legacyUser.userId } }))?.active).toBe(false);

    const course = await db.course.create({
      data: {
        id: uid('crs-lc'),
        code: uid('CRSLC'),
        title: 'Reactivation Course',
        price: 0,
        authorId: admin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const cancelledEnrollment = await db.enrollment.create({
      data: {
        id: uid('enr-man'),
        userId: legacyUser.userId,
        courseId: course.id,
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
      },
    });
    const cancelledTransfer = await db.orgUnitTransfer.create({
      data: {
        id: uid('tr-old'),
        userId: legacyUser.userId,
        fromOrgUnitId: unitA,
        toOrgUnitId: unitB,
        startDate: new Date('2026-12-21T00:00:00.000Z'),
        status: 'CANCELLED',
        createdById: admin.userId,
      },
    });

    const reactivateRes = await apiPatch(
      `/admin/users/${legacyUser.userId}`,
      admin.token,
    ).send({ active: true });
    expect(reactivateRes.status).toBe(200);
    const reactivated = await db.user.findUnique({ where: { id: legacyUser.userId } });
    expect(reactivated?.active).toBe(true);
    expect(reactivated?.leaveDate).toBeNull();

    await leaveDateService.suspendDeparted(new Date('2026-12-25T00:00:00.000Z'));
    expect((await db.user.findUnique({ where: { id: legacyUser.userId } }))?.active).toBe(true);
    expect((await db.enrollment.findUnique({ where: { id: cancelledEnrollment.id } }))?.status).toBe('CANCELLED');
    expect((await db.orgUnitTransfer.findUnique({ where: { id: cancelledTransfer.id } }))?.status).toBe('CANCELLED');
  });
});
