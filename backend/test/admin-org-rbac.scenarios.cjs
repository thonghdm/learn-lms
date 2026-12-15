const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { JwtService } = require('@nestjs/jwt');
const { signSessionToken } = require('./test-auth-token.cjs');

/** Shared HTTP assertions used by Jest and the standalone isolated-schema runner. */
async function verifyAdminOrgRbac(app, db, secret) {
  const base = await app.getUrl();
  const jwt = new JwtService({ secret });
  let checks = 0;
  const nameI18n = { vi: 'Kiểm thử', 'zh-TW': '測試', en: 'Test' };
  const roles = await db.role.findMany();
  assert.equal(roles.length, 6);
  const role = (code) => roles.find((item) => item.code === code);
  const password = await bcrypt.hash('Password123!', 4);
  const makeUser = (username, code, legacy = 'student') =>
    db.user.create({
      data: {
        username,
        email: `${username}@test.invalid`,
        password,
        role: legacy,
        canAccessConsole: code !== 'employee',
        orgUnitId: undefined,
        userRoles: { create: { roleId: role(code).id } },
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: legacy === 'admin' ? 'admin' : 'learner',
          },
        },
      },
    });
  const admin = await makeUser('phase1-admin', 'system_admin', 'admin');
  const hr = await makeUser('phase1-hr', 'hr');
  const employee = await makeUser('phase1-employee', 'employee');
  let actorId = admin.id;
  const api = async (method, path, body, expected = 200, as = actorId) => {
    const token = await signSessionToken(db, jwt, { sub: as });
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(process.env.INTERNAL_API_KEY
          ? { 'x-internal-api-key': process.env.INTERNAL_API_KEY }
          : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    assert.equal(response.status, expected, `${method} ${path}: ${text}`);
    checks++;
    if (response.headers.get('content-type')?.includes('application/json')) {
      assert.equal(/"password"\s*:/.test(text), false, 'Password hash exposed');
      return text ? JSON.parse(text) : undefined;
    }
    return text;
  };

  assert(Array.isArray(await api('GET', '/admin/users')));
  const page = await api(
    'GET',
    '/admin/users?paginated=true&page=1&pageSize=2',
  );
  assert.equal(page.items.length, 2);
  assert.equal(page.quota.used, 2);
  assert.equal(page.mbti.untested, 3);
  await api('GET', '/admin/users', undefined, 403, employee.id);
  await api(
    'PATCH',
    `/admin/users/${admin.id}`,
    { notes: 'denied' },
    403,
    hr.id,
  );
  await api(
    'PATCH',
    `/admin/users/${hr.id}/status`,
    { active: false },
    403,
    hr.id,
  );
  await api(
    'POST',
    '/admin/users',
    {
      username: 'forbidden',
      password: 'Password123!',
      roleIds: [role('hq_manager').id],
    },
    403,
    hr.id,
  );
  await api('POST', '/admin/users', {}, 400);
  await api('PATCH', `/admin/users/${employee.id}`, { active: null }, 400);
  await api('PATCH', `/admin/users/${admin.id}/status`, { active: false }, 409);
  await api('DELETE', `/admin/users/${admin.id}`, undefined, 409);
  await db.tenantConfig.update({
    where: { id: 'default' },
    data: { maxActiveUsers: 2 },
  });
  await api(
    'POST',
    '/admin/users',
    { username: 'quota-block', password: 'Password123!' },
    409,
  );
  await api(
    'POST',
    '/admin/org-units',
    {
      code: 'ROLLBACK',
      nameI18n,
      managerAccount: {
        fullName: 'No Slot',
        username: 'quota-manager',
        jobTitle: 'Manager',
        password: 'Password123!',
      },
    },
    409,
  );
  assert.equal(await db.orgUnit.count({ where: { code: 'ROLLBACK' } }), 0);
  await api('PATCH', `/admin/users/${employee.id}/status`, { active: false });
  await api('GET', '/admin/users', undefined, 401, employee.id);
  const created = await api(
    'POST',
    '/admin/users',
    {
      username: 'new-employee',
      password: 'Password123!',
      firstName: 'New',
      employeeCode: 'TEST-01',
      mbtiType: 'INTJ',
    },
    201,
  );
  await api(
    'PATCH',
    `/admin/users/${employee.id}/status`,
    { active: true },
    409,
  );
  await db.tenantConfig.update({
    where: { id: 'default' },
    data: { maxActiveUsers: 100 },
  });
  await api('PATCH', `/admin/users/${employee.id}/status`, { active: true });
  await api('PATCH', `/admin/users/${created.id}`, {
    jobTitle: 'Engineer',
    notes: 'Updated',
    contentLanguage: 'vi',
    birthDate: '2000-01-01',
  });
  const profile = await api('GET', `/admin/users/${created.id}`);
  assert.equal(profile.jobTitle, 'Engineer');
  assert.equal(profile.roles[0].code, 'employee');
  assert.equal(
    (
      await api(
        'GET',
        '/admin/users?paginated=true&search=new-employee&status=ACTIVE&contentLanguage=vi',
      )
    ).items.length,
    1,
  );
  assert((await api('GET', '/admin/users/export.csv')).includes('TEST-01'));
  const importedUsers = await api(
    'POST',
    '/admin/users/import',
    {
      csv: 'username,password,email\r\nimported,Password123!,imported@test.invalid\r\nbad,short,bad',
    },
    201,
  );
  assert.equal(importedUsers.created, 1);
  assert.equal(importedUsers.failed, 1);
  await api(
    'POST',
    '/admin/users',
    { username: 'imported', password: 'Password123!' },
    409,
  );
  const used = await db.user.count({
    where: { active: true, role: { not: 'admin' } },
  });
  await db.tenantConfig.update({
    where: { id: 'default' },
    data: { maxActiveUsers: used + 1 },
  });
  const concurrentToken = await signSessionToken(db, jwt, { sub: actorId });
  const concurrent = await Promise.all(
    ['race-a', 'race-b'].map((username) =>
      fetch(`${base}/admin/users`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${concurrentToken}`,
          ...(process.env.INTERNAL_API_KEY
            ? { 'x-internal-api-key': process.env.INTERNAL_API_KEY }
            : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ username, password: 'Password123!' }),
      }),
    ),
  );
  assert.deepEqual(
    concurrent.map((response) => response.status).sort(),
    [201, 409],
  );
  checks += 2;
  await db.tenantConfig.update({
    where: { id: 'default' },
    data: { maxActiveUsers: 100 },
  });

  const parent = await api(
    'POST',
    '/admin/org-units',
    { code: 'PARENT', nameI18n },
    201,
  );
  const child = await api(
    'POST',
    '/admin/org-units',
    {
      code: 'CHILD',
      nameI18n,
      parentId: parent.id,
      managerAccount: {
        fullName: 'Test Manager',
        username: 'unit-manager',
        jobTitle: 'Manager',
        password: 'Password123!',
      },
    },
    201,
  );
  assert(child.managerUserId);
  assert(
    await bcrypt.compare(
      'Password123!',
      (await db.user.findUniqueOrThrow({ where: { id: child.managerUserId } }))
        .password,
    ),
  );
  await api(
    'POST',
    '/admin/org-units',
    {
      code: 'DUPLICATE-MANAGER',
      nameI18n,
      managerAccount: {
        fullName: 'Duplicate',
        username: 'unit-manager',
        jobTitle: 'Manager',
        password: 'Password123!',
      },
    },
    409,
  );
  assert.equal(
    await db.orgUnit.count({ where: { code: 'DUPLICATE-MANAGER' } }),
    0,
  );
  await api(
    'PATCH',
    `/admin/org-units/${parent.id}`,
    { parentId: child.id },
    400,
  );
  await api(
    'PATCH',
    `/admin/org-units/${parent.id}`,
    { parentId: parent.id },
    400,
  );
  await api('DELETE', `/admin/org-units/${parent.id}`, undefined, 409);
  await api('DELETE', `/admin/org-units/${child.id}`, undefined, 409);
  const sibling = await api(
    'POST',
    '/admin/org-units',
    { code: 'SIBLING', nameI18n, parentId: parent.id },
    201,
  );
  await api('PATCH', `/admin/org-units/${sibling.id}/reorder`, {
    direction: 'up',
  });
  const units = await api(
    'GET',
    '/admin/org-units?search=CHILD&page=1&pageSize=20',
  );
  assert.equal(units.items[0].memberCount, 1);
  assert.equal(units.items[0].manager.id, child.managerUserId);
  assert(units.tree.length);
  const importedUnits = await api(
    'POST',
    '/admin/org-units/import',
    {
      rows: [
        { code: 'IMPORT-UNIT', nameI18n },
        { code: 'IMPORT-UNIT', nameI18n, address: 'Updated' },
        { code: 'BROKEN' },
      ],
    },
    201,
  );
  assert.equal(importedUnits.succeeded, 2);
  assert.equal(importedUnits.failed, 1);
  await api('DELETE', `/admin/org-units/${sibling.id}`);
  const matrix = await api('GET', '/admin/roles');
  assert.equal(matrix.items.length, 6);
  assert.deepEqual(matrix.modules.course_homework, ['view', 'update', 'review', 'delete']);
  const singleRole = await api('GET', `/admin/roles/${role('hr').id}`);
  assert.equal(singleRole.code, 'hr');
  assert.deepEqual(singleRole.modules.course_homework, ['view', 'update', 'review', 'delete']);
  await api('GET', '/admin/roles/non-existent-role-id', undefined, 404);
  const partialRole = await api(
    'POST',
    '/admin/roles',
    {
      code: 'partial-lang',
      nameI18n: { vi: 'Vai trò tạm', 'zh-TW': '' },
      level: 8,
      permissions: { org_unit: { view: true, create: true } },
    },
    201,
  );
  assert.deepEqual(partialRole.nameI18n, { vi: 'Vai trò tạm' });
  await api(
    'POST',
    '/admin/roles',
    { code: 'empty-lang', nameI18n: { vi: '   ' }, level: 8, permissions: {} },
    400,
  );
  const orgOnlyUser = await makeUser('phase1-org-only', 'employee');
  await db.userRole.create({
    data: { userId: orgOnlyUser.id, roleId: partialRole.id },
  });
  await db.user.update({
    where: { id: orgOnlyUser.id },
    data: { canAccessConsole: true },
  });
  await api(
    'POST',
    '/admin/org-units',
    {
      code: 'NO-EMP-PERM',
      nameI18n: { vi: 'Đơn vị chặn' },
      managerAccount: {
        fullName: 'Blocked Manager',
        username: 'blocked-mgr',
        jobTitle: 'Manager',
        password: 'Password123!',
      },
    },
    403,
    orgOnlyUser.id,
  );
  await db.user.delete({ where: { id: orgOnlyUser.id } });
  await api('DELETE', `/admin/roles/${partialRole.id}`);
  const custom = await api(
    'POST',
    '/admin/roles',
    {
      code: 'custom',
      nameI18n,
      level: 7,
      permissions: { employee: { view: true } },
    },
    201,
  );
  const delegated = await api(
    'POST',
    '/admin/roles',
    {
      code: 'delegated',
      nameI18n,
      level: 4,
      permissions: {
        role: { view: true, create: true, update: true, delete: true },
      },
    },
    201,
  );
  await api('PATCH', `/admin/users/${hr.id}`, {
    roleIds: [role('hr').id, delegated.id],
  });
  await api('GET', '/admin/roles', undefined, 200, hr.id);
  await api(
    'POST',
    '/admin/roles',
    {
      code: 'escalate',
      nameI18n,
      level: 9,
      permissions: { site_settings: { update: true } },
    },
    403,
    hr.id,
  );
  await api(
    'PATCH',
    `/admin/roles/${custom.id}`,
    { permissions: { employee: { view: true }, site_settings: { update: true } } },
    403,
    hr.id,
  );
  const grantable = await api(
    'POST',
    '/admin/roles',
    {
      code: 'grantable',
      nameI18n,
      level: 9,
      permissions: { role: { view: true } },
    },
    201,
    hr.id,
  );
  await api('DELETE', `/admin/roles/${grantable.id}`, undefined, 200, hr.id);
  const auditBefore = await db.auditLog.count({
    where: { action: 'ADMIN_TRANSFER' },
  });
  assert.equal(auditBefore, 0);
  await api(
    'POST',
    '/admin/roles',
    { code: 'peer', nameI18n, level: 3, permissions: {} },
    403,
    hr.id,
  );
  await api(
    'PATCH',
    `/admin/roles/${role('hq_manager').id}`,
    { nameI18n },
    403,
    hr.id,
  );
  await api('PATCH', `/admin/roles/${custom.id}`, { level: 2 }, 403, hr.id);
  await api('PATCH', `/admin/users/${hr.id}`, { roleIds: [role('hr').id] });
  await api('DELETE', `/admin/roles/${delegated.id}`);
  await api(
    'PATCH',
    `/admin/roles/${custom.id}`,
    { permissions: { invalid: { view: true } } },
    400,
  );
  await api(
    'PATCH',
    `/admin/roles/${role('system_admin').id}`,
    { permissions: {} },
    403,
  );
  await api('PATCH', `/admin/roles/${custom.id}`, { isSystemAdmin: true }, 400);
  const orderedIds = [
    role('hq_manager').id,
    role('hr').id,
    role('franchise_manager').id,
    role('store_manager').id,
    custom.id,
    role('employee').id,
  ];
  await api('PATCH', '/admin/roles/reorder', { orderedIds });
  await api('PATCH', `/admin/roles/${custom.id}/set-default`, {});
  assert.equal(await db.role.count({ where: { isDefault: true } }), 1);
  await api('DELETE', `/admin/roles/${custom.id}`, undefined, 409);
  await api('PATCH', `/admin/roles/${role('employee').id}/set-default`, {});
  await api('PATCH', `/admin/roles/${custom.id}`, {
    permissions: { employee: { view: true, update: false } },
  });
  await api('DELETE', `/admin/roles/${custom.id}`);
  await api('DELETE', `/admin/roles/${role('employee').id}`, undefined, 409);
  await api(
    'POST',
    `/admin/users/${employee.id}/transfer-admin`,
    {},
    403,
    hr.id,
  );
  await api('POST', `/admin/users/${employee.id}/transfer-admin`, {}, 201);
  const previous = await db.user.findUniqueOrThrow({
    where: { id: admin.id },
    include: { userRoles: { include: { role: true } } },
  });
  const promoted = await db.user.findUniqueOrThrow({
    where: { id: employee.id },
    include: { userRoles: { include: { role: true } } },
  });
  assert.equal(previous.role, 'student');
  const transferAudit = await db.auditLog.findFirstOrThrow({
    where: { action: 'ADMIN_TRANSFER' },
  });
  assert.equal(transferAudit.actorId, admin.id);
  assert.equal(transferAudit.resourceId, employee.id);
  assert.equal(previous.canAccessConsole, false);
  assert(previous.userRoles.some((link) => link.role.isDefault));
  assert.equal(promoted.role, 'admin');
  assert.equal(promoted.canAccessConsole, true);
  assert(promoted.userRoles.some((link) => link.role.isSystemAdmin));
  await api('GET', '/admin/users', undefined, 403, admin.id);
  actorId = employee.id;
  await api('DELETE', `/admin/users/${created.id}`);
  await api(
    'PATCH',
    `/admin/users/${employee.id}/status`,
    { active: false },
    409,
  );
  // Existing private course/lesson routes remain isolated even for the new admin.
  await api('PATCH', `/admin/users/${hr.id}`, { active: false });
  await api('POST', `/admin/users/${hr.id}/transfer-admin`, {}, 400);
  assert.equal(
    (await db.user.findUniqueOrThrow({ where: { id: employee.id } })).role,
    'admin',
  );
  const privateOrg = await db.organization.create({
    data: { name: 'Private' },
  });
  const privateCourse = await db.course.create({
    data: {
      title: 'Private',
      price: 0,
      organizationId: privateOrg.id,
      isPublic: false,
      authorId: employee.id,
    },
  });
  const privateLesson = await db.lesson.create({
    data: { title: 'Private lesson', order: 1, courseId: privateCourse.id },
  });
  await api('GET', `/admin/courses/${privateCourse.id}`, undefined, 404);
  await api(
    'PATCH',
    `/admin/lessons/${privateLesson.id}`,
    { title: 'No' },
    404,
  );
  return checks;
}
module.exports = { verifyAdminOrgRbac };
