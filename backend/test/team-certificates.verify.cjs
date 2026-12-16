// Real HTTP + PostgreSQL regression checks; reuses the report harness's isolated setup.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const schema = `e2e_certificates_${randomBytes(6).toString('hex')}`;
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.AUTO_MIGRATE = 'false';
const dist = p => require(path.join(root, 'dist', p));

async function run() {
  const { PrismaClient } = require('@prisma/client');
  const cleanup = new PrismaClient();
  let app;
  try {
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'], { cwd: root, stdio: 'pipe' });
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { JwtService } = require('@nestjs/jwt');
    app = await NestFactory.create(dist('app.module').AppModule, { logger: ['error'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0);
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const db = app.get(dist('prisma/prisma.service').PrismaService);
    const jwt = new JwtService({ secret: dist('auth/constants').jwtConstants.secret });
    await db.organization.upsert({ where: { id: 'default-academic' }, update: {}, create: { id: 'default-academic', name: 'Academic Learning', modules: JSON.stringify(['certifications']) } });
    const user = (username, orgUnitId) => db.user.create({ data: { username, email: `${username}@test.invalid`, password: 'h', employeeCode: `EC_${username}`, orgUnitId, memberships: { create: { organizationId: 'default-academic', role: 'student' } } } });
    const manager = await user('manager');
    const north = await db.orgUnit.create({ data: { code: 'N', nameI18n: {}, managerUserId: manager.id } });
    const child = await db.orgUnit.create({ data: { code: 'C', nameI18n: {}, parentId: north.id } });
    const south = await db.orgUnit.create({ data: { code: 'S', nameI18n: {} } });
    await db.user.update({ where: { id: manager.id }, data: { orgUnitId: north.id } });
    const staff = await user('staff', child.id);
    const outsider = await user('outsider', south.id);
    const cert = (u) =>
      db.certificate.create({
        data: {
          organizationId: 'default-academic',
          userId: u.id,
          courseTitle: 'Course',
          approvalStatus: 'PENDING',
          source: 'EXTERNAL',
          issuedAt: new Date('2024-12-31T17:00:00Z'),
        },
      });
    const self = await cert(manager), pending = await cert(staff), outside = await cert(outsider);
    const { signSessionToken } = await import('./test-auth-token.cjs');
    const { INTERNAL_API_KEY_HEADER, resolveInternalApiKey } = dist(
      'auth/internal-api-key.guard',
    );
    const token = await signSessionToken(db, jwt, { sub: manager.id });
    const internalKey = resolveInternalApiKey();
    const request = async (p, method = 'GET') => {
      const r = await fetch(base + '/team-center/' + p, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(internalKey ? { [INTERNAL_API_KEY_HEADER]: internalKey } : {}),
          'Content-Type': 'application/json',
        },
        ...(method === 'POST' ? { body: '{}' } : {}),
      });
      return { status: r.status, body: await r.json() };
    };
    for (const action of ['approve', 'reject']) {
      assert.equal((await request(`certificates/${self.id}/${action}`, 'POST')).status, 403);
      assert.equal((await request(`certificates/${outside.id}/${action}`, 'POST')).status, 403);
    }
    assert.equal((await request(`certificates/${outside.id}/preview`)).status, 403);
    assert.equal((await request(`certificates?orgUnitId=${south.id}`)).status, 403);
    let r = await request('certificates?source=EXTERNAL&search=EC_staff');
    assert.equal(r.status, 200); assert.equal(r.body.items.length, 1); assert.equal(r.body.items[0].canReview, true);
    r = await request('certificates');
    assert.equal(r.body.items.length, 2); assert.equal(r.body.items.find(i => i.id === self.id).isSelf, true);
    r = await request(`certificates/${pending.id}/approve`, 'POST');
    assert.equal(r.status, 200);
    assert.equal(r.body.approvalStatus, 'APPROVED');
    assert.equal(r.body.approvedById, manager.id);
    assert.equal(r.body.issuedAt, pending.issuedAt.toISOString());
    assert.equal((await request(`certificates/${pending.id}/reject`, 'POST')).status, 409);
    const rejected = await cert(staff);
    assert.equal((await request(`certificates/${rejected.id}/reject`, 'POST')).body.approvalStatus, 'REJECTED');
    const course = await db.course.create({ data: { title: 'Complete', price: 0, authorId: manager.id, organizationId: 'default-academic', status: 'PUBLISHED', certificationEnabled: true } });
    const lesson = await db.lesson.create({ data: { title: 'Lesson', order: 1, courseId: course.id } });
    const completion = app.get(dist('progress/course-completion.service').CourseCompletionService);
    for (const [u, autoIssue] of [[staff, false], [manager, true]]) {
      await db.siteSettings.upsert({ where: { id: 'default' }, update: { autoIssueCertificates: autoIssue }, create: { autoIssueCertificates: autoIssue } });
      const enrollment = await db.enrollment.create({ data: { userId: u.id, courseId: course.id } });
      await db.videoProgress.create({ data: { userId: u.id, courseId: course.id, lessonId: lesson.id, completed: true } });
      await db.$transaction(tx => completion.reconcileEnrollment(tx, enrollment.id));
      const issued = await db.certificate.findUniqueOrThrow({ where: { id: `academic-${enrollment.id}` } });
      assert.equal(issued.approvalStatus, autoIssue ? 'APPROVED' : 'PENDING'); assert.equal(!!issued.issuedAt, autoIssue);
    }
    const admin = app.get(dist('admin/certificates/certificates-admin.service').CertificatesAdminService);
    assert.equal((await admin.list({ page: 1, pageSize: 50 })).pagination.total, 6);
    const race = await cert(staff);
    const decisions = await Promise.all(
      ['approve', 'reject'].map((action) =>
        request(`certificates/${race.id}/${action}`, 'POST'),
      ),
    );
    assert.deepEqual(decisions.map((d) => d.status).sort(), [200, 409]);
    assert.equal(
      await db.auditLog.count({
        where: { resourceId: race.id, auditScope: 'ACADEMIC' },
      }),
      1,
    );
    const moving = await cert(staff);
    assert.equal(
      (await request(`certificates/${moving.id}/preview`)).status,
      200,
    );
    await db.user.update({
      where: { id: staff.id },
      data: { orgUnitId: south.id },
    });
    assert.equal(
      (await request(`certificates/${moving.id}/approve`, 'POST')).status,
      403,
    );
    assert.equal(
      (await request(`certificates/${moving.id}/preview`)).status,
      403,
    );
    console.log('[PASS] Scoped list/search/source/preview, self & cross-scope 403, approve/reject/conflict, auto-issue true/false, admin unscoped');
  } finally {
    if (app) await app.close();
    await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await cleanup.$disconnect();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
