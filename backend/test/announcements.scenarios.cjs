const assert = require('node:assert/strict');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');

async function verifyAnnouncements(app, db, secret, announcements) {
  const base = await app.getUrl();
  const jwt = new JwtService({ secret });
  let checks = 0;
  const equal = (actual, expected, message) => {
    assert.deepEqual(actual, expected, message);
    checks++;
  };
  const truthy = (value, message) => {
    assert.ok(value, message);
    checks++;
  };
  const makeUser = (username, extra = {}) =>
    db.user.create({
      data: {
        username,
        email: `${username}@test.invalid`,
        password: 'never-exposed',
        ...extra,
      },
    });
  const api = async (method, path, body, expected = 200, actor = admin.id) => {
    const bearer = actor
      ? await signSessionToken(db, jwt, { sub: actor })
      : null;
    const response = await fetch(`${base}/admin/announcements${path}`, {
      method,
      headers: {
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
    return data;
  };

  const admin = await makeUser('ann-live-admin', {
    role: 'admin',
    memberships: {
      create: { organizationId: 'default-academic', role: 'admin' },
    },
  });
  const learner = await makeUser('ann-live-learner', {
    firstName: 'Live',
    lastName: 'Learner',
    employeeCode: 'ANN-LIVE-001',
    memberships: {
      create: { organizationId: 'default-academic', role: 'learner' },
    },
  });
  const inactive = await makeUser('ann-live-inactive', { active: false });
  const optionActive = await makeUser('ann-option-active');
  await makeUser('ann-option-inactive', { active: false });
  await db.user.createMany({
    data: Array.from({ length: 501 }, (_, index) => {
      const username = `ann-limit-${String(index).padStart(3, '0')}`;
      return {
        username,
        email: `${username}@test.invalid`,
        password: 'never-exposed',
      };
    }),
  });
  const unit = await db.orgUnit.create({
    data: {
      code: 'ANN-LIVE-UNIT',
      nameI18n: { vi: 'Đơn vị kiểm thử', en: 'Test unit', 'zh-TW': '測試單位' },
    },
  });
  const inactiveUnit = await db.orgUnit.create({
    data: {
      code: 'ANN-LIVE-INACTIVE-UNIT',
      nameI18n: { en: 'Inactive unit' },
      active: false,
    },
  });
  const role = await db.role.create({
    data: {
      code: 'ann-live-role',
      nameI18n: { en: 'Announcement test role' },
      level: 2,
      permissions: {},
    },
  });
  await db.notificationSettings.upsert({
    where: { id: 'default' },
    create: { id: 'default', announcementPublished: true },
    update: { announcementPublished: true },
  });

  const options = await api(
    'GET',
    '/target-options?search=ann-option-active',
  );
  equal(Object.keys(options).sort(), ['orgUnits', 'roles', 'users']);
  equal(
    Object.keys(options.orgUnits[0]).sort(),
    ['code', 'id', 'nameI18n', 'parentId'],
  );
  equal(options.orgUnits.some((item) => item.id === inactiveUnit.id), false);
  equal(
    Object.keys(options.roles.find((item) => item.id === role.id)).sort(),
    ['code', 'id', 'level', 'nameI18n'],
  );
  equal(options.users.length, 1);
  equal(options.users[0].id, optionActive.id);
  equal(
    Object.keys(options.users[0]).sort(),
    ['employeeCode', 'firstName', 'id', 'lastName', 'username'],
  );
  const cappedOptions = await api('GET', '/target-options');
  truthy(cappedOptions.users.length <= 500, 'Target options exceeded 500 users');
  equal(cappedOptions.users.some((item) => item.id === inactive.id), false);
  await api('GET', '/target-options', undefined, 403, learner.id);
  await api('GET', '/target-options', undefined, 401, null);

  const draft = await api(
    'POST',
    '',
    {
      title: 'Announcement Live Draft',
      contentHtml: '<p>Draft content</p><script>alert(1)</script>',
      targetType: 'ALL',
      publishNow: false,
    },
    201,
  );
  equal(draft.status, 'DRAFT');
  equal(draft.contentHtml.includes('<script'), false);
  const editedDraft = await api(
    'PATCH',
    `/${draft.id}`,
    { title: 'Announcement Live Draft edited' },
    200,
  );
  equal(editedDraft.status, 'DRAFT');

  const now = Date.now();
  await api(
    'POST',
    '',
    {
      title: 'Invalid past schedule',
      contentHtml: '<p>Invalid</p>',
      scheduledAt: new Date(now - 1000).toISOString(),
    },
    400,
  );
  await api(
    'POST',
    '',
    {
      title: 'Invalid expiry',
      contentHtml: '<p>Invalid</p>',
      expiresAt: new Date(now - 1000).toISOString(),
    },
    400,
  );
  await api(
    'POST',
    '',
    {
      title: 'Invalid empty custom target',
      contentHtml: '<p>Invalid</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [],
      targetRoleIds: [],
      targetUserIds: [],
    },
    400,
  );

  const scheduledAt = new Date(Date.now() + 5 * 60_000);
  const expiresAt = new Date(scheduledAt.getTime() + 60 * 60_000);
  const scheduled = await api(
    'POST',
    '',
    {
      title: 'Announcement Live Scheduled',
      contentHtml: '<p>Scheduled content</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [unit.id],
      targetRoleIds: [role.id],
      targetUserIds: [learner.id],
      scheduledAt: scheduledAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      pinned: true,
      sendEmail: true,
      publishNow: false,
    },
    201,
  );
  equal(scheduled.status, 'SCHEDULED');
  const editedSchedule = await api(
    'PATCH',
    `/${scheduled.id}`,
    { title: 'Announcement Live Scheduled' },
    200,
  );
  equal(editedSchedule.status, 'SCHEDULED');
  const scheduledForUnpublish = await api(
    'POST',
    '',
    {
      title: 'Schedule cancellation',
      contentHtml: '<p>Cancel schedule</p>',
      scheduledAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    },
    201,
  );
  await api(
    'POST',
    `/${scheduledForUnpublish.id}/unpublish`,
    undefined,
    201,
  );
  equal(
    (
      await db.announcement.findUniqueOrThrow({
        where: { id: scheduledForUnpublish.id },
      })
    ).status,
    'UNPUBLISHED',
  );
  const editedUnpublished = await api(
    'PATCH',
    `/${scheduledForUnpublish.id}`,
    { title: 'Schedule cancellation edited' },
    200,
  );
  equal(editedUnpublished.status, 'DRAFT');
  await db.announcement.update({
    where: { id: scheduled.id },
    data: { scheduledAt: new Date(Date.now() - 1000) },
  });
  await Promise.all([
    announcements.syncScheduled(),
    announcements.syncScheduled(),
  ]);
  const publishedScheduled = await db.announcement.findUniqueOrThrow({
    where: { id: scheduled.id },
  });
  equal(publishedScheduled.status, 'PUBLISHED');
  equal(publishedScheduled.scheduledAt, null);
  const scheduledNotification = await db.notification.findUniqueOrThrow({
    where: { dedupeKey: `announcement:${scheduled.id}:${learner.id}` },
  });
  equal(scheduledNotification.emailStatus, 'pending');

  const duplicate = await api(
    'POST',
    `/${scheduled.id}/duplicate`,
    undefined,
    201,
  );
  equal(duplicate.status, 'DRAFT');
  equal(duplicate.title, scheduled.title);
  equal(duplicate.contentHtml, scheduled.contentHtml);
  equal(duplicate.targetType, 'CUSTOM');
  equal(duplicate.targetOrgUnitIds, [unit.id]);
  equal(duplicate.targetRoleIds, [role.id]);
  equal(duplicate.targetUserIds, [learner.id]);
  equal(duplicate.pinned, true);
  equal(duplicate.sendEmail, true);
  equal(duplicate.scheduledAt, null);
  equal(duplicate.expiresAt, null);
  equal(duplicate.publishedAt, null);

  const toUnpublish = await api(
    'POST',
    '',
    {
      title: 'Announcement Live Unpublished',
      contentHtml: '<p>Publish then unpublish</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner.id],
      publishNow: true,
      sendEmail: true,
    },
    201,
  );
  equal(toUnpublish.status, 'PUBLISHED');
  await api(
    'PATCH',
    `/${toUnpublish.id}`,
    { title: 'Must not edit published' },
    409,
  );
  equal(
    (
      await db.notification.findUniqueOrThrow({
        where: { dedupeKey: `announcement:${toUnpublish.id}:${learner.id}` },
      })
    ).emailStatus,
    'pending',
  );
  await api('POST', `/${toUnpublish.id}/unpublish`, undefined, 201);
  equal(
    (
      await db.notification.findUniqueOrThrow({
        where: { dedupeKey: `announcement:${toUnpublish.id}:${learner.id}` },
      })
    ).emailStatus,
    'cancelled',
  );

  const settingOff = await db.notificationSettings.update({
    where: { id: 'default' },
    data: { announcementPublished: false },
  });
  truthy(settingOff);
  const settingsDisabled = await api(
    'POST',
    '',
    {
      title: 'Settings email disabled',
      contentHtml: '<p>Settings gate</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner.id],
      publishNow: true,
      sendEmail: true,
    },
    201,
  );
  equal(
    (
      await db.notification.findUniqueOrThrow({
        where: {
          dedupeKey: `announcement:${settingsDisabled.id}:${learner.id}`,
        },
      })
    ).emailStatus,
    'disabled',
  );
  await db.notificationSettings.update({
    where: { id: 'default' },
    data: { announcementPublished: true },
  });
  const emailOff = await api(
    'POST',
    '',
    {
      title: 'Email flag disabled',
      contentHtml: '<p>Email gate</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner.id],
      publishNow: true,
      sendEmail: false,
    },
    201,
  );
  equal(
    (
      await db.notification.findUniqueOrThrow({
        where: { dedupeKey: `announcement:${emailOff.id}:${learner.id}` },
      })
    ).emailStatus,
    'disabled',
  );

  const list = await api(
    'GET',
    '?search=Announcement%20Live&page=1&pageSize=50&status=ALL',
  );
  equal(list.counts, {
    DRAFT: 2,
    SCHEDULED: 0,
    PUBLISHED: 1,
    UNPUBLISHED: 1,
    total: 4,
  });
  equal(list.pagination.total, 4);
  const custom = list.items.find((item) => item.id === scheduled.id);
  truthy(custom, 'Scheduled announcement missing from list');
  equal(custom.targets.orgUnits.map((item) => item.id), [unit.id]);
  equal(custom.targets.roles.map((item) => item.id), [role.id]);
  equal(custom.targets.users.map((item) => item.id), [learner.id]);
  await api('POST', `/${scheduled.id}/unpublish`, undefined, 201);
  equal(
    (
      await db.notification.findUniqueOrThrow({
        where: { dedupeKey: `announcement:${scheduled.id}:${learner.id}` },
      })
    ).emailStatus,
    'cancelled',
  );

  const expiredNotice = await api(
    'POST',
    '',
    {
      title: 'Expired learner notice',
      contentHtml: '<p>Expired</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner.id],
      publishNow: true,
    },
    201,
  );
  await db.announcement.update({
    where: { id: expiredNotice.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await db.organization.update({
    where: { id: 'default-academic' },
    data: { modules: JSON.stringify(['certifications', 'reminders']) },
  });
  await db.notification.create({
    data: {
      organizationId: 'default-academic',
      userId: learner.id,
      recipient: learner.email,
      kind: 'other',
      dedupeKey: 'announcements-test:other-notice',
      subject: 'Unrelated notice',
      message: 'Keep this notice',
      emailStatus: 'disabled',
    },
  });
  const learnerNoticesResponse = await fetch(
    `${base}/organizations/default-academic/notifications`,
    { headers: { Authorization: `Bearer ${await signSessionToken(db, jwt, { sub: learner.id })}` } },
  );
  equal(learnerNoticesResponse.status, 200);
  const learnerNotices = await learnerNoticesResponse.json();
  equal(
    learnerNotices.some((notice) => notice.subject === expiredNotice.title),
    false,
  );
  truthy(
    learnerNotices.some((notice) => notice.subject === scheduled.title),
    'Unexpired announcement notification was hidden',
  );
  truthy(
    learnerNotices.some((notice) => notice.subject === 'Unrelated notice'),
    'Non-announcement notification was hidden',
  );

  return checks;
}

module.exports = { verifyAnnouncements };
