const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');

async function verifyOrgUnitTransfers(app, db, secret, transfers) {
  const base = await app.getUrl();
  const jwt = new JwtService({ secret });
  let checks = 0;
  const equal = (actual, expected, message) => {
    assert.deepEqual(actual, expected, message);
    checks++;
  };
  const day = (offset) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const date = (offset) => new Date(`${day(offset)}T00:00:00.000Z`);
  const makeUnit = (code, extra = {}) =>
    db.orgUnit.create({
      data: { code, nameI18n: { vi: code, en: code, 'zh-TW': code }, ...extra },
    });
  const a = await makeUnit('TRANSFER-A'),
    b = await makeUnit('TRANSFER-B'),
    c = await makeUnit('TRANSFER-C');
  const inactive = await makeUnit('TRANSFER-OFF', { active: false });
  const makeUser = (username, extra = {}) =>
    db.user.create({
      data: {
        username,
        email: `${username}@test.invalid`,
        password: 'never-exposed',
        orgUnitId: a.id,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: extra.role === 'admin' ? 'admin' : 'learner',
            active: true,
          },
        },
        ...extra,
      },
    });
  const sysAdminRole = await db.role.findFirstOrThrow({
    where: { isSystemAdmin: true },
  });
  const admin = await makeUser('transfer-admin', {
    role: 'admin',
    canAccessConsole: true,
    orgUnitId: null,
    userRoles: { create: { roleId: sysAdminRole.id } },
  });
  const request = async (method, path, body, as = admin.id) => {
    const bearer = as ? await signSessionToken(db, jwt, { sub: as }) : null;
    const response = await fetch(`${base}/admin/org-units${path}`, {
      method,
      headers: {
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(process.env.INTERNAL_API_KEY
          ? { 'x-internal-api-key': process.env.INTERNAL_API_KEY }
          : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    // Decode the HTTP response in the same realm as the fixture when run by Jest.
    const payload = JSON.parse(await response.text());
    equal(
      JSON.stringify(payload).includes('never-exposed'),
      false,
      'Password leaked',
    );
    return { status: response.status, body: payload };
  };
  const api = async (method, path, body, status = 200, as = admin.id) => {
    const response = await request(method, path, body, as);
    equal(
      response.status,
      status,
      `${method} ${path}: ${JSON.stringify(response.body)}`,
    );
    return response.body;
  };
  const move = (user, to = b, extra = {}, status = 201, as = admin.id) =>
    api(
      'POST',
      '/transfers',
      { userId: user.id, toOrgUnitId: to.id, ...extra },
      status,
      as,
    );
  const unitOf = async (user) =>
    (await db.user.findUniqueOrThrow({ where: { id: user.id } })).orgUnitId;
  const managerOf = async (unit) =>
    (await db.orgUnit.findUniqueOrThrow({ where: { id: unit.id } }))
      .managerUserId;
  const transferStatus = async (transfer) =>
    (await db.orgUnitTransfer.findUniqueOrThrow({ where: { id: transfer.id } }))
      .status;

  const introvert = await makeUser('introvert', { mbtiType: 'intj' });
  await makeUser('introvert-2', { mbtiType: ' INFJ ' });
  await makeUser('extrovert', { mbtiType: 'ENFP' });
  await makeUser('unassessed');
  await makeUser('blank', { mbtiType: '' });
  let members = await api('GET', `/${a.id}/members`);
  equal(members.mbtiSummary, { introvert: 2, extrovert: 1, unassessed: 2 });
  equal(members.members.length, 5);
  equal(
    members.members.find((user) => user.id === introvert.id).activeTransfer,
    null,
  );
  equal(members.mbtiEnabled, true);
  await db.siteSettings.upsert({
    where: { id: 'default' },
    create: { mbtiEnabled: false },
    update: { mbtiEnabled: false },
  });
  equal((await api('GET', `/${a.id}/members`)).mbtiEnabled, false);
  equal((await api('GET', `/${inactive.id}/members`)).members, []);
  await api('GET', `/${randomUUID()}/members`, undefined, 404);
  await api('GET', '/not-a-uuid/members', undefined, 404);
  await api('GET', `/${a.id}/members`, undefined, 401, null);
  await api('GET', `/${a.id}/members`, undefined, 403, introvert.id);

  const readerRole = await db.role.create({
    data: {
      code: 'transfer-reader',
      nameI18n: { en: 'Reader' },
      level: 2,
      permissions: { org_unit: { view: true, update: true } },
    },
  });
  const reader = await makeUser('transfer-reader', {
    canAccessConsole: true,
    userRoles: { create: { roleId: readerRole.id } },
  });
  await api('GET', `/${a.id}/members`, undefined, 200, reader.id);
  await move(introvert, b, {}, 403, reader.id);
  await db.role.update({
    where: { id: readerRole.id },
    data: {
      permissions: {
        org_unit: { view: true, update: true },
        employee: { update: true },
      },
    },
  });
  await move(admin, b, {}, 403, reader.id);
  await move(introvert, b, {}, 403, introvert.id);

  await move(introvert, a, {}, 400);
  equal(
    (await move(introvert, inactive, {}, 400)).code,
    'TRANSFER_INACTIVE_DESTINATION',
  );
  await move(introvert, { id: randomUUID() }, {}, 404);
  await move({ id: randomUUID() }, b, {}, 404);
  equal(
    (await move(introvert, b, { startDate: day(2), endDate: day(1) }, 400))
      .code,
    'TRANSFER_INVALID_DATES',
  );
  equal(
    (await move(introvert, b, { startDate: day(-5), endDate: day(-1) }, 400))
      .code,
    'TRANSFER_END_DATE_PAST',
  );
  await move(introvert, b, { startDate: '2026-02-30' }, 400);
  await move(introvert, b, { startDate: `${day(0)}T00:00:00Z` }, 400);
  await move(introvert, b, { note: 'x'.repeat(501) }, 400);
  await api('POST', '/transfers', { userId: '', toOrgUnitId: b.id }, 400);
  await api('POST', '/transfers', { userId: 'wrong', toOrgUnitId: b.id }, 404);
  const demoIdUser = await makeUser('demo-id-user', { id: 'demo-user-transfer-test' });
  await move(demoIdUser, b, {}, 201);
  equal((await db.user.findUniqueOrThrow({ where: { id: demoIdUser.id } })).orgUnitId, b.id);
  await db.user.delete({ where: { id: demoIdUser.id } });

  await db.orgUnit.update({
    where: { id: a.id },
    data: { managerUserId: introvert.id },
  });
  const course = await db.course.create({
    data: {
      title: 'Retained learning',
      price: 0,
      authorId: admin.id,
      status: 'PUBLISHED',
    },
  });
  const enrollment = await db.enrollment.create({
    data: { userId: introvert.id, courseId: course.id, progress: 75 },
  });
  const certificate = await db.certificate.create({
    data: {
      organizationId: 'default-academic',
      userId: introvert.id,
      courseId: course.id,
      courseTitle: course.title,
    },
  });
  const assessment = await db.assessment.create({
    data: { title: 'Retained assessment' },
  });
  const attempt = await db.assessmentAttempt.create({
    data: {
      assessmentId: assessment.id,
      userId: introvert.id,
      answersJson: [],
      score: 10,
      maxScore: 10,
      passed: true,
    },
  });
  const immediate = await move(introvert, b, {
    startDate: '',
    endDate: '',
    note: 'Team change',
  });
  equal(immediate.status, 'ACTIVE');
  equal(immediate.startDate, date(0).toISOString());
  equal(immediate.fromOrgUnitId, a.id);
  equal(await unitOf(introvert), b.id);
  equal(await managerOf(a), null);
  equal(
    (await db.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } }))
      .progress,
    75,
  );
  equal(
    (await db.certificate.findUniqueOrThrow({ where: { id: certificate.id } }))
      .userId,
    introvert.id,
  );
  equal(
    (
      await db.assessmentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      })
    ).passed,
    true,
  );
  members = await api('GET', `/${b.id}/members`);
  equal(
    members.members.find((user) => user.id === introvert.id).activeTransfer.id,
    immediate.id,
  );
  equal(
    (await api('GET', '')).items.find((unit) => unit.id === b.id).memberCount,
    1,
  );
  equal((await move(introvert, c, {}, 409)).code, 'TRANSFER_OVERLAP');
  equal(
    (await move(introvert, c, { startDate: day(200) }, 409)).code,
    'TRANSFER_OVERLAP',
  );
  const audit = await db.auditLog.findFirstOrThrow({
    where: { action: 'ORG_UNIT_TRANSFER', resourceId: immediate.id },
  });
  equal(audit.metadataJson, {
    userId: introvert.id,
    fromOrgUnitId: a.id,
    toOrgUnitId: b.id,
    startDate: immediate.startDate,
    endDate: null,
    status: 'ACTIVE',
  });

  const scheduledUser = await makeUser('scheduled');
  await db.orgUnit.update({
    where: { id: a.id },
    data: { managerUserId: scheduledUser.id },
  });
  const scheduled = await move(scheduledUser, b, {
    startDate: day(10),
    endDate: day(12),
  });
  equal(scheduled.status, 'SCHEDULED');
  equal(await unitOf(scheduledUser), a.id);
  equal(await managerOf(a), scheduledUser.id);
  equal(
    (
      await move(
        scheduledUser,
        c,
        { startDate: day(12), endDate: day(13) },
        409,
      )
    ).code,
    'TRANSFER_OVERLAP',
  );
  const next = await move(scheduledUser, c, {
    startDate: day(13),
    endDate: day(15),
  });
  equal(next.status, 'SCHEDULED');
  await transfers.sync(date(10));
  equal(await unitOf(scheduledUser), b.id);
  equal(await managerOf(a), null);
  equal(await transferStatus(scheduled), 'ACTIVE');
  await transfers.sync(date(12));
  equal(await unitOf(scheduledUser), b.id, 'End date remains inclusive');
  await transfers.sync(date(13));
  equal(await transferStatus(scheduled), 'COMPLETED');
  equal(await transferStatus(next), 'ACTIVE');
  equal(await unitOf(scheduledUser), c.id);
  equal(
    (await db.orgUnitTransfer.findUniqueOrThrow({ where: { id: next.id } }))
      .fromOrgUnitId,
    a.id,
  );
  await db.orgUnit.update({
    where: { id: c.id },
    data: { managerUserId: scheduledUser.id },
  });
  await transfers.sync(date(16));
  equal(await unitOf(scheduledUser), a.id);
  equal(await managerOf(c), null);
  equal(await transferStatus(next), 'COMPLETED');
  await transfers.sync(date(16));
  equal(await unitOf(scheduledUser), a.id, 'Synchronization is idempotent');

  const missedUser = await makeUser('missed');
  const missed1 = await move(missedUser, b, {
    startDate: day(20),
    endDate: day(21),
  });
  const missed2 = await move(missedUser, c, {
    startDate: day(22),
    endDate: day(23),
  });
  await transfers.sync(date(24));
  equal(
    await unitOf(missedUser),
    a.id,
    'Expired never-applied temporary transfers do not move user',
  );
  equal(await transferStatus(missed1), 'CANCELLED');
  equal(await transferStatus(missed2), 'CANCELLED');

  const tempUser = await makeUser('temporary');
  const temporary = await move(tempUser, b, {
    startDate: day(-2),
    endDate: day(0),
  });
  equal(await unitOf(tempUser), b.id);
  await transfers.sync(date(0));
  equal(await transferStatus(temporary), 'ACTIVE');
  await db.orgUnitTransfer.update({
    where: { id: temporary.id },
    data: { endDate: date(-1) },
  });
  await api('GET', `/${a.id}/members`);
  equal(await unitOf(tempUser), a.id, 'Member read synchronizes expiry');
  equal(await transferStatus(temporary), 'COMPLETED');

  const concurrentUser = await makeUser('concurrent');
  const concurrent = await Promise.all(
    [b, c].map((to) =>
      request('POST', '/transfers', {
        userId: concurrentUser.id,
        toOrgUnitId: to.id,
      }),
    ),
  );
  equal(concurrent.map((item) => item.status).sort(), [201, 409]);
  equal(
    concurrent.find((item) => item.status === 409).body.code,
    'TRANSFER_OVERLAP',
  );
  equal(
    await db.orgUnitTransfer.count({ where: { userId: concurrentUser.id } }),
    1,
  );

  const disabled = await makeUnit('DISABLED-LATER');
  const disabledUser = await makeUser('disabled-destination');
  const cancelled = await move(disabledUser, disabled, { startDate: day(30) });
  await db.orgUnit.update({
    where: { id: disabled.id },
    data: { active: false },
  });
  await transfers.sync(date(30));
  equal(await transferStatus(cancelled), 'CANCELLED');
  equal(await unitOf(disabledUser), a.id);

  const origin = await makeUnit('DELETED-ORIGIN');
  const noOriginUser = await makeUser('no-origin', { orgUnitId: origin.id });
  const noOrigin = await move(noOriginUser, b, { endDate: day(0) });
  await db.orgUnit.delete({ where: { id: origin.id } });
  await transfers.sync(date(1));
  equal(await unitOf(noOriginUser), b.id);
  equal(await transferStatus(noOrigin), 'COMPLETED');

  const manualUser = await makeUser('manually-moved');
  const manual = await move(manualUser, b, { endDate: day(0) });
  await db.user.update({
    where: { id: manualUser.id },
    data: { orgUnitId: c.id },
  });
  await transfers.sync(date(1));
  equal(
    await unitOf(manualUser),
    c.id,
    'Return cannot overwrite a manual move',
  );
  equal(await transferStatus(manual), 'COMPLETED');
  const unassigned = await makeUser('no-original-unit', { orgUnitId: null });
  const noUnit = await move(unassigned, b, { endDate: day(0) });
  await transfers.sync(date(1));
  equal(await unitOf(unassigned), b.id);
  equal(await transferStatus(noUnit), 'COMPLETED');
  const deleteUser = await makeUser('delete-user');
  await move(deleteUser, b, { startDate: day(50) });
  await db.user.delete({ where: { id: deleteUser.id } });
  equal(
    await db.orgUnitTransfer.count({ where: { userId: deleteUser.id } }),
    0,
  );
  const restrictedUser = await makeUser('restrict-destination');
  const protectedUnit = await makeUnit('PROTECTED-DESTINATION');
  await move(restrictedUser, protectedUnit, { startDate: day(50) });
  await api('DELETE', `/${protectedUnit.id}`, undefined, 409);
  return checks;
}
module.exports = { verifyOrgUnitTransfers };
