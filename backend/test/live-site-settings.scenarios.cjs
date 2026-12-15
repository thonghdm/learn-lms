const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');
const {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} = require('../dist/auth/internal-api-key.guard');
async function verifyLiveSiteSettings(app, db, secret) {
  const base = await app.getUrl(),
    jwt = new JwtService({ secret }),
    internalKey = resolveInternalApiKey(),
    internalHeaders = internalKey
      ? { [INTERNAL_API_KEY_HEADER]: internalKey }
      : {};
  let checks = 0;
  const equal = (actual, expected) => {
    assert.deepEqual(actual, expected);
    checks++;
  };
  const makeUser = (username, extra = {}) =>
    db.user.create({
      data: {
        username,
        email: `${username}@test.invalid`,
        password: 'private-hash',
        ...extra,
      },
    });
  const sysRole =
    (await db.role.findFirst({ where: { isSystemAdmin: true } })) ??
    (await db.role.create({
      data: {
        code: 'live-settings-sys-admin',
        name: 'Live Settings System Admin',
        isSystemAdmin: true,
        level: 1,
      },
    }));
  const admin = await makeUser('live-settings-admin', {
    role: 'admin',
    canAccessConsole: true,
    employeeCode: 'EMP-REAL',
    firstName: 'An',
    lastName: 'Nguyen',
    memberships: {
      create: { organizationId: 'default-academic', role: 'admin' },
    },
    userRoles: {
      create: { roleId: sysRole.id },
    },
  });
  const learner = await makeUser('live-settings-learner', {
    password: await bcrypt.hash('original-test-password', 4),
    memberships: {
      create: { organizationId: 'default-academic' },
    },
  });
  const api = async (method, path, body, expected = 200, actor = admin.id) => {
    const bearer = actor
      ? await signSessionToken(db, jwt, { sub: actor })
      : null;
    const response = await fetch(base + path, {
      method,
      headers: {
        ...internalHeaders,
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data = await response.json();
    equal(response.status, expected);
    equal(JSON.stringify(data).includes('private-hash'), false);
    return data;
  };
  let data = await api('GET', '/site-settings/public', undefined, 200, null);
  equal(data.myCoursesDefaultTab, 'PROGRAMS');
  equal(data.videoIdleTimeoutSeconds, 900);
  equal(
    ['id', 'updatedAt', 'autoIssueCertificates'].some((key) =>
      Object.hasOwn(data, key),
    ),
    false,
  );
  await api(
    'PATCH',
    '/admin/settings',
    { videoIdleTimeoutSeconds: 0, myCoursesDefaultTab: 'COURSES' },
    403,
    learner.id,
  );
  await api(
    'PATCH',
    '/admin/settings',
    { videoIdleTimeoutSeconds: 0 },
    401,
    null,
  );
  const adminInitial = await api('GET', '/admin/settings');
  let expectedUpdatedAt = adminInitial.updatedAt;
  await api('PATCH', '/admin/settings', { siteName: 'Missing Version' }, 400);
  await api(
    'PATCH',
    '/admin/settings',
    { siteName: 'Bad Version', expectedUpdatedAt: 'not-a-date' },
    400,
  );
  await api(
    'PATCH',
    '/admin/settings',
    { siteName: 'Stale Version', expectedUpdatedAt: '2020-01-01T00:00:00.000Z' },
    409,
  );
  data = await api('PATCH', '/admin/settings', {
    videoIdleTimeoutSeconds: 0,
    myCoursesDefaultTab: 'COURSES',
    siteName: 'Live Academy',
    logoUrl: '/images/logo.png',
    defaultCourseCoverUrl: '/media/course.png',
    defaultProgramCoverUrl: 'https://example.com/program.png',
    expectedUpdatedAt,
  });
  expectedUpdatedAt = data.updatedAt;
  equal(data.videoIdleTimeoutSeconds, 0);
  equal(data.myCoursesDefaultTab, 'COURSES');
  data = await api('GET', '/site-settings/public', undefined, 200, null);
  equal(data.siteName, 'Live Academy');
  equal(data.defaultCourseCoverUrl, '/media/course.png');
  equal(data.defaultProgramCoverUrl, 'https://example.com/program.png');
  equal(data.logoUrl, '/images/logo.png');
  equal(data.videoIdleTimeoutSeconds, 0);
  equal(data.myCoursesDefaultTab, 'COURSES');
  for (const value of [-1, 1, 59, 60.5, 7201, null, '0'])
    await api(
      'PATCH',
      '/admin/settings',
      { videoIdleTimeoutSeconds: value, expectedUpdatedAt },
      400,
    );
  for (const value of [0, 60, 900, 7200]) {
    const savedIdle = await api('PATCH', '/admin/settings', {
      videoIdleTimeoutSeconds: value,
      expectedUpdatedAt,
    });
    expectedUpdatedAt = savedIdle.updatedAt;
    equal(savedIdle.videoIdleTimeoutSeconds, value);
  }
  for (const value of ['OTHER', 'courses', null, 0])
    await api(
      'PATCH',
      '/admin/settings',
      { myCoursesDefaultTab: value, expectedUpdatedAt },
      400,
    );
  for (const value of [
    'javascript:alert(1)',
    '//external.invalid/logo.png',
    '/other/logo.png',
  ])
    await api(
      'PATCH',
      '/admin/settings',
      { logoUrl: value, expectedUpdatedAt },
      400,
    );
  await api(
    'PATCH',
    '/admin/settings',
    { watermarkCustomText: 'x'.repeat(41), expectedUpdatedAt },
    400,
  );
  const watermarkSaved = await api('PATCH', '/admin/settings', {
    watermarkEnabled: true,
    watermarkFields: ['employeeCode', 'fullName', 'viewDate', 'image'],
    watermarkImageUrl: '/media/watermark.png',
    watermarkStyle: 'IMAGE',
    watermarkCustomText: 'Internal',
    showLogo: false,
    mbtiEnabled: false,
    expectedUpdatedAt,
  });
  expectedUpdatedAt = watermarkSaved.updatedAt;
  data = await api('GET', '/site-settings/public');
  equal(data.watermarkImageUrl, '/media/watermark.png');
  equal(data.mbtiEnabled, false);
  equal(data.showLogo, false);
  const profile = await api('GET', '/users/profile');
  equal(profile.employeeCode, 'EMP-REAL');
  equal(profile.firstName, 'An');
  await api('PUT', '/users/profile', { mbtiType: 'INTJ' }, 403, learner.id);
  const certSaved = await api('PATCH', '/admin/certificates/settings', {
    autoIssueCertificates: false,
  });
  equal(certSaved.autoIssueCertificates, false);
  expectedUpdatedAt = (await api('GET', '/admin/settings')).updatedAt;
  await api(
    'POST',
    '/admin/settings/reset-defaults',
    { expectedUpdatedAt },
    403,
    learner.id,
  );
  await api('POST', '/admin/settings/reset-defaults', {}, 400);
  const resetSaved = await api(
    'POST',
    '/admin/settings/reset-defaults',
    { expectedUpdatedAt },
    201,
  );
  expectedUpdatedAt = resetSaved.updatedAt;
  equal(
    (await api('GET', '/admin/certificates/settings')).autoIssueCertificates,
    false,
  );
  data = await api('GET', '/site-settings/public', undefined, 200, null);
  equal(data.myCoursesDefaultTab, 'PROGRAMS');
  equal(data.videoIdleTimeoutSeconds, 900);
  equal(data.siteName, "Let's Learn LMS");
  equal(data.watermarkEnabled, false);
  equal(data.mbtiEnabled, true);
  equal(data.logoUrl, null);
  equal(await db.siteSettings.count(), 1);

  const updated = await api(
    'PUT',
    '/users/profile',
    {
      id: admin.id,
      role: 'admin',
      phone: ' 0123456789 ',
      mbtiType: 'INTJ',
    },
    200,
    learner.id,
  );
  equal(updated.id, learner.id);
  equal(updated.role, 'student');
  equal(updated.phone, '0123456789');
  equal(updated.mbtiType, 'INTJ');
  equal(
    (await api('GET', '/users/profile', undefined, 200, learner.id)).mbtiType,
    'INTJ',
  );
  await api('PUT', '/users/profile', { mbtiType: 'INVALID' }, 400, learner.id);

  const passwordRoute = '/users/profile/password';
  const passwords = {
    currentPassword: 'original-test-password',
    newPassword: 'replacement-test-password',
  };
  await api('PUT', passwordRoute, passwords, 401, null);
  const wrongPassword = await api(
    'PUT',
    passwordRoute,
    { ...passwords, currentPassword: 'wrong' },
    400,
    learner.id,
  );
  equal(wrongPassword.code, 'INCORRECT_CURRENT_PASSWORD');
  await api(
    'PUT',
    passwordRoute,
    { ...passwords, newPassword: '界'.repeat(25) },
    400,
    learner.id,
  );
  await api(
    'PUT',
    passwordRoute,
    { ...passwords, newPassword: 'short' },
    400,
    learner.id,
  );
  const result = await api(
    'PUT',
    passwordRoute,
    { ...passwords, id: admin.id },
    200,
    learner.id,
  );
  equal(result, { success: true });
  const savedLearner = await db.user.findUniqueOrThrow({
    where: { id: learner.id },
  });
  equal(
    await bcrypt.compare(passwords.newPassword, savedLearner.password),
    true,
  );
  equal(
    await bcrypt.compare(passwords.currentPassword, savedLearner.password),
    false,
  );
  equal(
    (await db.user.findUniqueOrThrow({ where: { id: admin.id } })).password,
    admin.password,
  );
  return checks;
}
module.exports = { verifyLiveSiteSettings };
