import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrgUnitTransferService } from '../src/admin/org-units/org-unit-transfer.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

describe('FL-15 OrgUnits, Transfers, Concurrency & Live Scope (PostgreSQL)', () => {
  let app: INestApplication;
  let testDb: IsolatedPostgresTestDb;
  let jwt: JwtService;
  let base: string;
  let transfersService: OrgUnitTransferService;
  let passwordHash: string;

  const internalKey =
    process.env.INTERNAL_API_KEY ||
    'fl15-test-internal-api-key-0123456789abcdef';

  const day = (offset: number) =>
    new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  const utcDate = (offset: number) => new Date(`${day(offset)}T00:00:00.000Z`);

  const req = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
  ) => {
    const res = await fetch(`${base}${path}`, {
      method,
      headers: {
        'x-internal-api-key': internalKey,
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
        email: `${username}@fl15.invalid`,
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
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';

    testDb = createIsolatedPostgresTestDb('fl15_security');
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
    transfersService = app.get(OrgUnitTransferService);
    passwordHash = await bcrypt.hash('Password123!', 4);
  }, 60_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await testDb?.cleanup();
    }
  });

  it('enforces tree integrity, cycle prevention, manager escalation, import safety, and cache headers', async () => {
    const admin = await makeUser('fl15-admin', ['system_admin'], {
      legacyRole: 'admin',
      orgUnitId: null,
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });

    const orgAdminRole = await testDb.db.role.create({
      data: {
        code: 'fl15_org_mgr',
        nameI18n: { en: 'Org Manager' },
        level: 4,
        permissions: {
          org_unit: { view: true, create: true, update: true, delete: true },
          employee: { view: true, update: true },
        },
      },
    });
    const scopedActor = await makeUser('fl15-scoped', [], {
      canAccessConsole: true,
    });
    await testDb.db.userRole.create({
      data: { userId: scopedActor.id, roleId: orgAdminRole.id },
    });
    const scopedToken = await signSessionToken(testDb.db, jwt, {
      sub: scopedActor.id,
    });

    const rootRes = await req('POST', '/admin/org-units', adminToken, {
      code: '  FL15-ROOT  ',
      nameI18n: { en: 'FL15 Root', vi: 'Gốc FL15' },
    });
    expect(rootRes.status).toBe(201);
    expect(rootRes.body.code).toBe('FL15-ROOT');

    const childRes = await req('POST', '/admin/org-units', adminToken, {
      code: 'FL15-CHILD',
      nameI18n: { en: 'FL15 Child' },
      parentId: rootRes.body.id,
    });
    expect(childRes.status).toBe(201);

    const grandChildRes = await req('POST', '/admin/org-units', adminToken, {
      code: 'FL15-GRAND',
      nameI18n: { en: 'FL15 Grand' },
      parentId: childRes.body.id,
    });
    expect(grandChildRes.status).toBe(201);

    const listRes = await req('GET', '/admin/org-units', adminToken);
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('private, no-store');

    const membersRes = await req(
      'GET',
      `/admin/org-units/${rootRes.body.id}/members`,
      adminToken,
    );
    expect(membersRes.status).toBe(200);
    expect(membersRes.headers.get('cache-control')).toBe('private, no-store');

    const dupRes = await req('POST', '/admin/org-units', adminToken, {
      code: 'FL15-ROOT',
      nameI18n: { en: 'Dup' },
    });
    expect(dupRes.status).toBe(409);

    const blankRes = await req('POST', '/admin/org-units', adminToken, {
      code: '   ',
      nameI18n: { en: 'Blank' },
    });
    expect(blankRes.status).toBe(400);

    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, adminToken, {
          parentId: rootRes.body.id,
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, adminToken, {
          parentId: grandChildRes.body.id,
        })
      ).status,
    ).toBe(400);

    const inactiveParent = await testDb.db.orgUnit.create({
      data: {
        code: 'FL15-INACTIVE-PARENT',
        nameI18n: { en: 'Inactive Parent' },
        active: false,
      },
    });
    expect(
      (
        await req('POST', '/admin/org-units', adminToken, {
          code: 'FL15-UNDER-INACTIVE',
          nameI18n: { en: 'Under Inactive' },
          parentId: inactiveParent.id,
        })
      ).status,
    ).toBe(400);

    const candidate = await makeUser('fl15-candidate', ['employee']);
    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, scopedToken, {
          managerUserId: scopedActor.id,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, scopedToken, {
          managerUserId: candidate.id,
        })
      ).status,
    ).toBe(403);

    const inactiveUser = await makeUser('fl15-inactive-mgr', ['employee'], {
      active: false,
    });
    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, adminToken, {
          managerUserId: inactiveUser.id,
        })
      ).status,
    ).toBe(400);

    const nonAcademic = await makeUser('fl15-non-acad', ['employee'], {
      academicMember: false,
    });
    expect(
      (
        await req('PATCH', `/admin/org-units/${rootRes.body.id}`, adminToken, {
          managerUserId: nonAcademic.id,
        })
      ).status,
    ).toBe(400);

    const importRes = await req('POST', '/admin/org-units/import', adminToken, {
      rows: [
        { code: 'FL15-IMP-1', nameI18n: { en: 'Imp 1' } },
        {
          code: 'FL15-IMP-2',
          nameI18n: { en: 'Imp 2' },
          parentId: 'missing-parent-id',
        },
      ],
    });
    expect(importRes.status).toBe(201);
    expect(importRes.body.succeeded).toBe(1);
    expect(importRes.body.failed).toBe(1);
    expect(importRes.body.results[1].error).not.toContain('prisma');

    const cycleA = await testDb.db.orgUnit.create({
      data: { code: 'FL15-CYC-A', nameI18n: { en: 'Cycle A' } },
    });
    const cycleB = await testDb.db.orgUnit.create({
      data: {
        code: 'FL15-CYC-B',
        nameI18n: { en: 'Cycle B' },
        parentId: cycleA.id,
      },
    });
    await testDb.db.orgUnit.update({
      where: { id: cycleA.id },
      data: { parentId: cycleB.id },
    });
    const safeList = await req(
      'GET',
      '/admin/org-units?search=FL15-CYC',
      adminToken,
    );
    expect(safeList.status).toBe(200);
    await testDb.db.orgUnit.update({
      where: { id: cycleA.id },
      data: { parentId: null },
    });
    await testDb.db.orgUnit.delete({ where: { id: cycleB.id } });
    await testDb.db.orgUnit.delete({ where: { id: cycleA.id } });
  });

  it('enforces transfer eligibility, stale source/actor cancellation, return origin checks, and indirect user update audit', async () => {
    const admin = await makeUser('fl15-tr-admin', ['system_admin'], {
      legacyRole: 'admin',
      orgUnitId: null,
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });

    const unitA = await testDb.db.orgUnit.create({
      data: { code: 'FL15-TR-A', nameI18n: { en: 'Unit A' } },
    });
    const unitB = await testDb.db.orgUnit.create({
      data: { code: 'FL15-TR-B', nameI18n: { en: 'Unit B' } },
    });
    const unitC = await testDb.db.orgUnit.create({
      data: { code: 'FL15-TR-C', nameI18n: { en: 'Unit C' } },
    });
    const inactiveUnit = await testDb.db.orgUnit.create({
      data: { code: 'FL15-TR-OFF', nameI18n: { en: 'Unit Off' }, active: false },
    });

    const inactiveEmp = await makeUser('fl15-emp-off', ['employee'], {
      active: false,
      orgUnitId: unitA.id,
    });
    expect(
      (
        await req('POST', '/admin/org-units/transfers', adminToken, {
          userId: inactiveEmp.id,
          toOrgUnitId: unitB.id,
        })
      ).status,
    ).toBe(400);

    const nonAcadEmp = await makeUser('fl15-emp-nonacad', ['employee'], {
      academicMember: false,
      orgUnitId: unitA.id,
    });
    expect(
      (
        await req('POST', '/admin/org-units/transfers', adminToken, {
          userId: nonAcadEmp.id,
          toOrgUnitId: unitB.id,
        })
      ).status,
    ).toBe(400);

    const emp = await makeUser('fl15-emp-1', ['employee'], {
      orgUnitId: unitA.id,
    });

    expect(
      (
        await req('PATCH', `/admin/users/${emp.id}`, adminToken, {
          orgUnitId: inactiveUnit.id,
        })
      ).status,
    ).toBe(400);

    expect(
      (
        await req('PATCH', `/admin/users/${emp.id}`, adminToken, {
          orgUnitId: unitB.id,
        })
      ).status,
    ).toBe(200);
    const moveAudit = await testDb.db.auditLog.findFirst({
      where: { action: 'USER_ORG_UNIT_CHANGE', resourceId: emp.id },
    });
    expect(moveAudit?.metadataJson).toEqual({
      fromOrgUnitId: unitA.id,
      toOrgUnitId: unitB.id,
    });

    const staleEmp = await makeUser('fl15-stale-emp', ['employee'], {
      orgUnitId: unitA.id,
    });
    const scheduledStale = await req(
      'POST',
      '/admin/org-units/transfers',
      adminToken,
      {
        userId: staleEmp.id,
        toOrgUnitId: unitB.id,
        startDate: day(5),
      },
    );
    expect(scheduledStale.status).toBe(201);
    await testDb.db.user.update({
      where: { id: staleEmp.id },
      data: { orgUnitId: unitC.id },
    });
    await transfersService.sync(utcDate(5));
    const afterStale = await testDb.db.orgUnitTransfer.findUniqueOrThrow({
      where: { id: scheduledStale.body.id },
    });
    expect(afterStale.status).toBe('CANCELLED');
    expect(afterStale.fromOrgUnitId).toBe(unitA.id);
    expect(
      (await testDb.db.user.findUniqueOrThrow({ where: { id: staleEmp.id } }))
        .orgUnitId,
    ).toBe(unitC.id);

    const hrRole = await testDb.db.role.findFirstOrThrow({
      where: { code: 'hr' },
    });
    const scheduler = await makeUser('fl15-scheduler', [], {
      canAccessConsole: true,
    });
    await testDb.db.userRole.create({
      data: { userId: scheduler.id, roleId: hrRole.id },
    });
    const schedulerToken = await signSessionToken(testDb.db, jwt, {
      sub: scheduler.id,
    });
    const revokableEmp = await makeUser('fl15-revokable-emp', ['employee'], {
      orgUnitId: unitA.id,
    });
    const scheduledRevoke = await req(
      'POST',
      '/admin/org-units/transfers',
      schedulerToken,
      {
        userId: revokableEmp.id,
        toOrgUnitId: unitB.id,
        startDate: day(6),
      },
    );
    expect(scheduledRevoke.status).toBe(201);
    await testDb.db.userRole.deleteMany({ where: { userId: scheduler.id } });
    await transfersService.sync(utcDate(6));
    const afterRevoke = await testDb.db.orgUnitTransfer.findUniqueOrThrow({
      where: { id: scheduledRevoke.body.id },
    });
    expect(afterRevoke.status).toBe('CANCELLED');
    expect(
      (
        await testDb.db.user.findUniqueOrThrow({
          where: { id: revokableEmp.id },
        })
      ).orgUnitId,
    ).toBe(unitA.id);

    const tempEmp = await makeUser('fl15-temp-origin-off', ['employee'], {
      orgUnitId: unitA.id,
    });
    const tempTransfer = await req(
      'POST',
      '/admin/org-units/transfers',
      adminToken,
      {
        userId: tempEmp.id,
        toOrgUnitId: unitB.id,
        endDate: day(1),
      },
    );
    expect(tempTransfer.status).toBe(201);
    await testDb.db.orgUnit.update({
      where: { id: unitA.id },
      data: { active: false },
    });
    await transfersService.sync(utcDate(2));
    expect(
      (await testDb.db.user.findUniqueOrThrow({ where: { id: tempEmp.id } }))
        .orgUnitId,
    ).toBe(unitB.id);
    expect(
      (
        await testDb.db.orgUnitTransfer.findUniqueOrThrow({
          where: { id: tempTransfer.body.id },
        })
      ).status,
    ).toBe('COMPLETED');
    expect(
      (await req('DELETE', `/admin/org-units/${unitB.id}`, adminToken)).status,
    ).toBe(409);
  });

  it('handles overlapping PostgreSQL transactions for Cases A, B, C, and D', async () => {
    const admin = await makeUser('fl15-conc-admin', ['system_admin'], {
      legacyRole: 'admin',
      orgUnitId: null,
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });

    const unitX = await testDb.db.orgUnit.create({
      data: { code: 'FL15-CONC-X', nameI18n: { en: 'X' } },
    });
    const unitY = await testDb.db.orgUnit.create({
      data: { code: 'FL15-CONC-Y', nameI18n: { en: 'Y' } },
    });

    let releaseLock!: () => void;
    const lockHeld = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let signalLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      signalLocked = resolve;
    });

    const blockerA = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      signalLocked();
      await lockHeld;
    });
    await locked;

    const moveXY = req('PATCH', `/admin/org-units/${unitX.id}`, adminToken, {
      parentId: unitY.id,
    });
    const moveYX = req('PATCH', `/admin/org-units/${unitY.id}`, adminToken, {
      parentId: unitX.id,
    });
    await new Promise((r) => setTimeout(r, 80));
    releaseLock();
    await blockerA;
    const [resXY, resYX] = await Promise.all([moveXY, moveYX]);
    expect([resXY.status, resYX.status].sort()).toEqual([200, 400]);

    const finalX = await testDb.db.orgUnit.findUniqueOrThrow({
      where: { id: unitX.id },
    });
    const finalY = await testDb.db.orgUnit.findUniqueOrThrow({
      where: { id: unitY.id },
    });
    expect(
      finalX.parentId === unitY.id && finalY.parentId === unitX.id,
    ).toBe(false);

    const empB = await makeUser('fl15-conc-b', ['employee'], {
      orgUnitId: unitX.id,
    });
    const dueB = await testDb.db.orgUnitTransfer.create({
      data: {
        userId: empB.id,
        fromOrgUnitId: unitX.id,
        toOrgUnitId: unitY.id,
        startDate: utcDate(0),
        status: 'SCHEDULED',
        createdById: admin.id,
      },
    });
    await Promise.all([
      transfersService.sync(utcDate(0)),
      transfersService.sync(utcDate(0)),
    ]);
    expect(
      (await testDb.db.user.findUniqueOrThrow({ where: { id: empB.id } }))
        .orgUnitId,
    ).toBe(unitY.id);
    expect(
      await testDb.db.auditLog.count({
        where: { action: 'ORG_UNIT_TRANSFER', resourceId: dueB.id },
      }),
    ).toBe(1);

    const unitZ = await testDb.db.orgUnit.create({
      data: { code: 'FL15-CONC-Z', nameI18n: { en: 'Z' } },
    });
    const empC = await makeUser('fl15-conc-c', ['employee'], {
      orgUnitId: unitX.id,
    });
    const dueC = await testDb.db.orgUnitTransfer.create({
      data: {
        userId: empC.id,
        fromOrgUnitId: unitX.id,
        toOrgUnitId: unitZ.id,
        startDate: utcDate(0),
        status: 'SCHEDULED',
        createdById: admin.id,
      },
    });

    let releaseLockC!: () => void;
    const lockHeldC = new Promise<void>((resolve) => {
      releaseLockC = resolve;
    });
    let signalLockedC!: () => void;
    const lockedC = new Promise<void>((resolve) => {
      signalLockedC = resolve;
    });
    const blockerC = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      signalLockedC();
      await lockHeldC;
    });
    await lockedC;

    const archiveZ = req('PATCH', `/admin/org-units/${unitZ.id}`, adminToken, {
      active: false,
    });
    const syncC = transfersService.sync(utcDate(0));
    await new Promise((r) => setTimeout(r, 80));
    releaseLockC();
    await blockerC;
    const [archiveRes] = await Promise.all([archiveZ, syncC]);
    expect(archiveRes.status).toBe(409);
    const updatedDueC = await testDb.db.orgUnitTransfer.findUniqueOrThrow({
      where: { id: dueC.id },
    });
    expect(updatedDueC.status).toBe('ACTIVE');
    expect(
      (await testDb.db.user.findUniqueOrThrow({ where: { id: empC.id } }))
        .orgUnitId,
    ).toBe(unitZ.id);

    const hrRole = await testDb.db.role.findFirstOrThrow({
      where: { code: 'hr' },
    });
    const revokingActor = await makeUser('fl15-conc-d-actor', [], {
      canAccessConsole: true,
    });
    await testDb.db.userRole.create({
      data: { userId: revokingActor.id, roleId: hrRole.id },
    });
    const revokingToken = await signSessionToken(testDb.db, jwt, {
      sub: revokingActor.id,
    });
    const targetEmpD = await makeUser('fl15-conc-d-emp', ['employee'], {
      orgUnitId: unitX.id,
    });

    let releaseLockD!: () => void;
    const lockHeldD = new Promise<void>((resolve) => {
      releaseLockD = resolve;
    });
    let signalLockedD!: () => void;
    const lockedD = new Promise<void>((resolve) => {
      signalLockedD = resolve;
    });
    const revokeInTx = testDb.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      signalLockedD();
      await lockHeldD;
      await tx.userRole.deleteMany({ where: { userId: revokingActor.id } });
    });
    await lockedD;

    const unitPatchD = req(
      'PATCH',
      `/admin/org-units/${unitX.id}`,
      revokingToken,
      { address: 'Should fail' },
    );
    const transferPostD = req(
      'POST',
      '/admin/org-units/transfers',
      revokingToken,
      { userId: targetEmpD.id, toOrgUnitId: unitY.id },
    );
    await new Promise((r) => setTimeout(r, 80));
    releaseLockD();
    await revokeInTx;
    const [patchResD, postResD] = await Promise.all([unitPatchD, transferPostD]);
    expect(patchResD.status).toBe(403);
    expect(postResD.status).toBe(403);
  }, 30_000);

  it('enforces live authorization across Team Center and FL-14 HR boundary after transfer and manager removal', async () => {
    const admin = await makeUser('fl15-scope-admin', ['system_admin'], {
      legacyRole: 'admin',
      orgUnitId: null,
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });

    const mgrA = await makeUser('fl15-mgr-a', ['store_manager'], {
      canAccessConsole: true,
    });
    const mgrB = await makeUser('fl15-mgr-b', ['store_manager'], {
      canAccessConsole: true,
    });
    const hrUser = await makeUser('fl15-hr-only', ['hr'], {
      canAccessConsole: true,
    });

    const unitA = await testDb.db.orgUnit.create({
      data: {
        code: 'FL15-SCOPE-A',
        nameI18n: { en: 'Scope A' },
        managerUserId: mgrA.id,
      },
    });
    const unitB = await testDb.db.orgUnit.create({
      data: {
        code: 'FL15-SCOPE-B',
        nameI18n: { en: 'Scope B' },
        managerUserId: mgrB.id,
      },
    });
    const learner = await makeUser('fl15-scope-learner', ['employee'], {
      orgUnitId: unitA.id,
    });

    const mgrAToken = await signSessionToken(testDb.db, jwt, { sub: mgrA.id });
    const mgrBToken = await signSessionToken(testDb.db, jwt, { sub: mgrB.id });
    const hrToken = await signSessionToken(testDb.db, jwt, { sub: hrUser.id });

    expect(
      (await req('GET', '/team-center/reports/units', hrToken)).status,
    ).toBe(403);

    const beforeA = await req('GET', '/team-center/reports/units', mgrAToken);
    expect(beforeA.status).toBe(200);
    expect(beforeA.body.summary.distinctEmployees).toBe(1);

    const beforeB = await req('GET', '/team-center/reports/units', mgrBToken);
    expect(beforeB.status).toBe(200);
    expect(beforeB.body.summary.distinctEmployees).toBe(0);

    const tr = await req('POST', '/admin/org-units/transfers', adminToken, {
      userId: learner.id,
      toOrgUnitId: unitB.id,
    });
    expect(tr.status).toBe(201);

    const afterA = await req('GET', '/team-center/reports/units', mgrAToken);
    expect(afterA.status).toBe(200);
    expect(afterA.body.summary.distinctEmployees).toBe(0);

    const afterB = await req('GET', '/team-center/reports/units', mgrBToken);
    expect(afterB.status).toBe(200);
    expect(afterB.body.summary.distinctEmployees).toBe(1);

    expect(
      (
        await req('PATCH', `/admin/org-units/${unitA.id}`, adminToken, {
          managerUserId: null,
        })
      ).status,
    ).toBe(200);
    expect(
      (await req('GET', '/team-center/reports/units', mgrAToken)).status,
    ).toBe(403);
  });

  it('D15-01: enforces global admin ops vs protected structural mutations and manager removal', async () => {
    const admin = await testDb.db.user.findFirstOrThrow({
      where: { userRoles: { some: { role: { isSystemAdmin: true } } } },
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });
    const hrUser = await makeUser('fl15-d01-hr', ['hr'], {
      canAccessConsole: true,
    });
    const hrToken = await signSessionToken(testDb.db, jwt, { sub: hrUser.id });

    const root = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-01-ROOT',
        nameI18n: { en: 'D15-01 Root' },
      },
    });
    const otherRoot = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-01-OTHER',
        nameI18n: { en: 'D15-01 Other' },
      },
    });

    const created = await req('POST', '/admin/org-units', hrToken, {
      code: 'D15-01-CHILD',
      nameI18n: { en: 'D15-01 Child' },
      parentId: root.id,
    });
    expect(created.status).toBe(201);

    const metaEdit = await req(
      'PATCH',
      `/admin/org-units/${created.body.id}`,
      hrToken,
      {
        nameI18n: { en: 'D15-01 Child Updated' },
        address: '123 Main St',
      },
    );
    expect(metaEdit.status).toBe(200);

    const reparentAttempt = await req(
      'PATCH',
      `/admin/org-units/${created.body.id}`,
      hrToken,
      { parentId: otherRoot.id },
    );
    expect(reparentAttempt.status).toBe(403);

    const reparentNullAttempt = await req(
      'PATCH',
      `/admin/org-units/${created.body.id}`,
      hrToken,
      { parentId: null },
    );
    expect(reparentNullAttempt.status).toBe(403);

    const archiveAttempt = await req(
      'PATCH',
      `/admin/org-units/${created.body.id}`,
      hrToken,
      { active: false },
    );
    expect(archiveAttempt.status).toBe(403);

    const importBypass = await req(
      'POST',
      '/admin/org-units/import',
      hrToken,
      {
        rows: [
          {
            code: 'D15-01-CHILD',
            nameI18n: { en: 'Bypass' },
            parentId: otherRoot.id,
          },
          {
            code: 'D15-01-CHILD',
            nameI18n: { en: 'Bypass Archive' },
            active: false,
          },
        ],
      },
    );
    expect(importBypass.status).toBe(201);
    expect(importBypass.body.failed).toBe(2);

    const sibling = await req('POST', '/admin/org-units', hrToken, {
      code: 'D15-01-SIBLING',
      nameI18n: { en: 'D15-01 Sibling' },
      parentId: root.id,
    });
    expect(sibling.status).toBe(201);
    const reordered = await req(
      'PATCH',
      `/admin/org-units/${sibling.body.id}/reorder`,
      hrToken,
      { direction: 'up' },
    );
    expect(reordered.status).toBe(200);

    const mgrUnit = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-01-MGRUNIT',
        nameI18n: { en: 'D15-01 Mgr Unit' },
        managerUserId: admin.id,
      },
    });
    const scopedMgr = await makeUser('fl15-d01-mgr', ['store_manager'], {
      canAccessConsole: true,
    });
    await testDb.db.orgUnit.update({
      where: { id: mgrUnit.id },
      data: { managerUserId: scopedMgr.id },
    });
    const scopedChild = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-01-MGRCHILD',
        nameI18n: { en: 'D15-01 Mgr Child' },
        parentId: mgrUnit.id,
        managerUserId: admin.id,
      },
    });
    const scopedMgrToken = await signSessionToken(testDb.db, jwt, {
      sub: scopedMgr.id,
    });
    const clearAdminMgr = await req(
      'PATCH',
      `/admin/org-units/${scopedChild.id}`,
      scopedMgrToken,
      { managerUserId: null },
    );
    expect(clearAdminMgr.status).toBe(403);

    expect(
      (await req('DELETE', `/admin/org-units/${sibling.body.id}`, hrToken))
        .status,
    ).toBe(200);
    expect(
      (
        await req('PATCH', `/admin/org-units/${created.body.id}`, adminToken, {
          parentId: null,
        })
      ).status,
    ).toBe(200);
  });

  it('D15-02: protects archiving, restoration, and hard deletion with references', async () => {
    const admin = await testDb.db.user.findFirstOrThrow({
      where: { userRoles: { some: { role: { isSystemAdmin: true } } } },
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });

    const parent = await testDb.db.orgUnit.create({
      data: { code: 'D15-02-PARENT', nameI18n: { en: 'D15-02 Parent' } },
    });
    const child = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-02-CHILD',
        nameI18n: { en: 'D15-02 Child' },
        parentId: parent.id,
      },
    });
    const other = await testDb.db.orgUnit.create({
      data: { code: 'D15-02-OTHER', nameI18n: { en: 'D15-02 Other' } },
    });

    const emp = await makeUser('fl15-d02-emp', ['employee'], {
      orgUnitId: child.id,
    });

    const blockDesc = await req(
      'PATCH',
      `/admin/org-units/${parent.id}`,
      adminToken,
      { active: false },
    );
    expect(blockDesc.status).toBe(409);
    expect(blockDesc.body.code).toBe('ORG_UNIT_ARCHIVE_BLOCKED');

    const blockEmp = await req(
      'PATCH',
      `/admin/org-units/${child.id}`,
      adminToken,
      { active: false },
    );
    expect(blockEmp.status).toBe(409);

    const permTransfer = await req(
      'POST',
      '/admin/org-units/transfers',
      adminToken,
      {
        userId: emp.id,
        toOrgUnitId: other.id,
      },
    );
    expect(permTransfer.status).toBe(201);
    expect(permTransfer.body.status).toBe('ACTIVE');

    const emp2 = await makeUser('fl15-d02-emp2', ['employee'], {
      orgUnitId: other.id,
    });
    const schedTransfer = await req(
      'POST',
      '/admin/org-units/transfers',
      adminToken,
      {
        userId: emp2.id,
        toOrgUnitId: child.id,
        startDate: day(2),
      },
    );
    expect(schedTransfer.status).toBe(201);
    const blockSched = await req(
      'PATCH',
      `/admin/org-units/${child.id}`,
      adminToken,
      { active: false },
    );
    expect(blockSched.status).toBe(409);

    expect(
      (
        await req(
          'POST',
          `/admin/org-units/transfers/${schedTransfer.body.id}/cancel`,
          adminToken,
          { reason: 'Cleanup' },
        )
      ).status,
    ).toBe(201);

    const allowAfterPerm = await req(
      'PATCH',
      `/admin/org-units/${child.id}`,
      adminToken,
      { active: false },
    );
    expect(allowAfterPerm.status).toBe(200);

    const tempUnit = await testDb.db.orgUnit.create({
      data: { code: 'D15-02-TEMP', nameI18n: { en: 'D15-02 Temp' } },
    });
    const tempEmp = await makeUser('fl15-d02-tempemp', ['employee'], {
      orgUnitId: tempUnit.id,
    });
    const tempTr = await req('POST', '/admin/org-units/transfers', adminToken, {
      userId: tempEmp.id,
      toOrgUnitId: other.id,
      endDate: day(3),
    });
    expect(tempTr.status).toBe(201);
    expect(
      (
        await req('PATCH', `/admin/org-units/${tempUnit.id}`, adminToken, {
          active: false,
        })
      ).status,
    ).toBe(409);

    const archivedMgr = await makeUser('fl15-d02-mgr', ['store_manager'], {
      active: true,
    });
    const restoreParent = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-02-RP',
        nameI18n: { en: 'Restore Parent' },
        active: false,
      },
    });
    const restoreUnit = await testDb.db.orgUnit.create({
      data: {
        code: 'D15-02-RU',
        nameI18n: { en: 'Restore Unit' },
        parentId: restoreParent.id,
        managerUserId: archivedMgr.id,
        active: false,
      },
    });
    expect(
      (
        await req('PATCH', `/admin/org-units/${restoreUnit.id}`, adminToken, {
          active: true,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await req('PATCH', `/admin/org-units/${restoreParent.id}`, adminToken, {
          active: true,
        })
      ).status,
    ).toBe(200);
    await testDb.db.user.update({
      where: { id: archivedMgr.id },
      data: { active: false },
    });
    const invalidMgrRestore = await req(
      'PATCH',
      `/admin/org-units/${restoreUnit.id}`,
      adminToken,
      { active: true },
    );
    expect(invalidMgrRestore.status).toBe(400);
    expect(invalidMgrRestore.body.code).toBe('ORG_UNIT_INVALID_MANAGER');
    expect(
      (
        await req('PATCH', `/admin/org-units/${restoreUnit.id}`, adminToken, {
          active: true,
          managerUserId: null,
        })
      ).status,
    ).toBe(200);

    const refUnit = await testDb.db.orgUnit.create({
      data: { code: 'D15-02-REF', nameI18n: { en: 'Ref Unit' } },
    });
    const course = await testDb.db.course.create({
      data: {
        title: 'D15-02 Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    await testDb.db.courseAssignmentRule.create({
      data: {
        courseId: course.id,
        targetType: 'GROUP',
        orgUnitIds: [refUnit.id],
      },
    });
    const deleteBlocked = await req(
      'DELETE',
      `/admin/org-units/${refUnit.id}`,
      adminToken,
    );
    expect(deleteBlocked.status).toBe(409);
    expect(deleteBlocked.body.code).toBe('ORG_UNIT_IN_USE');
  });

  it('D15-03 & Follow-ups 1-2: cancels scheduled transfers, handles race with worker, validates dates, and expires missed windows', async () => {
    const admin = await testDb.db.user.findFirstOrThrow({
      where: { userRoles: { some: { role: { isSystemAdmin: true } } } },
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });
    const unitA = await testDb.db.orgUnit.create({
      data: { code: 'D15-03-A', nameI18n: { en: 'Unit A' } },
    });
    const unitB = await testDb.db.orgUnit.create({
      data: { code: 'D15-03-B', nameI18n: { en: 'Unit B' } },
    });
    const unitC = await testDb.db.orgUnit.create({
      data: { code: 'D15-03-C', nameI18n: { en: 'Unit C' } },
    });
    const emp = await makeUser('fl15-d03-emp', ['employee'], {
      orgUnitId: unitA.id,
    });

    const badDate = await req('POST', '/admin/org-units/transfers', adminToken, {
      userId: emp.id,
      toOrgUnitId: unitB.id,
      startDate: '2026-02-30',
    });
    expect(badDate.status).toBe(400);

    const sched = await req('POST', '/admin/org-units/transfers', adminToken, {
      userId: emp.id,
      toOrgUnitId: unitB.id,
      startDate: day(2),
      endDate: day(4),
    });
    expect(sched.status).toBe(201);

    await testDb.db.orgUnit.update({
      where: { id: unitB.id },
      data: { active: false },
    });
    const cancelRes = await req(
      'POST',
      `/admin/org-units/transfers/${sched.body.id}/cancel`,
      adminToken,
      { reason: 'Role changed' },
    );
    expect(cancelRes.status).toBe(201);
    expect(cancelRes.body.status).toBe('CANCELLED');
    expect(cancelRes.body.fromOrgUnitId).toBe(unitA.id);
    expect(cancelRes.body.toOrgUnitId).toBe(unitB.id);

    const repeatCancel = await req(
      'POST',
      `/admin/org-units/transfers/${sched.body.id}/cancel`,
      adminToken,
      { reason: 'Duplicate' },
    );
    expect(repeatCancel.status).toBe(409);

    const cancelAudits = await testDb.db.auditLog.count({
      where: {
        resourceId: sched.body.id,
        action: 'ORG_UNIT_TRANSFER_CANCEL',
      },
    });
    expect(cancelAudits).toBe(1);

    await testDb.db.orgUnit.update({
      where: { id: unitB.id },
      data: { active: true },
    });

    await transfersService.sync(utcDate(3));
    const afterWorker = await testDb.db.user.findUniqueOrThrow({
      where: { id: emp.id },
    });
    expect(afterWorker.orgUnitId).toBe(unitA.id);

    const raceTr = await req('POST', '/admin/org-units/transfers', adminToken, {
      userId: emp.id,
      toOrgUnitId: unitC.id,
      startDate: day(1),
    });
    expect(raceTr.status).toBe(201);
    await testDb.db.orgUnitTransfer.update({
      where: { id: raceTr.body.id },
      data: { startDate: utcDate(1) },
    });
    const [rCancel, rSync] = await Promise.allSettled([
      req(
        'POST',
        `/admin/org-units/transfers/${raceTr.body.id}/cancel`,
        adminToken,
        {},
      ),
      transfersService.sync(utcDate(1)),
    ]);
    expect(rCancel.status).toBe('fulfilled');
    expect(rSync.status).toBe('fulfilled');
    const raceFinal = await testDb.db.orgUnitTransfer.findUniqueOrThrow({
      where: { id: raceTr.body.id },
    });
    expect(['CANCELLED', 'ACTIVE']).toContain(raceFinal.status);

    const emp2 = await makeUser('fl15-d03-emp2', ['employee'], {
      orgUnitId: unitA.id,
    });
    await testDb.db.orgUnit.update({
      where: { id: unitA.id },
      data: { managerUserId: emp2.id },
    });
    const expiredTr = await testDb.db.orgUnitTransfer.create({
      data: {
        userId: emp2.id,
        fromOrgUnitId: unitA.id,
        toOrgUnitId: unitB.id,
        startDate: utcDate(-5),
        endDate: utcDate(-2),
        status: 'SCHEDULED',
        createdById: admin.id,
      },
    });
    await transfersService.sync(utcDate(0));
    const expiredAfter = await testDb.db.orgUnitTransfer.findUniqueOrThrow({
      where: { id: expiredTr.id },
    });
    expect(expiredAfter.status).toBe('CANCELLED');
    const expiredUser = await testDb.db.user.findUniqueOrThrow({
      where: { id: emp2.id },
    });
    expect(expiredUser.orgUnitId).toBe(unitA.id);
    const expiredUnit = await testDb.db.orgUnit.findUniqueOrThrow({
      where: { id: unitA.id },
    });
    expect(expiredUnit.managerUserId).toBe(emp2.id);
  });

  it('D15-04, D15-05 & Follow-up 3: aligns manager authority, reconciles AUTO_ENROLL safely, preserves history, and supports deep trees', async () => {
    const admin = await testDb.db.user.findFirstOrThrow({
      where: { userRoles: { some: { role: { isSystemAdmin: true } } } },
    });
    const adminToken = await signSessionToken(testDb.db, jwt, {
      sub: admin.id,
    });
    const unitA = await testDb.db.orgUnit.create({
      data: { code: 'D15-04-A', nameI18n: { en: 'Unit A' } },
    });
    const unitB = await testDb.db.orgUnit.create({
      data: { code: 'D15-04-B', nameI18n: { en: 'Unit B' } },
    });
    const unitOther = await testDb.db.orgUnit.create({
      data: { code: 'D15-04-OTHER', nameI18n: { en: 'Unit Other' } },
    });

    const mgr = await makeUser('fl15-d04-mgr', ['store_manager'], {
      orgUnitId: unitA.id,
      canAccessConsole: true,
    });
    await testDb.db.orgUnit.update({
      where: { id: unitA.id },
      data: { managerUserId: mgr.id },
    });
    await testDb.db.orgUnit.update({
      where: { id: unitOther.id },
      data: { managerUserId: mgr.id },
    });

    const autoCourse = await testDb.db.course.create({
      data: {
        title: 'D15-05 Auto Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const selfCourse = await testDb.db.course.create({
      data: {
        title: 'D15-05 Self Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const draftCourse = await testDb.db.course.create({
      data: {
        title: 'D15-05 Draft Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'DRAFT',
        isPublic: false,
      },
    });
    const oldCourse = await testDb.db.course.create({
      data: {
        title: 'D15-05 Old Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const lesson = await testDb.db.lesson.create({
      data: {
        courseId: oldCourse.id,
        title: 'Lesson 1',
        order: 1,
      },
    });
    await testDb.db.enrollment.create({
      data: {
        userId: mgr.id,
        courseId: oldCourse.id,
        status: 'ACTIVE',
      },
    });
    await testDb.db.videoProgress.create({
      data: {
        userId: mgr.id,
        lessonId: lesson.id,
        courseId: oldCourse.id,
        watchTime: 120,
        completed: true,
      },
    });
    await testDb.db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: mgr.id,
        courseId: oldCourse.id,
        courseTitle: oldCourse.title,
        source: 'COURSE',
        approvalStatus: 'APPROVED',
      },
    });

    await testDb.db.courseAssignmentRule.createMany({
      data: [
        {
          courseId: autoCourse.id,
          targetType: 'GROUP',
          orgUnitIds: [unitB.id],
          policy: 'AUTO_ENROLL',
        },
        {
          courseId: selfCourse.id,
          targetType: 'GROUP',
          orgUnitIds: [unitB.id],
          policy: 'SELF_ENROLL',
        },
        {
          courseId: draftCourse.id,
          targetType: 'GROUP',
          orgUnitIds: [unitB.id],
          policy: 'AUTO_ENROLL',
        },
      ],
    });

    const noopPatch = await req('PATCH', `/admin/users/${mgr.id}`, adminToken, {
      orgUnitId: unitA.id,
    });
    expect(noopPatch.status).toBe(200);
    expect(
      (await testDb.db.orgUnit.findUniqueOrThrow({ where: { id: unitA.id } }))
        .managerUserId,
    ).toBe(mgr.id);

    const tempMove = await req(
      'POST',
      '/admin/org-units/transfers',
      adminToken,
      {
        userId: mgr.id,
        toOrgUnitId: unitB.id,
        endDate: day(1),
      },
    );
    expect(tempMove.status).toBe(201);
    expect(
      (await testDb.db.orgUnit.findUniqueOrThrow({ where: { id: unitA.id } }))
        .managerUserId,
    ).toBeNull();
    expect(
      (
        await testDb.db.orgUnit.findUniqueOrThrow({
          where: { id: unitOther.id },
        })
      ).managerUserId,
    ).toBe(mgr.id);
    expect(
      (await testDb.db.orgUnit.findUniqueOrThrow({ where: { id: unitB.id } }))
        .managerUserId,
    ).toBeNull();

    expect(
      await testDb.db.enrollment.findUnique({
        where: { userId_courseId: { userId: mgr.id, courseId: autoCourse.id } },
      }),
    ).toBeTruthy();
    expect(
      await testDb.db.enrollment.findUnique({
        where: { userId_courseId: { userId: mgr.id, courseId: selfCourse.id } },
      }),
    ).toBeNull();
    expect(
      await testDb.db.enrollment.findUnique({
        where: {
          userId_courseId: { userId: mgr.id, courseId: draftCourse.id },
        },
      }),
    ).toBeNull();

    await transfersService.sync(utcDate(2));
    expect(
      (await testDb.db.user.findUniqueOrThrow({ where: { id: mgr.id } }))
        .orgUnitId,
    ).toBe(unitA.id);
    expect(
      (await testDb.db.orgUnit.findUniqueOrThrow({ where: { id: unitA.id } }))
        .managerUserId,
    ).toBeNull();

    expect(
      await testDb.db.enrollment.findUnique({
        where: { userId_courseId: { userId: mgr.id, courseId: oldCourse.id } },
      }),
    ).toBeTruthy();
    expect(
      await testDb.db.videoProgress.findUnique({
        where: { userId_lessonId: { userId: mgr.id, lessonId: lesson.id } },
      }),
    ).toBeTruthy();
    expect(
      await testDb.db.certificate.count({
        where: {
          userId: mgr.id,
          courseId: oldCourse.id,
          approvalStatus: 'APPROVED',
        },
      }),
    ).toBe(1);

    const directUnit = await testDb.db.orgUnit.create({
      data: { code: 'D15-04-DIRECT', nameI18n: { en: 'Direct' } },
    });
    const directCourse = await testDb.db.course.create({
      data: {
        title: 'D15-05 Direct Course',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    await testDb.db.courseAssignmentRule.create({
      data: {
        courseId: directCourse.id,
        targetType: 'GROUP',
        orgUnitIds: [directUnit.id],
        policy: 'AUTO_ENROLL',
      },
    });
    const directMove = await req('PATCH', `/admin/users/${mgr.id}`, adminToken, {
      orgUnitId: directUnit.id,
    });
    expect(directMove.status).toBe(200);
    expect(
      await testDb.db.enrollment.findUnique({
        where: {
          userId_courseId: { userId: mgr.id, courseId: directCourse.id },
        },
      }),
    ).toBeTruthy();

    let prevId: string | null = null;
    const deepMgr = await makeUser('fl15-deep-mgr', ['store_manager'], {
      canAccessConsole: true,
    });
    for (let i = 0; i < 23; i++) {
      const created = await testDb.db.orgUnit.create({
        data: {
          code: `DEEP-${i}`,
          nameI18n: { en: `Deep ${i}` },
          parentId: prevId,
          ...(i === 0 ? { managerUserId: deepMgr.id } : {}),
        },
      });
      prevId = created.id;
    }
    const deepToken = await signSessionToken(testDb.db, jwt, {
      sub: deepMgr.id,
    });
    const scopeSummary = await req(
      'GET',
      '/team-center/scope',
      deepToken,
    );
    expect(scopeSummary.status).toBe(200);
    expect(scopeSummary.body.managedUnitIds).toContain(prevId);
    expect(scopeSummary.body.managedUnitIds.length).toBe(23);
  });
});
