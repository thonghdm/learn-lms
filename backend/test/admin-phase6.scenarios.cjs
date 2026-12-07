const assert = require('node:assert/strict');
module.exports = async (app, db) => {
  const { JwtService } = require('@nestjs/jwt');
  const { jwtConstants } = require('../dist/auth/constants');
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
      password: 'unused',
      memberships: { create: { organizationId: org.id } },
    },
  });
  const unit = await db.orgUnit.findFirstOrThrow();
  await db.user.update({
    where: { id: user.id },
    data: { orgUnitId: unit.id },
  });
  let checks = 0;
  async function call(method, path, status, body, actor = admin) {
    const res = await fetch((await app.getUrl()) + path, {
      method,
      headers: {
        ...(actor
          ? { Authorization: 'Bearer ' + jwt.sign({ sub: actor.id }) }
          : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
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
  await db.auditLog.createMany({
    data: [
      {
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        status: 'FAILED',
        ipAddress: '127.0.0.9',
      },
      {
        action: 'AUTH.LOGIN_FAILED',
        resourceType: 'Auth',
        status: 'FAILED',
        ipAddress: '127.0.0.9',
      },
      { action: 'AUTH.LOGIN', resourceType: 'Auth', actorId: user.id },
      {
        action: 'COURSE.CREATE',
        resourceType: 'Course',
        actorId: admin.id,
        httpMethod: 'POST',
      },
    ],
  });
  const summary = await call('GET', '/admin/overview/summary?days=14', 200);
  assert.equal(summary.orgHeadline.totalUsers, 3);
  assert.equal(
    summary.orgSnapshot.byRole.find((r) => r.roleId === role.id).count,
    1,
  );
  assert.equal(
    summary.orgSnapshot.byUnit.find((u) => u.unitId === unit.id).count,
    1,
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
  assert.ok(summary.activeUsersChart.day.some((d) => d.count >= 1));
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
    if (['progress', 'assessments', 'repeat-views'].includes(name))
      assert.ok(csv.includes("'=SUM(1)"));
    await call('GET', path + '?page=0', 400);
  }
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
    0,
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
  const {
    NotificationsService,
  } = require('../dist/organizations/notifications.service');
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
