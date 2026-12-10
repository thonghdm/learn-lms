require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs/promises');
const { seedTeamCenterFixtures } = require('./seed-team-center-fixtures.cjs');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const schema = `e2e_team_phase1_${randomBytes(6).toString('hex')}`;
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.AUTO_MIGRATE = 'false';
const dist = p => require(path.join(root, 'dist', p));
const migrate = () => execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: root, stdio: 'pipe' });
const sorted = list => [...list].sort();
const pass = label => console.log(`[PASS] ${label}`);

async function verifyClientGeneration() {
  // Use a disposable output so a running Windows dev server cannot lock the engine DLL.
  const temp = path.join(root, 'test-results', `prisma-generate-${randomBytes(6).toString('hex')}`);
  await fs.mkdir(temp, { recursive: true });
  try {
    const source = await fs.readFile(path.join(root, 'prisma', 'schema.prisma'), 'utf8');
    const schemaPath = path.join(temp, 'schema.prisma');
    await fs.writeFile(schemaPath, source.replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "./client"'));
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'generate', '--schema', schemaPath], { cwd: root, stdio: 'pipe' });
    await fs.access(path.join(temp, 'client', 'index.d.ts'));
    pass('Prisma generate from the real schema to isolated output (avoids locked Windows engine DLL)');
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
}

// Reconstruct the exact legacy Enrollment shape inside the disposable schema, then
// re-deploy the real migration. This exercises data conversion and SQL backfill.
async function verifyLegacyMigration(db, f) {
  const migration = '20261216100000_team_center_enrollment_foundation';
  const cancelled = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: f.users.store_04_4.id, courseId: f.courses.COURSE_A.id } } });
  const early = await db.courseAssignmentRule.create({ data: { courseId: f.courses.COURSE_B.id, targetType: 'INDIVIDUAL', userIds: [f.users.store_01_1.id], policy: 'AUTO_ENROLL', dueAt: new Date('2019-01-01T00:00:00Z') } });
  for (const sql of [
    'ALTER TABLE "Enrollment" DROP CONSTRAINT "Enrollment_assignmentRuleId_fkey"',
    'DROP INDEX "User_orgUnitId_idx"', 'DROP INDEX "Enrollment_courseId_status_idx"', 'DROP INDEX "Enrollment_dueAt_idx"',
    'ALTER TABLE "Enrollment" DROP COLUMN "dueAt", DROP COLUMN "assignmentRuleId"',
    'ALTER TABLE "Enrollment" ALTER COLUMN "status" DROP DEFAULT',
    'ALTER TABLE "Enrollment" ALTER COLUMN "status" TYPE TEXT USING lower("status"::text)',
    'ALTER TABLE "Enrollment" ALTER COLUMN "status" SET DEFAULT \'active\'',
    'DROP TYPE "EnrollmentStatus"',
  ]) await db.$executeRawUnsafe(sql);
  await db.$executeRaw`UPDATE "Enrollment" SET "status" = 'cancelled' WHERE "id" = ${cancelled.id}`;
  await db.$executeRaw`DELETE FROM "_prisma_migrations" WHERE "migration_name" = ${migration}`;
  migrate();
  const rows = await db.enrollment.findMany({ where: { courseId: f.courses.COURSE_B.id } });
  assert.equal(rows.length, 16);
  for (const row of rows) {
    const first = row.userId === f.users.store_01_1.id;
    assert.equal(row.status, 'ACTIVE'); assert.equal(row.assignmentRuleId, first ? early.id : f.rule.id);
    assert.equal(row.dueAt.toISOString(), first ? '2019-01-01T00:00:00.000Z' : '2020-01-01T00:00:00.000Z');
  }
  assert.equal((await db.enrollment.findUniqueOrThrow({ where: { id: cancelled.id } })).status, 'CANCELLED');
  await db.enrollment.update({ where: { id: cancelled.id }, data: { status: 'ACTIVE' } });
  const enums = await db.$queryRaw`SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'EnrollmentStatus' AND n.nspname = ${schema} ORDER BY e.enumsortorder`;
  assert.deepEqual(enums.map(e => e.enumlabel), ['ACTIVE', 'CANCELLED']);
  pass('Actual migration: legacy active/cancelled enum conversion, descendant rule backfill, earliest individual deadline');
}

async function run() {
  const { PrismaClient } = require('@prisma/client'); const cleanup = new PrismaClient();
  let app;
  try {
    await verifyClientGeneration();
    migrate();
    const f = await seedTeamCenterFixtures(cleanup);
    const counts = async () => Promise.all([cleanup.user.count(), cleanup.orgUnit.count(), cleanup.enrollment.count(), cleanup.certificate.count(), cleanup.videoProgress.count(), cleanup.courseReview.count(), cleanup.courseSurveyResponse.count(), cleanup.homeworkSubmission.count()]);
    const before = await counts();
    await seedTeamCenterFixtures(cleanup);
    assert.deepEqual(await counts(), before);
    assert.equal(f.staff.length, 16); assert.equal(Object.keys(f.units).length, 10);
    pass('Fixture is idempotent: four levels, HQ direct=3, stores=5/2/0/4, stable UUIDs');
    await verifyLegacyMigration(cleanup, f);
    const { NestFactory } = require('@nestjs/core'); const { ValidationPipe } = require('@nestjs/common'); const { JwtService } = require('@nestjs/jwt');
    app = await NestFactory.create(dist('app.module').AppModule, { logger: ['error'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0);
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const db = app.get(dist('prisma/prisma.service').PrismaService);
    const jwt = new JwtService({ secret: dist('auth/constants').jwtConstants.secret });
    const request = async (name, p, method = 'GET', data = {}) => {
      const response = await fetch(base + '/team-center/' + p, { method, headers: { Authorization: `Bearer ${jwt.sign({ sub: f.users[name].id })}`, 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify(data) } : {}) });
      const buf = Buffer.from(await response.arrayBuffer()); let body;
      try { body = JSON.parse(buf.toString('utf8')); } catch { body = null; }
      return { status: response.status, body, buffer: buf, text: buf.toString('utf8') };
    };
    const ok = async (name, p) => { const r = await request(name, p); assert.equal(r.status, 200, `${name}: ${p}`); return r.body; };
    assert.equal((await ok('staff_plain', 'scope')).hasAccess, false);
    for (const p of ['filters', 'reports/units', 'reports/repeat-views', 'reports/satisfaction', 'certificates']) assert.equal((await request('staff_plain', p)).status, 403);
    for (const [name, unit] of [['mgr_north', 'REGION_SOUTH'], ['mgr_south', 'REGION_NORTH'], ['mgr_multi', 'HQ'], ['mgr_multi', 'AREA_HP']]) {
      for (const p of ['reports/units', 'reports/repeat-views', 'reports/satisfaction', 'certificates']) assert.equal((await request(name, `${p}?orgUnitId=${f.units[unit].id}`)).status, 403);
    }
    const north = await ok('mgr_north', 'scope'); assert.equal(north.totalEmployees, 8);
    const multi = await ok('mgr_multi', 'scope'); assert.equal(multi.totalEmployees, 11); assert.equal(new Set(multi.managedUnitIds).size, multi.managedUnitIds.length);
    await db.orgUnit.update({ where: { id: f.units.STORE_01.id }, data: { managerUserId: f.users.mgr_multi.id } });
    assert.equal((await ok('mgr_multi', 'scope')).totalEmployees, 11);
    assert.equal((await ok('mgr_multi', 'reports/units')).summary.distinctEmployees, 11);
    pass('Scope: plain guard, cross-branch/parent/sibling 403, multiple and nested roots deduplicate');

    let report = await ok('mgr_hq', 'reports/units');
    assert.equal(report.summary.distinctEmployees, 16); assert.equal(report.summary.totalEnrollments, 32); assert.equal(report.summary.completedEnrollments, 1); assert.equal(report.summary.overdueEnrollments, 16);
    const hq = report.tree[0]; assert.equal(hq.employeeCount, 16); assert.equal(hq.children.find(r => r.isDirectRow).employeeCount, 3);
    const n = hq.children.find(r => r.code === 'TC_REGION_NORTH'); const hn = n.children.find(r => r.code === 'TC_AREA_HN');
    assert.deepEqual(hn.children.map(r => r.employeeCount), [5, 2]);
    assert.equal(n.children.find(r => r.code === 'TC_AREA_HP').children[0].employeeCount, 0);
    report = await ok('mgr_north', `reports/units?orgUnitId=${f.units.AREA_HN.id}&courseId=${f.courses.COURSE_A.id}`);
    assert.equal(report.summary.distinctEmployees, 7); assert.equal(report.summary.totalEnrollments, 7); assert.equal(report.summary.completedEnrollments, 1);
    report = await ok('mgr_north', 'reports/units?search=store_01_1');
    assert.equal(report.summary.completedEnrollments, 0); assert.equal(report.summary.distinctEmployees, 1);
    const batch = app.get(dist('admin/overview/course-progress-batch.service').CourseProgressBatchService);
    const enrollment = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: f.users.store_01_1.id, courseId: f.courses.COURSE_A.id } } });
    assert.equal((await batch.evaluateEnrollments([enrollment])).get(enrollment.id).completed, false);
    pass('Four-level roll-up/direct rows/empty store, course/search/subtree filters, canonical homework gate, overdue=16');

    const satisfaction = await ok('mgr_north', 'reports/satisfaction');
    assert.equal(satisfaction.summary.totalResponses, 2); assert.equal(satisfaction.summary.averageRating, 3.5); assert.equal(satisfaction.summary.npsScore, 0);
    const anonymous = satisfaction.items.find(r => r.anonymous);
    for (const key of ['userId', 'username', 'email', 'employeeCode']) assert.equal(anonymous[key], null);
    const views = await ok('mgr_north', 'reports/repeat-views?minViews=3&pageSize=1');
    assert.equal(views.pagination.total, 4); assert.equal(views.items.length, 1);
    assert.equal((await ok('mgr_north', 'reports/repeat-views?minViews=4')).items.length, 0);
    const page2 = await ok('mgr_north', 'reports/repeat-views?minViews=3&pageSize=1&page=2');
    assert.notEqual(page2.items[0].id, views.items[0].id);
    for (const report of ['units', 'repeat-views', 'satisfaction']) {
      const csv = await request('mgr_north', `reports/${report}/export.csv`); assert.equal(csv.status, 200);
      assert.deepEqual([...csv.buffer.subarray(0, 3)], [239, 187, 191]); assert.ok(!csv.text.includes('store_04_1'));
    }
    pass('Real survey/review NPS, anonymous identity redaction, repeat views/paging/minViews, CSV UTF-8 BOM');

    let certs = await ok('mgr_north', 'certificates?source=EXTERNAL&status=PENDING');
    assert.equal(certs.items.length, 2); assert.ok(certs.items.every(c => c.canReview && !c.isSelf));
    assert.equal((await ok('mgr_north', 'certificates?search=TC_store_01_1')).items.length, 1);
    for (const action of ['approve', 'reject']) {
      assert.equal((await request('mgr_hq', `certificates/${f.certificates.self.id}/${action}`, 'POST')).status, 403);
      assert.equal((await request('mgr_north', `certificates/${f.certificates.south.id}/${action}`, 'POST')).status, 403);
      assert.equal((await request('mgr_north', `certificates/${f.certificates.pending.id}/${action}?orgUnitId=${f.units.REGION_SOUTH.id}`, 'POST')).status, 403);
    }
    assert.equal((await request('mgr_north', `certificates/${f.certificates.south.id}/preview`)).status, 403);
    assert.equal((await ok('mgr_hq', 'certificates')).items.find(c => c.id === f.certificates.self.id).canReview, false);
    const approved = await request('mgr_north', `certificates/${f.certificates.pending.id}/approve`, 'POST', { reviewNote: 'Verified' });
    assert.equal(approved.status, 200); assert.equal(approved.body.approvalStatus, 'APPROVED'); assert.equal(approved.body.approvedById, f.users.mgr_north.id); assert.ok(approved.body.issuedAt);
    assert.equal((await request('mgr_north', `certificates/${f.certificates.pending.id}/approve`, 'POST')).status, 409);
    assert.equal((await request('mgr_north', `certificates/${f.certificates.reject.id}/reject`, 'POST')).body.approvalStatus, 'REJECTED');
    await db.siteSettings.upsert({ where: { id: 'default' }, update: { autoIssueCertificates: false }, create: { autoIssueCertificates: false } });
    const completion = app.get(dist('progress/course-completion.service').CourseCompletionService);
    const complete = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId: { userId: f.users.store_01_2.id, courseId: f.courses.COURSE_A.id } } });
    await db.$transaction(tx => completion.reconcileEnrollment(tx, complete.id));
    const generated = await db.certificate.findUniqueOrThrow({ where: { id: `academic-${complete.id}` } });
    assert.equal(generated.approvalStatus, 'PENDING'); assert.equal(generated.issuedAt, null);
    certs = await ok('mgr_north', 'certificates?source=COURSE&status=PENDING'); assert.ok(certs.items.some(c => c.id === generated.id));
    pass('Certificates: self/cross-scope/query 403, source/search/status, approve/reject/409, autoIssue=false creates visible pending');

    const membership = name => ({
      organizationId_userId: { organizationId: 'default-academic', userId: f.users[name].id },
    });
    await db.membership.update({ where: membership('mgr_north'), data: { active: false } });
    assert.equal((await ok('mgr_north', 'scope')).hasAccess, false);
    for (const route of ['filters', 'reports/units', 'reports/repeat-views/export.csv', 'certificates'])
      assert.equal((await request('mgr_north', route)).status, 403);
    await db.membership.update({ where: membership('mgr_north'), data: { active: true } });

    await db.user.update({ where: { id: f.users.store_01_1.id }, data: { active: false } });
    await db.membership.update({ where: membership('store_02_1'), data: { active: false } });
    assert.equal((await ok('mgr_north', 'reports/repeat-views')).summary.total, 2);
    assert.equal((await ok('mgr_north', 'reports/satisfaction')).summary.totalResponses, 0);
    assert.ok(!(await request('mgr_north', 'reports/repeat-views/export.csv')).text.includes('store_01_1'));
    await db.membership.update({ where: membership('store_01_2'), data: { active: false } });
    const historical = await ok('mgr_north', 'certificates?search=TC_store_01_2');
    assert.ok(historical.items.some(c => c.id === generated.id && !c.canReview));
    assert.equal((await request('mgr_north', `certificates/${generated.id}/approve`, 'POST')).status, 403);
    assert.equal((await request('mgr_north', `certificates/${generated.id}/preview`)).status, 200);
    const history = await db.auditLog.findMany({ where: {
      resourceType: 'Certificate', resourceId: { in: [f.certificates.pending.id, f.certificates.reject.id, generated.id] },
    } });
    assert.equal(history.length, 2);
    assert.deepEqual(sorted(history.map(row => row.action)), ['CERTIFICATE_APPROVE', 'CERTIFICATE_REJECT']);
    assert.ok(history.every(row => row.actorId === f.users.mgr_north.id &&
      row.actorEmail === f.users.mgr_north.email && row.metadataJson.previousStatus === 'PENDING'));
    await db.user.update({ where: { id: f.users.staff_plain.id }, data: { role: 'admin' } });
    const adminReview = await fetch(`${base}/admin/certificates/approvals/${generated.id}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwt.sign({ sub: f.users.staff_plain.id })}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    assert.ok(adminReview.ok, `Admin review returned ${adminReview.status}`);
    assert.equal((await adminReview.json()).approvalStatus, 'APPROVED');
    pass('Membership revocation, active report population, read-only certificate history, transactional review audit');
    await app.close(); app = null;
    // Preserve prior regression scenarios: cycle defense, fixed query count, admin compatibility,
    // additional report privacy cases and both auto-issue settings.
    for (const name of ['team-scope', 'unit-tree-report', 'team-reports', 'team-certificates']) execFileSync(process.execPath, [path.join(root, 'test', `${name}.verify.cjs`)], { cwd: root, stdio: 'inherit' });
  } finally {
    if (app) await app.close();
    await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    const remaining = await cleanup.$queryRaw`SELECT schema_name FROM information_schema.schemata WHERE schema_name = ${schema}`;
    assert.equal(remaining.length, 0); await cleanup.$disconnect();
    pass('Temporary Phase 1 schema dropped and absence verified');
  }
}
run().then(() => pass('Team Center Phase 1 verification complete')).catch(e => { console.error(e); process.exitCode = 1; });
