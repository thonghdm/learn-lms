require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { signSessionToken } = require('./test-auth-token.cjs');

const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const schema = `e2e_fl10_${randomBytes(6).toString('hex')}`;
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.AUTO_MIGRATE = 'false';

const dist = (p) => require(path.join(root, 'dist', p));

async function run() {
  const { PrismaClient } = require('@prisma/client');
  const cleanup = new PrismaClient();
  let app;
  const createdFiles = [];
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
    const completion = app.get(
      dist('progress/course-completion.service').CourseCompletionService,
    );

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

    const reviewerRole = await db.role.create({
      data: {
        code: 'cert_reviewer',
        nameI18n: { en: 'Cert Reviewer' },
        level: 20,
        permissions: { certificate: { view: true, create: true } },
      },
    });
    const viewerRole = await db.role.create({
      data: {
        code: 'cert_viewer',
        nameI18n: { en: 'Cert Viewer' },
        level: 30,
        permissions: { certificate: { view: true } },
      },
    });

    const adminReviewer = await createUser('admin_reviewer', null, {
      canAccessConsole: true,
      userRoles: { create: { roleId: reviewerRole.id } },
    });
    const certViewer = await createUser('cert_viewer', null, {
      canAccessConsole: true,
      userRoles: { create: { roleId: viewerRole.id } },
    });
    const manager = await createUser('manager');
    const north = await db.orgUnit.create({
      data: { code: 'N', nameI18n: { en: 'North' }, managerUserId: manager.id },
    });
    const child = await db.orgUnit.create({
      data: { code: 'C', nameI18n: { en: 'Child' }, parentId: north.id },
    });
    const south = await db.orgUnit.create({
      data: { code: 'S', nameI18n: { en: 'South' } },
    });
    await db.user.update({
      where: { id: manager.id },
      data: { orgUnitId: north.id },
    });

    const staff = await createUser('staff', child.id);
    const outsider = await createUser('outsider', south.id);
    const noScopeUser = await createUser('noscope', south.id);

    const tokenFor = async (u) => signSessionToken(db, jwt, { sub: u.id });
    const tokens = {
      adminReviewer: await tokenFor(adminReviewer),
      certViewer: await tokenFor(certViewer),
      manager: await tokenFor(manager),
      staff: await tokenFor(staff),
      outsider: await tokenFor(outsider),
      noScopeUser: await tokenFor(noScopeUser),
    };

    const req = async (p, token, method = 'GET', body) => {
      const r = await fetch(base + p, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(process.env.INTERNAL_API_KEY
            ? { 'X-Internal-API-Key': process.env.INTERNAL_API_KEY }
            : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      const text = await r.text();
      let parsed = null;
      try {
        parsed = text ? JSON.parse(text) : null;
      } catch {
        parsed = text;
      }
      return { status: r.status, body: parsed, headers: r.headers };
    };

    const defaultTpl =
      (await db.certificateTemplate.findFirst({
        where: { isDefault: true, status: 'ACTIVE' },
      })) ??
      (await db.certificateTemplate.create({
        data: {
          nameI18n: { en: 'Default Template' },
          isDefault: true,
          status: 'ACTIVE',
        },
      }));
    const courseTpl = await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'Course Specific Template' },
        isDefault: false,
        status: 'ACTIVE',
      },
    });

    const noCertCourse = await db.course.create({
      data: {
        title: 'No Cert Course',
        price: 0,
        authorId: adminReviewer.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        certificationEnabled: false,
      },
    });
    const noCertLesson = await db.lesson.create({
      data: { title: 'L1', order: 1, courseId: noCertCourse.id },
    });
    const noCertEnroll = await db.enrollment.create({
      data: { userId: staff.id, courseId: noCertCourse.id },
    });
    await db.videoProgress.create({
      data: {
        userId: staff.id,
        courseId: noCertCourse.id,
        lessonId: noCertLesson.id,
        completed: true,
      },
    });
    const noCertEval = await completion.evaluateCourseCompletion(
      db,
      staff.id,
      noCertCourse.id,
    );
    assert.equal(noCertEval.eligible, true);
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, noCertEnroll.id),
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: staff.id, courseId: noCertCourse.id },
      }),
      0,
    );

    const draftCourse = await db.course.create({
      data: {
        title: 'Draft Course',
        price: 0,
        authorId: adminReviewer.id,
        organizationId: 'default-academic',
        status: 'DRAFT',
        certificationEnabled: true,
      },
    });
    const draftLesson = await db.lesson.create({
      data: { title: 'L1', order: 1, courseId: draftCourse.id },
    });
    const draftEnroll = await db.enrollment.create({
      data: { userId: staff.id, courseId: draftCourse.id },
    });
    await db.videoProgress.create({
      data: {
        userId: staff.id,
        courseId: draftCourse.id,
        lessonId: draftLesson.id,
        completed: true,
      },
    });
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, draftEnroll.id),
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: staff.id, courseId: draftCourse.id },
      }),
      0,
    );

    const emptyCourse = await db.course.create({
      data: {
        title: 'Empty Course',
        price: 0,
        authorId: adminReviewer.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        certificationEnabled: true,
      },
    });
    const emptyEnroll = await db.enrollment.create({
      data: { userId: staff.id, courseId: emptyCourse.id, progress: 100 },
    });
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, emptyEnroll.id),
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: staff.id, courseId: emptyCourse.id },
      }),
      0,
    );

    const certCourse = await db.course.create({
      data: {
        title: 'Certified Course',
        price: 0,
        authorId: adminReviewer.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        certificationEnabled: true,
        certificateTemplateId: courseTpl.id,
      },
    });
    const certLesson = await db.lesson.create({
      data: { title: 'L1', order: 1, courseId: certCourse.id },
    });

    await db.siteSettings.upsert({
      where: { id: 'default' },
      update: { autoIssueCertificates: true },
      create: { id: 'default', autoIssueCertificates: true },
    });
    const autoEnroll = await db.enrollment.create({
      data: { userId: outsider.id, courseId: certCourse.id },
    });
    await db.videoProgress.create({
      data: {
        userId: outsider.id,
        courseId: certCourse.id,
        lessonId: certLesson.id,
        completed: true,
      },
    });
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, autoEnroll.id),
    );
    const autoCert = await db.certificate.findUniqueOrThrow({
      where: { id: `academic-${autoEnroll.id}` },
    });
    assert.equal(autoCert.approvalStatus, 'APPROVED');
    assert.ok(autoCert.issuedAt);

    await db.siteSettings.update({
      where: { id: 'default' },
      data: { autoIssueCertificates: false },
    });
    const manualEnroll = await db.enrollment.create({
      data: { userId: staff.id, courseId: certCourse.id },
    });
    await db.videoProgress.create({
      data: {
        userId: staff.id,
        courseId: certCourse.id,
        lessonId: certLesson.id,
        completed: true,
      },
    });
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, manualEnroll.id),
    );
    await db.$transaction((tx) =>
      completion.reconcileEnrollment(tx, manualEnroll.id),
    );
    const manualCert = await db.certificate.findUniqueOrThrow({
      where: { id: `academic-${manualEnroll.id}` },
    });
    assert.equal(manualCert.approvalStatus, 'PENDING');
    assert.equal(manualCert.issuedAt, null);

    let res = await req(
      `/enrollments/${certCourse.id}/certificate`,
      tokens.staff,
    );
    assert.equal(res.status, 404);
    res = await req(
      `/enrollments/${certCourse.id}/certificate`,
      tokens.outsider,
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    assert.equal(res.body.instructorName, adminReviewer.username);
    assert.equal(
      (
        await req(
          `/enrollments/${certCourse.id}/certificate`,
          tokens.noScopeUser,
        )
      ).status,
      404,
    );

    const previewRes = await req(
      `/admin/certificates/approvals/${manualCert.id}/preview`,
      tokens.certViewer,
    );
    assert.equal(previewRes.status, 200);
    assert.equal(previewRes.body.template.id, courseTpl.id);

    const selfCert = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: adminReviewer.id,
        courseTitle: 'Admin Self Course',
        approvalStatus: 'PENDING',
        source: 'EXTERNAL',
      },
    });
    assert.equal(
      (
        await req(
          `/admin/certificates/approvals/${selfCert.id}/approve`,
          tokens.adminReviewer,
          'POST',
          {},
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await req(
          `/admin/certificates/approvals/${selfCert.id}/reject`,
          tokens.adminReviewer,
          'POST',
          {},
        )
      ).status,
      403,
    );

    assert.equal(
      (
        await req(
          `/team-center/certificates`,
          tokens.noScopeUser,
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await req(
          `/team-center/certificates/${autoCert.id}/preview`,
          tokens.manager,
        )
      ).status,
      403,
    );

    const [c1, c2] = await Promise.all([
      req(
        `/team-center/certificates/${manualCert.id}/approve`,
        tokens.manager,
        'POST',
        { reviewNote: 'ok' },
      ),
      req(
        `/admin/certificates/approvals/${manualCert.id}/reject`,
        tokens.adminReviewer,
        'POST',
        { reviewNote: 'no' },
      ),
    ]);
    const statuses = [c1.status, c2.status].sort((a, b) => a - b);
    assert.ok((statuses[0] === 200 || statuses[0] === 201) && statuses[1] === 409);
    const reviewLogs = await db.auditLog.count({
      where: {
        resourceType: 'Certificate',
        resourceId: manualCert.id,
        action: { in: ['CERTIFICATE_APPROVE', 'CERTIFICATE_REJECT'] },
      },
    });
    assert.equal(reviewLogs, 1);

    const adminTarget = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: outsider.id,
        courseTitle: 'Admin Review Target',
        approvalStatus: 'PENDING',
        source: 'EXTERNAL',
      },
    });
    const adminApproveRes = await req(
      `/admin/certificates/approvals/${adminTarget.id}/approve`,
      tokens.adminReviewer,
      'POST',
      { reviewNote: 'verified' },
    );
    assert.equal(adminApproveRes.status, 201);
    const adminLog = await db.auditLog.findFirst({
      where: {
        resourceType: 'Certificate',
        resourceId: adminTarget.id,
        action: 'CERTIFICATE_APPROVE',
      },
    });
    assert.ok(adminLog);

    const revokeTarget = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: staff.id,
        courseTitle: 'Revoke Scope Target',
        approvalStatus: 'PENDING',
        source: 'EXTERNAL',
      },
    });
    let releaseLock;
    const lockAcquired = new Promise((resolve) => {
      releaseLock = resolve;
    });
    const holderPromise = db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE`;
      releaseLock();
      await new Promise((r) => setTimeout(r, 150));
      await tx.orgUnit.update({
        where: { id: north.id },
        data: { managerUserId: null },
      });
    });
    await lockAcquired;
    const [afterScopeRevoke] = await Promise.all([
      req(
        `/team-center/certificates/${revokeTarget.id}/approve`,
        tokens.manager,
        'POST',
        {},
      ),
      holderPromise,
    ]);
    assert.equal(afterScopeRevoke.status, 403);
    const stillPendingAfterScopeRevoke = await db.certificate.findUniqueOrThrow({
      where: { id: revokeTarget.id },
    });
    assert.equal(stillPendingAfterScopeRevoke.approvalStatus, 'PENDING');
    await db.orgUnit.update({
      where: { id: north.id },
      data: { managerUserId: manager.id },
    });

    await db.role.update({
      where: { id: reviewerRole.id },
      data: { permissions: { certificate: { view: true } } },
    });
    const afterPermRevoke = await req(
      `/admin/certificates/approvals/${revokeTarget.id}/approve`,
      tokens.adminReviewer,
      'POST',
      {},
    );
    assert.equal(afterPermRevoke.status, 403);

    await db.course.update({
      where: { id: certCourse.id },
      data: { status: 'ARCHIVED' },
    });
    const archivedAccess = await req(
      `/enrollments/${certCourse.id}/certificate`,
      tokens.outsider,
    );
    assert.equal(archivedAccess.status, 200);
    assert.equal(archivedAccess.body.courseTitle, 'Certified Course');

    const storageDir = path.join(root, 'uploads', 'external-certificates');
    fs.mkdirSync(storageDir, { recursive: true });
    const fileKey = `fl10-test-${randomBytes(4).toString('hex')}.pdf`;
    const filePath = path.join(storageDir, fileKey);
    fs.writeFileSync(filePath, '%PDF-1.4\n');
    createdFiles.push(filePath);
    const extCert = await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: staff.id,
        courseTitle: 'External Staff Cert',
        source: 'EXTERNAL',
        approvalStatus: 'PENDING',
        fileStorageKey: fileKey,
        fileName: 'ext.pdf',
        fileMimeType: 'application/pdf',
        fileSizeBytes: 9,
      },
    });
    assert.equal(
      (await req(`/learner/certificates/${extCert.id}/file`, tokens.outsider))
        .status,
      403,
    );
    assert.equal(
      (await req(`/learner/certificates/${extCert.id}/file`, tokens.staff))
        .status,
      200,
    );
    assert.equal(
      (await req(`/learner/certificates/${extCert.id}/file`, tokens.manager))
        .status,
      200,
    );
    const viewerFileRes = await req(
      `/learner/certificates/${extCert.id}/file`,
      tokens.certViewer,
    );
    assert.equal(viewerFileRes.status, 200);
    assert.equal(viewerFileRes.headers.get('cache-control'), 'private, no-store');

    assert.ok(defaultTpl.id);
    console.log(
      '[PASS] FL-10 comprehensive backend certificate audit verification (12 scenarios)',
    );
  } finally {
    for (const f of createdFiles) {
      try {
        fs.unlinkSync(f);
      } catch {}
    }
    if (app) await app.close();
    await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await cleanup.$disconnect();
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
