/** Enterprise fixtures share the demo users without touching private workspaces. */
async function seedEnterprise(db, users) {
  await db.tenantConfig.upsert({
    where: { id: 'default' },
    update: {},
    create: { id: 'default' },
  });
  const definitions = [
    ['HQ', null, 'Trụ sở chính', '總部', 'Headquarters'],
    ['HQ-OFF', 'HQ', 'HQ Văn phòng', '辦公室', 'HQ Office'],
    ['HQ-MKT', 'HQ', 'HQ Tiếp thị', '行銷部', 'HQ Marketing'],
    ['T002', 'HQ', 'Cửa hàng T002', '門市 T002', 'Store T002'],
    ['T003', 'HQ', 'Cửa hàng T003', '門市 T003', 'Store T003'],
    ['T006', 'HQ', 'Cửa hàng T006', '門市 T006', 'Store T006'],
  ];
  const units = {};
  for (const [
    sortOrder,
    [code, parentCode, vi, zh, en],
  ] of definitions.entries()) {
    const data = {
      nameI18n: { vi, 'zh-TW': zh, en },
      parentId: parentCode ? units[parentCode].id : null,
      type: code.startsWith('T') ? 'BRANCH' : 'DEPARTMENT',
      sortOrder,
    };
    units[code] = await db.orgUnit.upsert({
      where: { code },
      update: data,
      create: { code, ...data },
    });
  }
  const assignments = {
    admin: ['HQ', 'system_admin', 'INTJ'],
    instructor: ['HQ-OFF', 'hr', 'INTP'],
    manager: ['T002', 'store_manager', 'ENTJ'],
    student: ['T002', 'employee', 'INFP'],
    learner2: ['T003', 'employee', 'INTP'],
    learner3: ['T006', 'employee', 'INTJ'],
  };
  for (const [index, fixture] of users.entries()) {
    const [unit, roleCode, mbtiType] = assignments[fixture.username];
    const role = await db.role.findUniqueOrThrow({ where: { code: roleCode } });
    const user = await db.user.update({
      where: { username: fixture.username },
      data: {
        orgUnitId: units[unit].id,
        employeeCode: `DEMO-${String(index + 1).padStart(4, '0')}`,
        mbtiType,
        active: true,
        canAccessConsole: roleCode !== 'employee',
        jobTitle: role.nameI18n.en,
      },
    });
    await db.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: user.id } });
      await tx.userRole.create({ data: { userId: user.id, roleId: role.id } });
    });
    if (roleCode === 'store_manager' || roleCode === 'system_admin')
      await db.orgUnit.update({
        where: { id: units[unit].id },
        data: { managerUserId: user.id },
      });
  }
}
module.exports = { seedEnterprise };
