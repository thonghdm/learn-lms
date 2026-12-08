const assert = require('node:assert/strict');
const { JwtService } = require('@nestjs/jwt');
async function verifyLiveSiteSettings(app, db, secret) {
  const base = await app.getUrl(),
    jwt = new JwtService({ secret });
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
  const admin = await makeUser('live-settings-admin', {
    role: 'admin',
    employeeCode: 'EMP-REAL',
    firstName: 'An',
    lastName: 'Nguyen',
  });
  const learner = await makeUser('live-settings-learner');
  const api = async (method, path, body, expected = 200, actor = admin.id) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(actor
          ? { Authorization: `Bearer ${jwt.sign({ sub: actor })}` }
          : {}),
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
  data = await api('PATCH', '/admin/settings', {
    videoIdleTimeoutSeconds: 0,
    myCoursesDefaultTab: 'COURSES',
    siteName: 'Live Academy',
    logoUrl: '/images/logo.png',
    defaultCourseCoverUrl: '/media/course.png',
    defaultProgramCoverUrl: 'https://example.com/program.png',
  });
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
      { videoIdleTimeoutSeconds: value },
      400,
    );
  for (const value of [0, 60, 900, 7200])
    equal(
      (
        await api('PATCH', '/admin/settings', {
          videoIdleTimeoutSeconds: value,
        })
      ).videoIdleTimeoutSeconds,
      value,
    );
  for (const value of ['OTHER', 'courses', null, 0])
    await api('PATCH', '/admin/settings', { myCoursesDefaultTab: value }, 400);
  for (const value of [
    'javascript:alert(1)',
    '//external.invalid/logo.png',
    '/other/logo.png',
  ])
    await api('PATCH', '/admin/settings', { logoUrl: value }, 400);
  await api(
    'PATCH',
    '/admin/settings',
    { watermarkCustomText: 'x'.repeat(41) },
    400,
  );
  await api('PATCH', '/admin/settings', {
    watermarkEnabled: true,
    watermarkFields: ['employeeCode', 'fullName', 'viewDate', 'image'],
    watermarkImageUrl: '/media/watermark.png',
    watermarkStyle: 'IMAGE',
    watermarkCustomText: 'Internal',
    showLogo: false,
    mbtiEnabled: false,
  });
  data = await api('GET', '/site-settings/public');
  equal(data.watermarkImageUrl, '/media/watermark.png');
  equal(data.mbtiEnabled, false);
  equal(data.showLogo, false);
  const profile = await api('GET', '/users/profile');
  equal(profile.employeeCode, 'EMP-REAL');
  equal(profile.firstName, 'An');
  await api(
    'POST',
    '/admin/settings/reset-defaults',
    undefined,
    403,
    learner.id,
  );
  await api('POST', '/admin/settings/reset-defaults', undefined, 201);
  data = await api('GET', '/site-settings/public', undefined, 200, null);
  equal(data.myCoursesDefaultTab, 'PROGRAMS');
  equal(data.videoIdleTimeoutSeconds, 900);
  equal(data.siteName, "Let's Learn LMS");
  equal(data.watermarkEnabled, false);
  equal(data.mbtiEnabled, true);
  equal(data.logoUrl, null);
  equal(await db.siteSettings.count(), 1);
  return checks;
}
module.exports = { verifyLiveSiteSettings };
