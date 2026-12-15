const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async function scenarios(app, db) {
  const { JwtService } = require('@nestjs/jwt');
  const { jwtConstants } = require('../dist/auth/constants');
  const { signSessionToken } = require('./test-auth-token.cjs');
  const {
    INTERNAL_API_KEY_HEADER,
    resolveInternalApiKey,
  } = require('../dist/auth/internal-api-key.guard');
  const internalKey = resolveInternalApiKey();
  const internalHeaders = internalKey
    ? { [INTERNAL_API_KEY_HEADER]: internalKey }
    : {};
  const jwt = new JwtService({ secret: jwtConstants.secret });
  const sysRole =
    (await db.role.findFirst({ where: { isSystemAdmin: true } })) ??
    (await db.role.create({
      data: {
        code: 'phase5-sys-admin',
        name: 'Phase 5 System Admin',
        isSystemAdmin: true,
        level: 1,
      },
    }));
  const admin = await db.user.create({
    data: {
      username: 'settings-admin',
      email: 'admin@test.invalid',
      password: 'unused',
      role: 'admin',
      canAccessConsole: true,
      memberships: {
        create: { organizationId: 'default-academic', role: 'admin' },
      },
      userRoles: {
        create: { roleId: sysRole.id },
      },
    },
  });
  const learner = await db.user.create({
    data: {
      username: 'learner',
      email: 'learner@test.invalid',
      password: 'unused',
      memberships: { create: { organizationId: 'default-academic' } },
    },
  });
  let checks = 0;
  const call = async (method, path, status, body, user = admin) => {
    const bearer = user
      ? await signSessionToken(db, jwt, { sub: user.id })
      : null;
    const res = await fetch((await app.getUrl()) + path, {
      method,
      headers: {
        ...internalHeaders,
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    assert.equal(res.status, status, method + ' ' + path + ' ' + text);
    checks++;
    return text ? JSON.parse(text) : null;
  };
  const settings = '/admin/settings';
  assert.equal(
    (await call('GET', '/site-settings/public', 200, undefined, null)).siteName,
    "Let's Learn LMS",
  );
  await call('GET', settings, 403, undefined, learner);
  await call('GET', settings, 401, undefined, null);
  const initialAdminSettings = await call('GET', settings, 200);
  let expectedUpdatedAt = initialAdminSettings.updatedAt;
  assert.equal(initialAdminSettings.capabilities?.update, true);
  await call('PATCH', settings, 400, { siteName: 'Missing Version' });
  await call('PATCH', settings, 409, {
    siteName: 'Stale Version',
    expectedUpdatedAt: '2020-01-01T00:00:00.000Z',
  });
  await call('PATCH', settings, 400, {
    videoIdleTimeoutSeconds: 59,
    expectedUpdatedAt,
  });
  await call('PATCH', settings, 400, {
    watermarkCustomText: 'x'.repeat(41),
    expectedUpdatedAt,
  });
  await call('PATCH', settings, 400, {
    watermarkFields: ['unsupported'],
    expectedUpdatedAt,
  });
  await call('PATCH', settings, 400, {
    logoUrl: 'javascript:alert(1)',
    expectedUpdatedAt,
  });
  const asset = await db.mediaAsset.create({
    data: {
      originalName: 'logo.png',
      storageKey: `${randomUUID()}.png`,
      mimeType: 'image/png',
      sizeBytes: 1,
    },
  });
  const url = '/media/assets/' + asset.id;
  const savedSettings = await call('PATCH', settings, 200, {
    siteName: 'Training',
    logoUrl: url,
    watermarkFields: ['fullName'],
    watermarkEnabled: true,
    expectedUpdatedAt,
  });
  expectedUpdatedAt = savedSettings.updatedAt;
  const publicSettings = await call(
    'GET',
    '/site-settings/public',
    200,
    undefined,
    null,
  );
  assert.equal(publicSettings.logoUrl, url);
  assert.equal('autoIssueCertificates' in publicSettings, false);
  const { MediaService } = require('../dist/admin/media/media.service');
  const media = app.get(MediaService);
  assert.equal(await media.inUse(asset), true);
  assert.equal(
    (await media.list({})).assets.find((a) => a.id === asset.id).inUse,
    true,
  );
  await call('DELETE', '/admin/media/assets/' + asset.id, 409);
  await call('POST', settings + '/reset-defaults', 400, {});
  const resetSettings = await call('POST', settings + '/reset-defaults', 201, {
    expectedUpdatedAt,
  });
  expectedUpdatedAt = resetSettings.updatedAt;
  assert.equal(await media.inUse(asset), false);
  await call('PATCH', '/admin/notification-settings', 400, {
    notificationEmails: ['bad'],
  });
  await call('PATCH', '/admin/notification-settings', 400, {
    notificationEmails: ['A@test.invalid', 'a@test.invalid'],
  });
  await call('PATCH', '/admin/notification-settings', 400, {
    certReminderDaysBefore: 366,
  });
  await call('PATCH', '/admin/notification-settings', 200, {
    announcementPublished: false,
    notificationEmails: ['contact@test.invalid'],
  });
  await call('PATCH', '/admin/certificates/settings', 200, {
    autoIssueCertificates: false,
  });
  assert.equal(
    (await call('GET', '/admin/certificates/settings', 200))
      .autoIssueCertificates,
    false,
  );
  const afterCertSettings = await call('GET', settings, 200);
  expectedUpdatedAt = afterCertSettings.updatedAt;
  const resetAfterCert = await call('POST', settings + '/reset-defaults', 201, {
    expectedUpdatedAt,
  });
  expectedUpdatedAt = resetAfterCert.updatedAt;
  assert.equal(
    (await call('GET', '/admin/certificates/settings', 200))
      .autoIssueCertificates,
    false,
  );
  for (const kind of ['certificates', 'surveys']) {
    const route = '/admin/' + kind + '/templates';
    const defaults = await call('GET', route, 200);
    assert.equal(defaults.filter((t) => t.isDefault).length, 1);
    const defaultId = defaults.find((t) => t.isDefault).id;
    await call('DELETE', route + '/' + defaultId, 409);
    await call('PATCH', route + '/' + defaultId + '/archive', 409, {});
    await call('POST', route, 400, { nameI18n: { invalid: 'x' } });
    const created = await call('POST', route, 201, {
      nameI18n: { en: 'Template' },
      ...(kind === 'certificates'
        ? { backgroundUrl: url, configJson: { color: 'red' } }
        : { questionsJson: [{ prompt: 'Rate this' }] }),
    });
    if (kind === 'certificates') {
      assert.equal(await media.inUse(asset), true);
      assert.equal(
        (await media.list({})).assets.find((a) => a.id === asset.id).inUse,
        true,
      );
    }
    await call('PATCH', route + '/' + created.id, 200, {
      nameI18n: { vi: 'Updated' },
    });
    await call('PATCH', route + '/' + created.id + '/set-default', 200, {});
    assert.equal(
      (await call('GET', route, 200)).filter((t) => t.isDefault).length,
      1,
    );
    await call('PATCH', route + '/' + defaultId + '/archive', 200, {});
    await call('PATCH', route + '/' + defaultId + '/set-default', 409, {});
    await call('DELETE', route + '/' + defaultId, 200);
  }
  const certCourse = await db.course.create({
    data: {
      organizationId: 'default-academic',
      authorId: admin.id,
      title: 'Training',
      price: 0,
      status: 'PUBLISHED',
      isPublic: true,
      certificationEnabled: true,
      lessons: {
        create: {
          title: 'Lesson 1',
          order: 1,
          content: 'Content',
        },
      },
    },
    include: { lessons: true },
  });
  await db.enrollment.create({
    data: {
      userId: learner.id,
      courseId: certCourse.id,
      status: 'ACTIVE',
    },
  });
  await db.videoProgress.create({
    data: {
      userId: learner.id,
      lessonId: certCourse.lessons[0].id,
      courseId: certCourse.id,
      completed: true,
      watchTime: 60,
    },
  });
  const cert = await db.certificate.create({
    data: {
      organizationId: 'default-academic',
      userId: learner.id,
      courseId: certCourse.id,
      courseTitle: 'Training',
      approvalStatus: 'PENDING',
    },
  });
  await call(
    'POST',
    '/admin/certificates/approvals/' + cert.id + '/approve',
    201,
    { reviewNote: 'OK' },
  );
  await call(
    'POST',
    '/admin/certificates/approvals/' + cert.id + '/reject',
    409,
    {},
  );
  const approved = await db.certificate.findUniqueOrThrow({
    where: { id: cert.id },
  });
  assert.ok(approved.issuedAt && approved.reviewedAt);
  assert.equal(approved.approvedById, admin.id);
  const otherOrg = await db.organization.create({ data: { name: 'Private' } });
  const privateCert = await db.certificate.create({
    data: {
      organizationId: otherOrg.id,
      userId: learner.id,
      courseId: 'private',
      courseTitle: 'Private',
    },
  });
  assert.equal(privateCert.approvalStatus, 'APPROVED');
  await call(
    'POST',
    '/admin/certificates/approvals/' + privateCert.id + '/approve',
    404,
    {},
  );
  assert.equal(
    (
      await call(
        'GET',
        '/admin/certificates/approvals?status=ALL&search=Training',
        200,
      )
    ).items.length,
    1,
  );
  const rejected = await db.certificate.create({
    data: {
      organizationId: 'default-academic',
      userId: learner.id,
      courseId: 'test',
      courseTitle: 'Training',
      approvalStatus: 'PENDING',
    },
  });
  await call(
    'POST',
    '/admin/certificates/approvals/' + rejected.id + '/reject',
    201,
    { reviewNote: 'No' },
  );
  const route = '/admin/announcements';
  await call('POST', route, 400, {
    title: 'Bad',
    contentHtml: 'Hi',
    targetType: 'CUSTOM',
    targetUserIds: ['missing'],
  });
  const announcement = await call('POST', route, 201, {
    title: 'Notice',
    contentHtml:
      '<p onclick="bad()">Hello</p><script>alert(1)</script><iframe src=x></iframe><a href="javascript:bad()">link</a>',
    targetType: 'CUSTOM',
    targetUserIds: [learner.id],
    publishNow: true,
  });
  assert.equal(announcement.status, 'PUBLISHED');
  assert.doesNotMatch(
    announcement.contentHtml,
    /<script|<iframe|onclick|javascript:/i,
  );
  const notices = await db.notification.findMany({
    where: { kind: 'announcement' },
  });
  assert.equal(notices.length, 1);
  assert.equal(notices[0].userId, learner.id);
  assert.equal(notices[0].emailStatus, 'disabled');
  await call('POST', route + '/' + announcement.id + '/publish', 201, {});
  assert.equal(
    await db.notification.count({ where: { kind: 'announcement' } }),
    1,
  );
  await call('PATCH', route + '/' + announcement.id, 409, {
    contentHtml: 'Changed',
  });
  const listed = await call('GET', route + '?status=PUBLISHED', 200);
  assert.equal(listed.items[0].creator.id, admin.id);
  assert.equal(listed.items[0].targets.users[0].id, learner.id);
  await call('DELETE', route + '/' + announcement.id, 200);
  const draft = await call('POST', route, 201, {
    title: 'Draft',
    contentHtml: '<b>Draft</b>',
  });
  await call('PATCH', route + '/' + draft.id, 200, {
    contentHtml: '<img src=x onerror=bad()>Safe',
  });
  await call('PATCH', '/admin/notification-settings', 200, {
    announcementPublished: true,
  });
  process.env.EMAIL_ENABLED = 'true';
  await call('POST', route + '/' + draft.id + '/publish', 201, {});
  assert.equal(
    await db.notification.count({
      where: { kind: 'announcement', emailStatus: 'pending' },
    }),
    2,
  );
  process.env.EMAIL_ENABLED = 'false';
  await call('DELETE', route + '/' + draft.id, 200);
  assert.equal(
    await db.notification.count({
      where: { kind: 'announcement', emailStatus: 'pending' },
    }),
    0,
  );
  console.log(JSON.stringify({ passed: true, checks, phase: 5 }));
};
