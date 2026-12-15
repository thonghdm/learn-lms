import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { EnterpriseUsersService } from '../src/admin/enterprise-users/enterprise-users.service';
import { RolesService } from '../src/admin/roles/roles.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-14 RBAC, privilege escalation, canonical admin & concurrency (PostgreSQL)', () => {
  let app: INestApplication;
  let testDb: IsolatedPostgresTestDb;
  let jwt: JwtService;
  let base: string;
  let usersService: EnterpriseUsersService;
  let rolesService: RolesService;
  let passwordHash: string;

  const internalKey =
    process.env.INTERNAL_API_KEY ||
    'fl14-test-internal-api-key-0123456789abcdef';

  const req = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
    includeKey = true,
  ) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        ...(includeKey ? { 'x-internal-api-key': internalKey } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json, text };
  };

  const makeUser = async (
    username: string,
    roleCodes: string[],
    opts: {
      legacyRole?: string;
      canAccessConsole?: boolean;
      active?: boolean;
      orgUnitId?: string | null;
      academicMember?: boolean;
    } = {},
  ) => {
    const roles = await testDb.db.role.findMany({
      where: { code: { in: roleCodes } },
    });
    return testDb.db.user.create({
      data: {
        username,
        email: `${username}@fl14.invalid`,
        password: passwordHash,
        role: opts.legacyRole ?? 'student',
        canAccessConsole: opts.canAccessConsole ?? true,
        active: opts.active ?? true,
        orgUnitId: opts.orgUnitId ?? undefined,
        userRoles: {
          create: roles.map((r) => ({ roleId: r.id })),
        },
        ...(opts.academicMember !== false
          ? {
              memberships: {
                create: {
                  organizationId: 'default-academic',
                  role: opts.legacyRole === 'admin' ? 'admin' : 'learner',
                  active: true,
                },
              },
            }
          : {}),
      },
    });
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.INTERNAL_API_KEY = internalKey;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';

    testDb = createIsolatedPostgresTestDb('fl14_security');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(testDb.db)
      .compile();

    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0, '127.0.0.1');
    base = await app.getUrl();
    jwt = new JwtService({ secret: jwtConstants.secret });
    usersService = app.get(EnterpriseUsersService);
    rolesService = app.get(RolesService);
    passwordHash = await bcrypt.hash('Password123!', 4);
  }, 60000);

  afterAll(async () => {
    await app?.close();
    await testDb?.cleanup();
  });

  it('enforces InternalApiKeyGuard, D14-01 global employee scope, D14-02 delegation & D14-04 canonical admin', async () => {
    const sysAdmin = await makeUser('fl14-sysadmin', ['system_admin'], {
      legacyRole: 'admin',
    });
    const sysToken = await signSessionToken(testDb.db, jwt, {
      sub: sysAdmin.id,
    });

    const missingKeyRes = await req(
      'GET',
      '/admin/users',
      sysToken,
      undefined,
      false,
    );
    expect(missingKeyRes.status).toBe(403);

    const legacyFakeAdmin = await makeUser('fl14-legacy-fake', ['employee'], {
      legacyRole: 'admin',
      canAccessConsole: true,
    });
    const fakeToken = await signSessionToken(testDb.db, jwt, {
      sub: legacyFakeAdmin.id,
    });
    expect((await req('GET', '/admin/users', fakeToken)).status).toBe(403);
    expect((await req('GET', '/admin/roles', fakeToken)).status).toBe(403);
    expect((await req('GET', '/admin/email-logs', fakeToken)).status).toBe(403);
    expect(
      (await req('GET', '/admin/certificates/templates', fakeToken)).status,
    ).toBe(403);

    const draftCourse = await testDb.db.course.create({
      data: {
        title: 'FL14 Draft Course',
        price: 0,
        organizationId: 'default-academic',
        status: 'DRAFT',
        isPublic: false,
        authorId: sysAdmin.id,
      },
    });
    expect(
      (await req('GET', `/courses/${draftCourse.id}`, fakeToken)).status,
    ).toBe(404);

    const unitA = await testDb.db.orgUnit.create({
      data: {
        code: 'FL14-UNIT-A',
        nameI18n: { vi: 'Unit A', en: 'Unit A', 'zh-TW': 'Unit A' },
      },
    });
    const empInA = await makeUser('fl14-emp-a', ['employee'], {
      canAccessConsole: false,
      orgUnitId: unitA.id,
    });

    const hrDelegatorRole = await testDb.db.role.create({
      data: {
        code: 'fl14_hr_delegator',
        nameI18n: { vi: 'HR Del', en: 'HR Del', 'zh-TW': 'HR Del' },
        level: 3,
        permissions: {
          employee: { view: true, create: true, update: true, delete: true },
          role: { view: true, create: true, update: true, delete: true },
        },
      },
    });
    const hrActor = await makeUser('fl14-hr-actor', ['fl14_hr_delegator']);
    const hrToken = await signSessionToken(testDb.db, jwt, {
      sub: hrActor.id,
    });

    const listRes = await req('GET', '/admin/users', hrToken);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toContain('no-store');
    expect(
      (listRes.body as any[]).some((u) => u.id === empInA.id),
    ).toBe(true);

    const detailRes = await req('GET', `/admin/users/${empInA.id}`, hrToken);
    expect(detailRes.status).toBe(200);
    expect(detailRes.headers.get('cache-control')).toContain('no-store');

    const exportRes = await req('GET', '/admin/users/export.csv', hrToken);
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get('cache-control')).toContain('no-store');
    expect(exportRes.text).toContain('fl14-emp-a');

    expect((await req('GET', '/admin/email-logs', hrToken)).status).toBe(403);
    expect((await req('GET', '/admin/announcements', hrToken)).status).toBe(403);
    expect(
      (await req('GET', '/admin/certificates/templates', hrToken)).status,
    ).toBe(403);

    expect(
      (
        await req('POST', '/admin/roles', hrToken, {
          code: 'fl14_bad_perm',
          nameI18n: { en: 'Bad' },
          level: 8,
          permissions: { site_settings: { update: true } },
        })
      ).status,
    ).toBe(403);

    const highPermLowLevelRole = await testDb.db.role.create({
      data: {
        code: 'fl14_low_level_course',
        nameI18n: { en: 'Course Low' },
        level: 8,
        permissions: {
          employee: { view: true },
          course: { create: true },
        },
      },
    });
    const safeLowRole = await testDb.db.role.create({
      data: {
        code: 'fl14_safe_low',
        nameI18n: { en: 'Safe Low' },
        level: 8,
        permissions: { employee: { view: true } },
      },
    });

    expect(
      (
        await req('PATCH', `/admin/users/${empInA.id}`, hrToken, {
          roleIds: [highPermLowLevelRole.id],
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await req('POST', '/admin/users', hrToken, {
          username: 'fl14-bad-create',
          password: 'Password123!',
          roleIds: [highPermLowLevelRole.id],
        })
      ).status,
    ).toBe(403);

    const importRes = await req('POST', '/admin/users/import', hrToken, {
      rows: [
        {
          username: 'fl14-bad-import',
          password: 'Password123!',
          roleIds: [highPermLowLevelRole.id],
        },
        {
          username: 'fl14-good-import',
          password: 'Password123!',
          roleIds: [safeLowRole.id],
        },
      ],
    });
    expect(importRes.status).toBe(201);
    expect(importRes.body.created).toBe(1);
    expect(importRes.body.failed).toBe(1);

    const defaultEmployeeRole = await testDb.db.role.findUniqueOrThrow({
      where: { code: 'employee' },
    });
    await testDb.db.role.updateMany({
      where: { isDefault: true },
      data: { isDefault: false },
    });
    await testDb.db.role.update({
      where: { id: highPermLowLevelRole.id },
      data: { isDefault: true },
    });
    try {
      expect(
        (
          await req('POST', '/admin/users', hrToken, {
            username: 'fl14-implicit-default',
            password: 'Password123!',
          })
        ).status,
      ).toBe(403);
    } finally {
      await testDb.db.role.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
      await testDb.db.role.update({
        where: { id: defaultEmployeeRole.id },
        data: { isDefault: true },
      });
    }

    expect(
      (
        await req('PATCH', `/admin/users/${empInA.id}`, hrToken, {
          roleIds: [safeLowRole.id],
        })
      ).status,
    ).toBe(200);

    const peerHr = await makeUser('fl14-peer-hr', ['fl14_hr_delegator']);
    expect(
      (
        await req('PATCH', `/admin/users/${peerHr.id}`, hrToken, {
          jobTitle: 'Updated',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await req('PATCH', `/admin/users/${hrActor.id}`, hrToken, {
          canAccessConsole: false,
        })
      ).status,
    ).toBe(403);

    expect(
      (
        await req('PATCH', `/admin/roles/${hrDelegatorRole.id}`, hrToken, {
          nameI18n: { en: 'Self Edit' },
        })
      ).status,
    ).toBe(403);

    const allNonAdmin = await testDb.db.role.findMany({
      where: { isSystemAdmin: false },
      orderBy: { level: 'asc' },
    });
    expect(
      (
        await req('PATCH', '/admin/roles/reorder', hrToken, {
          orderedIds: allNonAdmin.map((r) => r.id),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await req('PATCH', `/admin/roles/${safeLowRole.id}/set-default`, hrToken, {})
      ).status,
    ).toBe(403);

    const privilegedTarget = await makeUser('fl14-priv-target', [
      'fl14_low_level_course',
    ]);
    expect(
      (
        await req('PATCH', `/admin/users/${privilegedTarget.id}`, hrToken, {
          password: 'NewPassword123!',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await req('PATCH', `/admin/users/${privilegedTarget.id}`, hrToken, {
          email: 'hijack@fl14.invalid',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await req('PATCH', `/admin/users/${privilegedTarget.id}`, hrToken, {
          jobTitle: 'Coordinator',
        })
      ).status,
    ).toBe(200);
  });

  it('D14-03 atomic admin transfer revokes both sessions and blocks repeat transfer', async () => {
    const source = await makeUser('fl14-xfer-src', ['system_admin'], {
      legacyRole: 'admin',
    });
    const target = await makeUser('fl14-xfer-dst', ['employee'], {
      legacyRole: 'student',
      canAccessConsole: false,
    });
    const sourceToken = await signSessionToken(testDb.db, jwt, {
      sub: source.id,
    });
    const targetToken = await signSessionToken(testDb.db, jwt, {
      sub: target.id,
    });

    const xferRes = await req(
      'POST',
      `/admin/users/${target.id}/transfer-admin`,
      sourceToken,
      {},
    );
    expect(xferRes.status).toBe(201);
    expect(xferRes.body.reauthRequired).toBe(true);

    expect((await req('GET', '/admin/users', sourceToken)).status).toBe(401);
    expect((await req('GET', '/users/profile', targetToken)).status).toBe(401);

    const newSourceToken = await signSessionToken(testDb.db, jwt, {
      sub: source.id,
    });
    expect(
      (
        await req(
          'POST',
          `/admin/users/${target.id}/transfer-admin`,
          newSourceToken,
          {},
        )
      ).status,
    ).toBe(403);

    const audits = await testDb.db.auditLog.findMany({
      where: { action: 'ADMIN_TRANSFER', resourceId: target.id },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0].actorId).toBe(source.id);

    const targetMembership = await testDb.db.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: 'default-academic',
          userId: target.id,
        },
      },
    });
    expect(targetMembership.role).toBe('admin');

    const sourceMembership = await testDb.db.membership.findUniqueOrThrow({
      where: {
        organizationId_userId: {
          organizationId: 'default-academic',
          userId: source.id,
        },
      },
    });
    expect(sourceMembership.role).toBe('learner');
  });

  it('passes real overlapping PostgreSQL transaction concurrency checks (Cases A, B, C)', async () => {
    const admin1 = await makeUser('fl14-conc-a1', ['system_admin'], {
      legacyRole: 'admin',
    });
    const admin2 = await makeUser('fl14-conc-a2', ['system_admin'], {
      legacyRole: 'admin',
    });
    await testDb.db.user.updateMany({
      where: {
        id: { notIn: [admin1.id, admin2.id] },
        userRoles: { some: { role: { isSystemAdmin: true } } },
      },
      data: { active: false },
    });

    let releaseTx1!: () => void;
    const tx1Gate = new Promise<void>((resolve) => {
      releaseTx1 = resolve;
    });
    let tx1Locked!: () => void;
    const tx1HasLock = new Promise<void>((resolve) => {
      tx1Locked = resolve;
    });

    const tx1Promise = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      tx1Locked();
      await tx1Gate;
      await tx.user.update({
        where: { id: admin1.id },
        data: { active: false },
      });
    });

    await tx1HasLock;
    const tx2StartedAt = Date.now();
    const tx2Promise = usersService
      .update(admin2.id, admin2.id, { active: false })
      .then(
        () => ({ ok: true, elapsed: Date.now() - tx2StartedAt }),
        (err) => ({
          ok: false,
          status: err?.getStatus?.() ?? 500,
          elapsed: Date.now() - tx2StartedAt,
        }),
      );

    await new Promise((r) => setTimeout(r, 180));
    releaseTx1();
    await tx1Promise;
    const caseAResult = await tx2Promise;
    expect(caseAResult.ok).toBe(false);
    expect((caseAResult as any).status).toBe(409);
    expect(caseAResult.elapsed).toBeGreaterThanOrEqual(150);

    const remainingAdmins = await testDb.db.user.count({
      where: {
        active: true,
        canAccessConsole: true,
        userRoles: { some: { role: { isSystemAdmin: true } } },
        memberships: {
          some: { organizationId: 'default-academic', active: true },
        },
      },
    });
    expect(remainingAdmins).toBe(1);

    const targetB = await makeUser('fl14-conc-target', ['employee'], {
      canAccessConsole: false,
    });
    let releaseB!: () => void;
    const bGate = new Promise<void>((resolve) => {
      releaseB = resolve;
    });
    let bLocked!: () => void;
    const bHasLock = new Promise<void>((resolve) => {
      bLocked = resolve;
    });

    const bTx1 = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      bLocked();
      await bGate;
      await tx.user.update({
        where: { id: targetB.id },
        data: { active: false },
      });
    });

    await bHasLock;
    const bTx2Start = Date.now();
    const bTx2 = usersService.transferAdmin(admin2.id, targetB.id).then(
      () => ({ ok: true, elapsed: Date.now() - bTx2Start }),
      (err) => ({
        ok: false,
        status: err?.getStatus?.() ?? 500,
        elapsed: Date.now() - bTx2Start,
      }),
    );

    await new Promise((r) => setTimeout(r, 180));
    releaseB();
    await bTx1;
    const caseBResult = await bTx2;
    expect(caseBResult.ok).toBe(false);
    expect((caseBResult as any).status).toBe(400);
    expect(caseBResult.elapsed).toBeGreaterThanOrEqual(150);

    const admin2AfterB = await testDb.db.user.findUniqueOrThrow({
      where: { id: admin2.id },
      include: { userRoles: { include: { role: true } } },
    });
    expect(admin2AfterB.userRoles.some((l) => l.role.isSystemAdmin)).toBe(true);

    const actorRole = await testDb.db.role.create({
      data: {
        code: 'fl14_conc_role_mgr',
        nameI18n: { en: 'Conc Role Mgr' },
        level: 3,
        permissions: { role: { view: true, update: true } },
      },
    });
    const targetRole = await testDb.db.role.create({
      data: {
        code: 'fl14_conc_target_role',
        nameI18n: { en: 'Conc Target Role' },
        level: 8,
        permissions: {},
      },
    });
    const actorC = await makeUser('fl14-conc-c', ['fl14_conc_role_mgr']);

    let releaseC!: () => void;
    const cGate = new Promise<void>((resolve) => {
      releaseC = resolve;
    });
    let cLocked!: () => void;
    const cHasLock = new Promise<void>((resolve) => {
      cLocked = resolve;
    });

    const cTx1 = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      cLocked();
      await cGate;
      await tx.userRole.deleteMany({ where: { userId: actorC.id } });
    });

    await cHasLock;
    const cTx2Start = Date.now();
    const cTx2 = rolesService
      .update(actorC.id, targetRole.id, { permissions: { role: { view: true } } })
      .then(
        () => ({ ok: true, elapsed: Date.now() - cTx2Start }),
        (err) => ({
          ok: false,
          status: err?.getStatus?.() ?? 500,
          elapsed: Date.now() - cTx2Start,
        }),
      );

    await new Promise((r) => setTimeout(r, 180));
    releaseC();
    await cTx1;
    const caseCResult = await cTx2;
    expect(caseCResult.ok).toBe(false);
    expect((caseCResult as any).status).toBe(403);
    expect(caseCResult.elapsed).toBeGreaterThanOrEqual(150);

    await testDb.db.user.update({
      where: { id: admin1.id },
      data: { active: true },
    });
  });

  it('enforces live cross-flow authorization on existing JWTs (FL-03, FL-07, FL-13)', async () => {
    const unit = await testDb.db.orgUnit.create({
      data: {
        code: 'FL14-CF-UNIT',
        nameI18n: { vi: 'CF Unit', en: 'CF Unit', 'zh-TW': 'CF Unit' },
      },
    });
    const mgrRole = await testDb.db.role.create({
      data: {
        code: 'fl14_cf_mgr',
        nameI18n: { en: 'CF Mgr' },
        level: 4,
        permissions: {
          course_assignment: { view: true, update: true },
          course_homework: { view: true, review: true },
        },
      },
    });
    const mgr = await makeUser('fl14-cf-mgr', ['fl14_cf_mgr'], {
      orgUnitId: unit.id,
    });
    await testDb.db.orgUnit.update({
      where: { id: unit.id },
      data: { managerUserId: mgr.id },
    });
    const learner = await makeUser('fl14-cf-learner', ['employee'], {
      canAccessConsole: false,
      orgUnitId: unit.id,
    });
    const course = await testDb.db.course.create({
      data: {
        title: 'FL14 CrossFlow Course',
        price: 0,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        authorId: mgr.id,
        homeworkGraderIds: [mgr.id],
      },
    });
    const enrollReq = await testDb.db.enrollmentRequest.create({
      data: {
        courseId: course.id,
        userId: learner.id,
        status: 'PENDING',
      },
    });
    await testDb.db.homeworkAssignment.create({
      data: {
        courseId: course.id,
        title: 'HW 1',
        prompt: 'Submit work',
        graderIds: [mgr.id],
      },
    });

    const mgrToken = await signSessionToken(testDb.db, jwt, { sub: mgr.id });
    expect(
      (
        await req(
          'GET',
          `/admin/courses/${course.id}/homework/submissions`,
          mgrToken,
        )
      ).status,
    ).toBe(200);

    await testDb.db.orgUnit.update({
      where: { id: unit.id },
      data: { managerUserId: null },
    });

    const approveAfter = await req(
      'POST',
      `/admin/enrollment-requests/${enrollReq.id}/approve`,
      mgrToken,
      {},
    );
    expect([403, 404]).toContain(approveAfter.status);

    const hwAfter = await req(
      'GET',
      `/admin/courses/${course.id}/homework/submissions`,
      mgrToken,
    );
    expect(hwAfter.status).toBe(403);

    const tempAdmin = await makeUser('fl14-cf-sysadmin', ['system_admin'], {
      legacyRole: 'admin',
    });
    const tempAdminToken = await signSessionToken(testDb.db, jwt, {
      sub: tempAdmin.id,
    });
    const emailLog = await testDb.db.notification.create({
      data: {
        organizationId: 'default-academic',
        recipient: 'x@fl14.invalid',
        kind: 'GENERAL',
        dedupeKey: `fl14-dedupe-${Date.now()}`,
        subject: 'Sub',
        message: 'Msg',
        emailStatus: 'failed',
      },
    });

    const empRole = await testDb.db.role.findUniqueOrThrow({
      where: { code: 'employee' },
    });
    await testDb.db.userRole.deleteMany({ where: { userId: tempAdmin.id } });
    await testDb.db.userRole.create({
      data: { userId: tempAdmin.id, roleId: empRole.id },
    });
    await testDb.db.user.update({
      where: { id: tempAdmin.id },
      data: { canAccessConsole: false },
    });

    expect(
      (
        await req(
          'POST',
          `/admin/email-logs/${emailLog.id}/retry`,
          tempAdminToken,
          {},
        )
      ).status,
    ).toBe(403);
  });
});
