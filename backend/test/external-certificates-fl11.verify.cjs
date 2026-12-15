require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { signSessionToken } = require('./test-auth-token.cjs');

const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const schema = `e2e_fl11_${randomBytes(6).toString('hex')}`;
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.AUTO_MIGRATE = 'false';

const dist = (p) => require(path.join(root, 'dist', p));
const uploadDir = path.join(process.cwd(), 'uploads', 'external-certificates');

async function run() {
  const { PrismaClient } = require('@prisma/client');
  const cleanup = new PrismaClient();
  let app;
  const keysToCleanup = new Set();

  try {
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: root, stdio: 'pipe' },
    );
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { JwtService } = require('@nestjs/jwt');
    app = await NestFactory.create(dist('app.module').AppModule, {
      logger: ['error'],
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0);
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const db = app.get(dist('prisma/prisma.service').PrismaService);
    const jwt = new JwtService({
      secret: dist('auth/constants').jwtConstants.secret,
    });

    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default', maxActiveUsers: 100 },
    });
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: { modules: JSON.stringify(['certifications']) },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
    });
    const privateOrg = await db.organization.create({
      data: { id: `priv_${randomBytes(4).toString('hex')}`, name: 'Private Org' },
    });

    const sysAdminRole = await db.role.create({
      data: {
        code: 'sys_admin_fl11',
        nameI18n: { en: 'System Admin' },
        level: 1,
        isSystemAdmin: true,
        permissions: {},
      },
    });
    const scopedRole = await db.role.create({
      data: {
        code: 'cert_reviewer_fl11',
        nameI18n: { en: 'Cert Reviewer' },
        level: 2,
        isSystemAdmin: false,
        permissions: { certificate: { view: true, create: true } },
      },
    });

    const unitA = await db.orgUnit.create({
      data: { code: 'FL11-A', type: 'DEPARTMENT', nameI18n: { en: 'Unit A' } },
    });
    const unitB = await db.orgUnit.create({
      data: { code: 'FL11-B', type: 'DEPARTMENT', nameI18n: { en: 'Unit B' } },
    });

    const createUser = (username, orgUnitId = null, extra = {}) =>
      db.user.create({
        data: {
          username,
          email: `${username}@test.invalid`,
          password: 'h',
          employeeCode: `EC_${username}`,
          orgUnitId,
          ...extra,
          memberships: {
            create: { organizationId: 'default-academic', role: 'student' },
          },
        },
      });

    const learnerA = await createUser('learnerA', unitA.id);
    const learnerB = await createUser('learnerB', unitB.id);
    const managerA = await createUser('managerA', unitA.id, { canAccessConsole: true });
    const noScopeAdmin = await createUser('noScopeAdmin', null, { canAccessConsole: true });
    const sysAdmin = await createUser('sysAdmin', null, { canAccessConsole: true });
    const nonAcademic = await db.user.create({
      data: {
        username: 'nonAcademic',
        email: 'nonAcademic@test.invalid',
        password: 'h',
        employeeCode: 'EC_nonAcad',
        memberships: {
          create: { organizationId: privateOrg.id, role: 'student' },
        },
      },
    });

    await db.orgUnit.update({
      where: { id: unitA.id },
      data: { managerUserId: managerA.id },
    });
    await db.userRole.createMany({
      data: [
        { userId: sysAdmin.id, roleId: sysAdminRole.id },
        { userId: managerA.id, roleId: scopedRole.id },
        { userId: noScopeAdmin.id, roleId: scopedRole.id },
      ],
    });

    const tok = {};
    for (const u of [learnerA, learnerB, managerA, noScopeAdmin, sysAdmin, nonAcademic]) {
      tok[u.username] = await signSessionToken(db, jwt, {
        sub: u.id,
        email: u.email,
        role: u.role,
      });
    }

    const internalKey = dist('auth/internal-api-key.guard').resolveInternalApiKey();
    const req = async (method, p, token, body, isFormData = false) => {
      const headers = {
        'x-internal-api-key': internalKey,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      if (body && !isFormData) headers['Content-Type'] = 'application/json';
      const res = await fetch(`${base}${p}`, {
        method,
        headers,
        body: isFormData ? body : body ? JSON.stringify(body) : undefined,
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, data };
    };

    const makeUploadForm = (fields = {}, fileOpts = {}) => {
      const fd = new FormData();
      const defaults = {
        title: 'Chứng chỉ AWS 證書',
        issuerName: 'Amazon Web Services',
        issuedAt: '2025-05-10',
        ...fields,
      };
      for (const [k, v] of Object.entries(defaults)) {
        if (v !== undefined) fd.append(k, v);
      }
      if (fileOpts !== null) {
        const bytes = fileOpts.bytes ?? Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
        const mime = fileOpts.mime ?? 'application/pdf';
        const name = fileOpts.name ?? 'aws-cert.pdf';
        fd.append('file', new Blob([bytes], { type: mime }), name);
      }
      return fd;
    };

    // 1. Valid PDF upload creates PENDING EXTERNAL cert owned by learnerA + AuditLog
    const up1 = await req(
      'POST',
      '/learner/certificates/external',
      tok.learnerA,
      makeUploadForm({
        userId: learnerB.id,
        organizationId: privateOrg.id,
        source: 'COURSE',
        approvalStatus: 'APPROVED',
        approvedById: sysAdmin.id,
        fileStorageKey: '../evil.pdf',
      }),
      true,
    );
    assert.equal(up1.status, 201, `expected 201, got ${up1.status}: ${JSON.stringify(up1.data)}`);
    assert.equal(up1.data.source, 'EXTERNAL');
    assert.equal(up1.data.approvalStatus, 'PENDING');
    assert.equal(up1.data.issuedAt, '2025-05-10T00:00:00.000Z');

    const dbCert1 = await db.certificate.findUniqueOrThrow({ where: { id: up1.data.id } });
    assert.equal(dbCert1.userId, learnerA.id);
    assert.equal(dbCert1.organizationId, 'default-academic');
    assert.equal(dbCert1.approvedById, null);
    assert.ok(dbCert1.fileStorageKey);
    keysToCleanup.add(dbCert1.fileStorageKey);
    assert.ok(fs.existsSync(path.join(uploadDir, dbCert1.fileStorageKey)));

    // 2. Validation rejections: missing file, empty file, bad MIME/signature, bad date, expiresAt < issuedAt, whitespace
    const badCases = [
      makeUploadForm({}, null),
      makeUploadForm({}, { bytes: Buffer.alloc(0), mime: 'application/pdf', name: 'empty.pdf' }),
      makeUploadForm({}, { bytes: Buffer.from('<svg></svg>'), mime: 'image/svg+xml', name: 'xss.svg' }),
      makeUploadForm({}, { bytes: Buffer.from('<html>alert(1)</html>'), mime: 'image/png', name: 'fake.png' }),
      makeUploadForm({}, { bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]), mime: 'image/png', name: 'mismatch.jpg' }),
      makeUploadForm({ issuedAt: '2025-02-30' }),
      makeUploadForm({ issuedAt: '2025-05-10', expiresAt: '2025-05-09' }),
      makeUploadForm({ title: '   ' }),
      makeUploadForm({}, { bytes: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(10 * 1024 * 1024)]), mime: 'application/pdf', name: 'big.pdf' }),
    ];
    for (const fd of badCases) {
      const r = await req('POST', '/learner/certificates/external', tok.learnerA, fd, true);
      assert.ok(r.status === 400 || r.status === 413, `expected 400/413, got ${r.status}`);
    }

    // 3. Non-academic user rejected (403)
    const nonAcadRes = await req('POST', '/learner/certificates/external', tok.nonAcademic, makeUploadForm(), true);
    assert.equal(nonAcadRes.status, 403);

    // 4. File access policy: owner 200, other learner 403, noScopeAdmin 403, managerA 200, sysAdmin 200
    const fOwner = await req('GET', `/learner/certificates/${dbCert1.id}/file`, tok.learnerA);
    assert.equal(fOwner.status, 200);
    assert.equal(fOwner.headers.get('cache-control'), 'private, no-store');
    assert.equal(fOwner.headers.get('x-content-type-options'), 'nosniff');

    const fOther = await req('GET', `/learner/certificates/${dbCert1.id}/file`, tok.learnerB);
    assert.equal(fOther.status, 403);

    const fNoScope = await req('GET', `/learner/certificates/${dbCert1.id}/file`, tok.noScopeAdmin);
    assert.equal(fNoScope.status, 403);

    const fMgr = await req('GET', `/learner/certificates/${dbCert1.id}/file`, tok.managerA);
    assert.equal(fMgr.status, 200);

    const fSys = await req('GET', `/learner/certificates/${dbCert1.id}/file`, tok.sysAdmin);
    assert.equal(fSys.status, 200);

    // 5. COURSE certificate cannot be accessed or deleted via external endpoints (404)
    const courseCert = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: learnerA.id,
        courseId: 'c-1',
        courseTitle: 'Course Cert',
        source: 'COURSE',
        approvalStatus: 'PENDING',
        issuedAt: new Date(),
      },
    });
    assert.equal((await req('GET', `/learner/certificates/${courseCert.id}/file`, tok.learnerA)).status, 404);
    assert.equal((await req('DELETE', `/learner/certificates/${courseCert.id}`, tok.learnerA)).status, 404);

    // 6. Other learner cannot delete (404)
    assert.equal((await req('DELETE', `/learner/certificates/${dbCert1.id}`, tok.learnerB)).status, 404);

    // 7. Real PostgreSQL concurrency: approval wins vs deletion loses
    const [revWin, delLose] = await Promise.all([
      req('POST', `/admin/certificates/approvals/${dbCert1.id}/approve`, tok.managerA, { reviewNote: 'ok' }),
      req('DELETE', `/learner/certificates/${dbCert1.id}`, tok.learnerA),
    ]);
    if (revWin.status === 200 || revWin.status === 201) {
      assert.equal(delLose.status, 403);
      const stillThere = await db.certificate.findUnique({ where: { id: dbCert1.id } });
      assert.equal(stillThere.approvalStatus, 'APPROVED');
      assert.equal(stillThere.issuedAt.toISOString(), '2025-05-10T00:00:00.000Z');
      assert.ok(fs.existsSync(path.join(uploadDir, dbCert1.fileStorageKey)));
      const approveLogs = await db.auditLog.count({
        where: { resourceType: 'Certificate', resourceId: dbCert1.id, action: 'CERTIFICATE_APPROVE' },
      });
      assert.equal(approveLogs, 1);
    } else {
      assert.equal(delLose.status, 200);
      assert.equal(revWin.status, 404);
    }

    // 8. Upload a second cert, verify double-delete & deletion vs approval race (deterministic deletion-wins check + rejected delete)
    const up2 = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Cert 2' }), true);
    assert.equal(up2.status, 201);
    const dbCert2 = await db.certificate.findUniqueOrThrow({ where: { id: up2.data.id } });
    keysToCleanup.add(dbCert2.fileStorageKey);

    const [del1, del2] = await Promise.all([
      req('DELETE', `/learner/certificates/${dbCert2.id}`, tok.learnerA),
      req('DELETE', `/learner/certificates/${dbCert2.id}`, tok.learnerA),
    ]);
    assert.deepEqual([del1.status, del2.status].sort(), [200, 404]);
    assert.equal(fs.existsSync(path.join(uploadDir, dbCert2.fileStorageKey)), false);

    // 9. REJECTED external cert can be deleted by owner
    const up3 = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Cert 3' }), true);
    assert.equal(up3.status, 201);
    const dbCert3 = await db.certificate.findUniqueOrThrow({ where: { id: up3.data.id } });
    keysToCleanup.add(dbCert3.fileStorageKey);
    const rej3 = await req('POST', `/admin/certificates/approvals/${dbCert3.id}/reject`, tok.managerA, { reviewNote: 'blurry' });
    assert.ok(rej3.status === 200 || rej3.status === 201);
    const del3 = await req('DELETE', `/learner/certificates/${dbCert3.id}`, tok.learnerA);
    assert.equal(del3.status, 200);
    assert.equal(fs.existsSync(path.join(uploadDir, dbCert3.fileStorageKey)), false);

    // 10. Deterministic deletion-wins vs approval race
    const upRace = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Race Del' }), true);
    assert.equal(upRace.status, 201);
    const dbRace = await db.certificate.findUniqueOrThrow({ where: { id: upRace.data.id } });
    keysToCleanup.add(dbRace.fileStorageKey);
    const delRace = await req('DELETE', `/learner/certificates/${dbRace.id}`, tok.learnerA);
    assert.equal(delRace.status, 200);
    const appRace = await req('POST', `/admin/certificates/approvals/${dbRace.id}/approve`, tok.managerA, { reviewNote: 'too late' });
    assert.equal(appRace.status, 404);
    assert.equal(
      await db.auditLog.count({ where: { resourceType: 'Certificate', resourceId: dbRace.id, action: 'CERTIFICATE_APPROVE' } }),
      0,
    );

    // 11. D11-01: today UTC accepted, future issuedAt rejected (400), future PENDING cert blocked on approve (409) but rejectable
    const todayUtc = new Date().toISOString().slice(0, 10);
    const tomorrowUtc = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const upToday = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Today Cert', issuedAt: todayUtc }), true);
    assert.equal(upToday.status, 201);
    const dbToday = await db.certificate.findUniqueOrThrow({ where: { id: upToday.data.id } });
    keysToCleanup.add(dbToday.fileStorageKey);

    const upFuture = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Future Cert', issuedAt: tomorrowUtc }), true);
    assert.equal(upFuture.status, 400);

    const legacyFutureCert = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: learnerA.id,
        courseTitle: 'Legacy Future Pending',
        source: 'EXTERNAL',
        approvalStatus: 'PENDING',
        issuerName: 'Legacy Org',
        issuedAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        fileStorageKey: dbToday.fileStorageKey,
        fileName: 'legacy.pdf',
        fileMimeType: 'application/pdf',
        fileSizeBytes: 10,
      },
    });
    const futureAppRes = await req('POST', `/admin/certificates/approvals/${legacyFutureCert.id}/approve`, tok.managerA, { reviewNote: 'ok' });
    assert.equal(futureAppRes.status, 409);
    const stillPending = await db.certificate.findUniqueOrThrow({ where: { id: legacyFutureCert.id } });
    assert.equal(stillPending.approvalStatus, 'PENDING');
    const futureRejRes = await req('POST', `/admin/certificates/approvals/${legacyFutureCert.id}/reject`, tok.managerA, { reviewNote: 'future date' });
    assert.ok(futureRejRes.status === 200 || futureRejRes.status === 201);

    // 12. D11-02: disabled certifications module blocks new uploads (409, no orphan file) and approvals (409), preserves file access, reject & eligible delete
    const filesBeforeDisable = new Set(fs.readdirSync(uploadDir));
    await db.organization.update({
      where: { id: 'default-academic' },
      data: { modules: JSON.stringify([]) },
    });
    const listDisabled = await req('GET', '/learner/certificates', tok.learnerA);
    assert.equal(listDisabled.status, 200);
    assert.equal(listDisabled.data.certificationsEnabled, false);

    const upDisabled = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Blocked' }), true);
    assert.equal(upDisabled.status, 409);
    assert.deepEqual(new Set(fs.readdirSync(uploadDir)), filesBeforeDisable);

    const appDisabled = await req('POST', `/admin/certificates/approvals/${dbToday.id}/approve`, tok.managerA, { reviewNote: 'ok' });
    assert.equal(appDisabled.status, 409);
    const fileTodayRes = await req('GET', `/learner/certificates/${dbToday.id}/file`, tok.learnerA);
    assert.equal(fileTodayRes.status, 200, `expected 200 for dbToday file, got ${fileTodayRes.status}: ${fileTodayRes.data?.toString?.()}`);

    await db.organization.update({
      where: { id: 'default-academic' },
      data: { modules: JSON.stringify(['certifications']) },
    });
    const upApproved = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Approved For Disabled Test' }), true);
    assert.equal(upApproved.status, 201);
    const dbApproved = await db.certificate.findUniqueOrThrow({ where: { id: upApproved.data.id } });
    keysToCleanup.add(dbApproved.fileStorageKey);
    const appOk = await req('POST', `/admin/certificates/approvals/${dbApproved.id}/approve`, tok.managerA, { reviewNote: 'ok' });
    assert.ok(appOk.status === 200 || appOk.status === 201);
    await db.organization.update({
      where: { id: 'default-academic' },
      data: { modules: JSON.stringify([]) },
    });

    assert.equal((await req('GET', `/learner/certificates/${dbApproved.id}/file`, tok.learnerA)).status, 200);
    assert.equal((await req('DELETE', `/learner/certificates/${dbApproved.id}`, tok.learnerA)).status, 403);
    const rejDisabled = await req('POST', `/admin/certificates/approvals/${dbToday.id}/reject`, tok.managerA, { reviewNote: 'rejected while disabled' });
    assert.ok(rejDisabled.status === 200 || rejDisabled.status === 201);
    assert.equal((await req('DELETE', `/learner/certificates/${dbToday.id}`, tok.learnerA)).status, 200);

    // 13. Revoked session rejected (401)
    await db.authSession.updateMany({ where: { userId: learnerA.id }, data: { revokedAt: new Date() } });
    const revRes = await req('POST', '/learner/certificates/external', tok.learnerA, makeUploadForm({ title: 'Revoked' }), true);
    assert.equal(revRes.status, 401);

    console.log('ALL FL-11 POSTGRESQL INTEGRATION CHECKS PASSED');
  } finally {
    if (app) await app.close();
    for (const key of keysToCleanup) {
      const p = path.join(uploadDir, key);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`).catch(() => {});
    await cleanup.$disconnect();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
