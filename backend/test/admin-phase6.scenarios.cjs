const assert = require('node:assert/strict');
module.exports = async (app, db, { sourceApp = false } = {}) => {
  const { JwtService } = require('@nestjs/jwt');
  const { jwtConstants } = require('../dist/auth/constants');
  const { signSessionToken } = require('./test-auth-token.cjs');
  const jwt = new JwtService({ secret: jwtConstants.secret });
  const admin = await db.user.create({
    data: {
      username: 'admin6',
      email: 'admin6@test.invalid',
      password: 'unused',
      role: 'admin',
      memberships: { create: { organizationId: 'default-academic' } },
    },
  });
  const user = await db.user.create({
    data: {
      username: '=SUM(1)',
      email: 'user6@test.invalid',
      employeeCode: 'EMP-001',
      password: 'unused',
      memberships: { create: { organizationId: 'default-academic' } },
    },
  });
  const role = await db.role.create({
    data: {
      code: 'telemetry',
      nameI18n: { en: 'Telemetry' },
      level: 3,
      permissions: {
        dashboard: { view: true },
        audit_log: { view: true },
        email_log: { view: true },
      },
    },
  });
  const delegate = await db.user.create({
    data: {
      username: 'delegate',
      email: 'delegate@test.invalid',
      password: 'unused',
      canAccessConsole: true,
      userRoles: { create: { roleId: role.id } },
      memberships: { create: { organizationId: 'default-academic' } },
    },
  });
  const org = await db.organization.create({ data: { name: 'Private' } });
  const outsider = await db.user.create({
    data: {
      username: 'outside',
      email: 'outside@test.invalid',
      employeeCode: 'EMP-PRIVATE',
      password: 'unused',
      memberships: { create: { organizationId: org.id } },
    },
  });
  const unit = await db.orgUnit.findFirstOrThrow();
  await db.user.update({
    where: { id: user.id },
    data: { orgUnitId: unit.id },
  });
  await db.user.update({
    where: { id: delegate.id },
    data: { orgUnitId: unit.id },
  });
  let checks = 0;
  async function call(method, path, status, body, actor = admin) {
    const bearer = actor
      ? await signSessionToken(db, jwt, { sub: actor.id })
      : null;
    const res = await fetch((await app.getUrl()) + path, {
      method,
      headers: {
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = Buffer.from(await res.arrayBuffer()).toString('utf8');
    assert.equal(res.status, status, path + ' ' + text);
    checks++;
    return res.headers.get('content-type')?.includes('application/json')
      ? JSON.parse(text)
      : text;
  }
  for (const path of [
    '/admin/audit-logs',
    '/admin/overview/summary',
    '/admin/email-logs',
  ]) {
    await call('GET', path, 401, undefined, null);
    await call('GET', path, 403, undefined, user);
    await call('GET', path, 200, undefined, delegate);
  }
  const emptySummary = await call(
    'GET',
    '/admin/overview/summary?days=90&refresh=true',
    200,
  );
  assert.deepEqual(emptySummary.trainingKpis, {
    totalEnrollments: 0,
    completedEnrollments: 0,
    completionRate: 0,
    totalAttempts: 0,
    passedAttempts: 0,
    passRate: 0,
    averageScore: 0,
    activeLearnersToday: 0,
    topUnits: [],
  });
  assert.deepEqual(emptySummary.actionAlerts, {
    pendingCertificates: 0,
    pendingEnrollments: 0,
    failedLogins24h: 0,
  });
  const course = await db.course.create({
    data: { title: '=COURSE', price: 0, authorId: admin.id },
  });
  const privateCourse = await db.course.create({
    data: {
      title: 'Private',
      price: 0,
      authorId: admin.id,
      organizationId: org.id,
    },
  });
  const lesson = await db.lesson.create({
    data: { courseId: course.id, title: '=CHAPTER', order: 0 },
  });
  const otherLesson = await db.lesson.create({
    data: { courseId: privateCourse.id, title: 'Private', order: 0 },
  });
  await db.enrollment.createMany({
    data: [
      { userId: user.id, courseId: course.id, progress: 50 },
      { userId: delegate.id, courseId: course.id, progress: 100 },
      { userId: outsider.id, courseId: privateCourse.id, progress: 100 },
    ],
  });
  await db.videoProgress.createMany({
    data: [
      {
        userId: user.id,
        courseId: course.id,
        lessonId: lesson.id,
        watchTime: 120,
        viewCount: 3,
      },
      {
        userId: outsider.id,
        courseId: privateCourse.id,
        lessonId: otherLesson.id,
        watchTime: 9999,
        viewCount: 99,
      },
    ],
  });
  const assessment = await db.assessment.create({
    data: {
      title: '=QUIZ',
      courseLinks: { create: { courseId: course.id, placement: 'PRE_COURSE' } },
    },
  });
  await db.assessmentAttempt.create({
    data: {
      assessmentId: assessment.id,
      userId: user.id,
      answersJson: [],
      score: 80,
      maxScore: 100,
      passed: true,
    },
  });
  await db.assessmentAttempt.create({
    data: {
      assessmentId: assessment.id,
      userId: delegate.id,
      answersJson: [],
      score: 50,
      maxScore: 100,
      passed: false,
    },
  });
  await db.aiUsageLog.createMany({
    data: [
      {
        userId: user.id,
        courseId: course.id,
        feature: 'COURSE_WIZARD',
        model: 'test',
        points: 2,
        totalTokens: 20000,
      },
      {
        userId: outsider.id,
        courseId: privateCourse.id,
        feature: 'QUESTION_GEN',
        model: 'test',
        points: 999,
      },
    ],
  });
  await db.mediaAsset.create({
    data: {
      originalName: 'test',
      storageKey: 'test',
      mimeType: 'video/mp4',
      sizeBytes: 1024,
    },
  });
  await db.auditLog.deleteMany({});
  await db.auditLog.createMany({
    data: [
      {
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        status: 'FAILED',
        ipAddress: '127.0.0.9',
        actorEmail: user.email,
      },
      {
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        status: 'FAILED',
        ipAddress: '127.0.0.9',
        actorEmail: delegate.email,
      },
      {
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        status: 'FAILED',
        ipAddress: '127.0.0.10',
        actorEmail: outsider.email,
      },
      { action: 'AUTH.LOGIN', resourceType: 'Auth', actorId: user.id },
      { action: 'COURSE.VIEW', resourceType: 'Course', actorId: user.id },
      {
        action: 'COURSE.CREATE',
        resourceType: 'Course',
        actorId: admin.id,
        httpMethod: 'POST',
      },
    ],
  });
  const pendingCertificate = await db.certificate.create({
    data: {
      organizationId: 'default-academic',
      userId: user.id,
      courseId: course.id,
      courseTitle: course.title,
      approvalStatus: 'PENDING',
    },
  });
  const privateCertificate = await db.certificate.create({
    data: {
      organizationId: org.id,
      userId: outsider.id,
      courseId: privateCourse.id,
      courseTitle: privateCourse.title,
      approvalStatus: 'PENDING',
    },
  });
  const pendingRequest = await db.enrollmentRequest.create({
    data: { userId: user.id, courseId: course.id },
  });
  const privateRequest = await db.enrollmentRequest.create({
    data: { userId: outsider.id, courseId: privateCourse.id },
  });
  const summary = await call(
    'GET',
    '/admin/overview/summary?days=14&refresh=true',
    200,
  );
  assert.equal(summary.orgHeadline.totalUsers, 3);
  assert.equal(summary.orgHeadline.totalRoles, await db.role.count());
  assert.equal(
    summary.orgSnapshot.byRole.find((r) => r.roleId === role.id).count,
    1,
  );
  assert.equal(
    summary.orgSnapshot.byUnit.find((u) => u.unitId === unit.id).count,
    2,
  );
  assert.equal(summary.aiTokens.usedPoints, 2);
  assert.equal(summary.aiTokens.breakdownByFeature[0].tokens, 20000);
  assert.equal(summary.aiTokens.trend7d.length, 7);
  assert.equal(summary.mediaStorage.totalBytes, 1024);
  assert.equal(summary.videoStreaming.totalMinutes, 2);
  assert.equal(summary.videoStreaming.activeViewers, 1);
  assert.equal(summary.security.failedLogins24h, 2);
  assert.equal(summary.security.distinctFailedIps24h, 1);
  assert.ok(summary.security.writeEvents7d >= 1);
  assert.equal(summary.activeUsersChart.day.length, 7);
  assert.equal(summary.activeUsersChart.week.length, 8);
  assert.equal(summary.activeUsersChart.month.length, 12);
  assert.equal(summary.activeUsersChart.day[6].count, 2);
  assert.equal(summary.trainingKpis.totalEnrollments, 2);
  assert.equal(summary.trainingKpis.completedEnrollments, 1);
  assert.equal(summary.trainingKpis.completionRate, 50);
  assert.equal(summary.trainingKpis.totalAttempts, 2);
  assert.equal(summary.trainingKpis.passedAttempts, 1);
  assert.equal(summary.trainingKpis.passRate, 50);
  assert.equal(summary.trainingKpis.averageScore, 65);
  assert.equal(summary.trainingKpis.activeLearnersToday, 2);
  assert.equal(summary.trainingKpis.topUnits[0].id, unit.id);
  assert.equal(summary.trainingKpis.topUnits[0].memberCount, 2);
  assert.equal(summary.trainingKpis.topUnits[0].completionRate, 50);
  assert.deepEqual(summary.actionAlerts, {
    pendingCertificates: 1,
    pendingEnrollments: 1,
    failedLogins24h: 2,
  });
  assert.equal(pendingCertificate.approvalStatus, 'PENDING');
  assert.equal(privateCertificate.approvalStatus, 'PENDING');
  assert.equal(pendingRequest.status, 'PENDING');
  assert.equal(privateRequest.status, 'PENDING');
  await db.enrollment.create({
    data: { userId: admin.id, courseId: course.id, progress: 100 },
  });
  const cachedSummary = await call(
    'GET',
    '/admin/overview/summary?days=14',
    200,
  );
  assert.equal(cachedSummary.trainingKpis.totalEnrollments, 2);
  const refreshedSummary = await call(
    'GET',
    '/admin/overview/summary?days=14&refresh=true',
    200,
  );
  assert.equal(refreshedSummary.trainingKpis.totalEnrollments, 3);
  assert.equal(refreshedSummary.trainingKpis.completedEnrollments, 2);
  assert.equal(refreshedSummary.trainingKpis.completionRate, 66.7);
  await call('GET', '/admin/overview/summary?days=90', 200);
  await call('GET', '/admin/overview/summary?days=8', 400);
  await call('GET', '/admin/overview/summary?days=8', 400);
  for (const name of [
    'progress',
    'assessments',
    'units',
    'repeat-views',
    'satisfaction',
  ]) {
    const path = '/admin/overview/reports/' + name;
    const report = await call('GET', path, 200);
    assert.ok(report.pagination.totalPages >= 1);
    if (name === 'satisfaction')
      assert.deepEqual(report.summary, {
        averageRating: 0,
        npsScore: 0,
        totalResponses: 0,
      });
    else assert.ok(report.items.length >= 1);
    const csv = await call('GET', path + '/export.csv', 200);
    assert.ok(csv.startsWith('\ufeff'));
    assert.ok(csv.includes('employeeCode'));
    assert.ok(csv.includes('orgUnitName'));
    if (['progress', 'assessments', 'repeat-views'].includes(name))
      assert.ok(csv.includes("'=SUM(1)"));
    await call('GET', path + '?page=0', 400);
  }
  const progressByCode = await call(
    'GET',
    '/admin/overview/reports/progress?search=EMP-001',
    200,
  );
  assert.equal(progressByCode.items.length, 1);
  assert.equal(progressByCode.items[0].employeeCode, 'EMP-001');
  assert.deepEqual(progressByCode.items[0].orgUnitName, unit.nameI18n);
  assert.equal(
    (
      await call(
        'GET',
        '/admin/overview/reports/progress?search=EMP-PRIVATE',
        200,
      )
    ).items.length,
    0,
  );
  const attemptsByCode = await call(
    'GET',
    '/admin/overview/reports/assessments?search=EMP-001',
    200,
  );
  assert.equal(attemptsByCode.items.length, 1);
  assert.equal(attemptsByCode.items[0].employeeCode, 'EMP-001');
  const repeatViewsByCode = await call(
    'GET',
    '/admin/overview/reports/repeat-views?search=EMP-001',
    200,
  );
  assert.equal(repeatViewsByCode.items.length, 1);
  assert.equal(repeatViewsByCode.items[0].employeeCode, 'EMP-001');
  assert.equal(
    (
      await call(
        'GET',
        '/admin/overview/reports/progress?courseId=' + privateCourse.id,
        200,
      )
    ).items.length,
    0,
  );
  assert.equal(
    (
      await call(
        'GET',
        '/admin/overview/reports/progress?mode=chapter&orgUnitId=' + unit.id,
        200,
      )
    ).items[0].chapterId,
    lesson.id,
  );
  assert.equal(
    (await call('GET', '/admin/overview/reports/repeat-views?minViews=4', 200))
      .items.length,
    0,
  );
  assert.equal(
    (
      await call(
        'GET',
        '/admin/overview/reports/assessments?status=FAILED',
        200,
      )
    ).items.length,
    1,
  );
  const createMail = (organizationId, status, deliveryStatus = null) =>
    db.notification.create({
      data: {
        organizationId,
        recipient: '=FORMULA',
        kind: 'announcement',
        dedupeKey: Math.random().toString(),
        subject: '=SUBJECT',
        message: 'text',
        emailStatus: status,
        deliveryStatus,
      },
    });
  const failed = await createMail('default-academic', 'failed');
  const sent = await createMail('default-academic', 'sent', 'delivered');
  const privateMail = await createMail(org.id, 'failed');
  const list = await call('GET', '/admin/email-logs', 200);
  assert.deepEqual(list.summary, {
    sent: 1,
    failed: 1,
    delivered: 1,
    bounced: 0,
  });
  assert.equal(list.pagination.total, 2);
  assert.equal(
    (
      await call(
        'GET',
        '/admin/email-logs?status=sent&deliveryStatus=delivered&recipient=FORMULA',
        200,
      )
    ).items[0].id,
    sent.id,
  );
  assert.ok(
    (await call('GET', '/admin/email-logs/export.csv', 200)).includes(
      "'=FORMULA",
    ),
  );
  await call('POST', '/admin/email-logs/' + privateMail.id + '/retry', 404, {});
  await call('POST', '/admin/email-logs/' + sent.id + '/retry', 409, {});
  await call('POST', '/admin/email-logs/' + failed.id + '/retry', 201, {});
  assert.equal(
    (await db.notification.findUniqueOrThrow({ where: { id: failed.id } }))
      .emailStatus,
    'pending',
  );
  await call('POST', '/admin/email-logs/' + failed.id + '/retry', 409, {});
  const { NotificationsService } = sourceApp
    ? require('../src/organizations/notifications.service')
    : require('../dist/organizations/notifications.service');
  const worker = app.get(NotificationsService);
  const old = worker.transport;
  process.env.EMAIL_ENABLED = 'true';
  process.env.SMTP_HOST = 'mock';
  process.env.SMTP_FROM = 'mock@test.invalid';
  worker.eligible = async () => true;
  worker.transport = {
    sendMail: async () => ({ response: '250 2.0.0 OK\r\npassword=secret' }),
    close() {},
  };
  await worker.dispatch();
  const delivered = await db.notification.findUniqueOrThrow({
    where: { id: failed.id },
  });
  assert.equal(delivered.deliveryStatus, 'delivered');
  assert.doesNotMatch(delivered.smtpResponse, /secret|\r|\n/);
  worker.transport = old;
  process.env.EMAIL_ENABLED = 'false';
  console.log(JSON.stringify({ passed: true, phase: 6, checks }));
};
