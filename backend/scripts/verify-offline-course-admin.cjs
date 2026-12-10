// Invoked by the Phase 2 isolated PostgreSQL/HTTP harness.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
module.exports = async (
  db,
  request,
  { admin, proctor, other, learners, online, privateCourse },
) => {
  const course = await db.course.create({
    data: {
      title: 'Đào tạo an toàn / 安全培訓',
      price: 0,
      authorId: admin.id,
      organizationId: 'default-academic',
      deliveryMode: 'OFFLINE',
    },
  });
  const cp = `/admin/courses/${course.id}`;
  for (const trainingHours of [0, -1, 10001, 1.234])
    assert.equal(
      (await request(admin, cp, 'PATCH', { trainingHours })).status,
      400,
    );
  assert.equal(
    (
      await request(admin, cp, 'PATCH', {
        trainingHours: 3.5,
        primaryLanguage: 'zh-TW',
      })
    ).status,
    200,
  );
  assert.equal((await request(admin, cp)).data.trainingHours, 3.5);
  assert.equal((await request(admin, cp)).data.primaryLanguage, 'zh-TW');
  const certificate = await db.certificate.create({
    data: {
      userId: learners[0].id,
      organizationId: 'default-academic',
      courseId: course.id,
      courseTitle: course.title,
    },
  });
  assert.equal(
    (
      await request(
        admin,
        `/admin/certificates/approvals/${certificate.id}/preview`,
      )
    ).data.values.courseHours,
    3.5,
  );
  await db.certificate.delete({ where: { id: certificate.id } });
  const createInput = {
    title: 'Hours at creation',
    description: 'Classroom course',
    instructorId: admin.id,
    deliveryMode: 'OFFLINE',
    trainingHours: 2.25,
  };
  const createdCourse = await request(
    admin,
    '/admin/courses',
    'POST',
    createInput,
  );
  assert.equal(createdCourse.status, 201, JSON.stringify(createdCourse.data));
  assert.equal(createdCourse.data.trainingHours, 2.25);
  assert.equal(
    (
      await request(admin, '/admin/courses', 'POST', {
        ...createInput,
        deliveryMode: 'ONLINE',
      })
    ).status,
    400,
  );

  assert.equal(
    (
      await request(admin, `/admin/courses/${online.id}`, 'PATCH', {
        trainingHours: 2,
      })
    ).status,
    400,
  );
  assert.equal(
    (await request(admin, cp, 'PATCH', { trainingHours: null })).status,
    200,
  );
  assert.equal((await request(admin, cp)).data.trainingHours, null);
  const input = {
    title: 'Buổi đào tạo / 培訓',
    location: 'Phòng 2',
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 3600000).toISOString(),
    proctorUserId: proctor.id,
    note: 'Giảng viên: Nguyễn An',
    requireLearnerSignature: false,
    requireCheckOut: false,
  };
  assert.equal(
    (
      await request(admin, cp + '/sessions', 'POST', {
        ...input,
        note: 'x'.repeat(5001),
      })
    ).status,
    400,
  );
  const created = await request(admin, cp + '/sessions', 'POST', input);
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const sp = cp + '/sessions/' + created.data.id;
  assert.equal(created.data.note, input.note);
  assert.equal(
    (await request(admin, sp, 'PATCH', { note: 'Chuẩn bị tài liệu' })).status,
    200,
  );
  const list = (await request(admin, cp + '/sessions')).data;
  assert.equal(list[0].note, 'Chuẩn bị tài liệu');
  assert.equal(list[0].proctor.username, proctor.username);
  const role = await db.role.create({
    data: {
      code: 'attendance-reader',
      nameI18n: { en: 'Reader' },
      level: 5,
      permissions: { course: { view: true } },
    },
  });
  const reader = await db.user.create({
    data: {
      username: 'attendance_reader',
      email: 'reader@test.invalid',
      password: 'h',
      canAccessConsole: true,
      memberships: {
        create: { organizationId: 'default-academic', role: 'student' },
      },
      userRoles: { create: { roleId: role.id } },
    },
  });
  for (const suffix of ['/roster', '/attendance-sheet']) {
    assert.equal((await request(reader, sp + suffix)).status, 200);
    assert.equal((await request(other, sp + suffix)).status, 403);
    assert.equal(
      (
        await request(
          admin,
          `/admin/courses/${online.id}/sessions/${created.data.id}` + suffix,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await request(
          admin,
          `/admin/courses/${privateCourse.id}/sessions/${created.data.id}` +
            suffix,
        )
      ).status,
      404,
    );
  }
  for (const action of [
    'start-checkin',
    'start-checkout',
    'close',
    'proctor-signature',
  ])
    assert.equal(
      (await request(reader, sp + '/' + action, 'POST')).status,
      403,
    );
  assert.equal((await request(reader, sp + '/qr')).status, 403);
  assert.equal(
    (
      await request(reader, sp + '/roster/' + learners[0].id, 'PATCH', {
        status: 'ABSENT',
        note: 'No permission',
      })
    ).status,
    403,
  );
  const bulk = Array.from({ length: 105 }, (_, i) => ({
    id: randomUUID(),
    username: `sheet_${i}`,
    email: `sheet_${i}@test.invalid`,
    password: 'h',
    employeeCode: `S${i}`,
    firstName: i === 104 ? 'Nguyễn Hải 安全' : 'Learner ' + i,
  }));
  await db.user.createMany({ data: bulk });
  await db.membership.createMany({
    data: bulk.map((u) => ({
      userId: u.id,
      organizationId: 'default-academic',
      role: 'student',
    })),
  });
  await db.enrollment.createMany({
    data: bulk.map((u) => ({ userId: u.id, courseId: course.id })),
  });
  assert.equal(
    (
      await request(admin, sp + '/roster', 'POST', {
        userIds: bulk.map((u) => u.id),
      })
    ).status,
    201,
  );
  const readerOptions = (await request(reader, cp + '/sessions/options')).data;
  assert.deepEqual(readerOptions.permissions, {
    create: false,
    update: false,
    delete: false,
  });
  const options = (await request(admin, cp + '/sessions/options')).data;
  assert.equal(options.users.find((u) => u.id === bulk[0].id).isEnrolled, true);
  assert.equal(
    options.users.find((u) => u.id === proctor.id).isEnrolled,
    false,
  );
  assert.equal(
    (await request(admin, sp + '/start-checkin', 'POST')).status,
    201,
  );
  assert.equal((await request(admin, sp + '/qr')).status, 200);
  assert.equal(
    (
      await request(
        other,
        `/team-center/attendance/sessions/${created.data.id}/qr`,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request(admin, sp + '/roster/' + bulk[0].id, 'PATCH', {
        status: 'CHECKED_IN',
        note: 'Verified at reception',
      })
    ).status,
    200,
  );
  const audit = await db.auditLog.findFirst({
    where: { action: 'ATTENDANCE_MANUAL', actorId: admin.id },
  });
  assert.ok(audit);
  const filtered = await request(
    reader,
    sp + '/roster?search=Nguy%E1%BB%85n&pageSize=10',
  );
  assert.equal(filtered.data.items.length, 1);
  const sheet = (await request(reader, sp + '/attendance-sheet')).data;
  assert.equal(sheet.items.length, 105);
  assert.equal(sheet.summary.expected, 105);
  assert.equal(sheet.summary.present, 1);
  assert.ok(!JSON.stringify(sheet).includes('qrSecret'));
  assert.ok(!JSON.stringify(sheet).includes('SignatureKey'));
  assert.equal(
    (await request(reader, sp + '/roster/' + bulk[0].id + '/signature')).status,
    404,
  );
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxoAAAAASUVORK5CYII=',
    'base64',
  );
  const form = () => {
    const f = new FormData();
    f.set('signature', new Blob([png], { type: 'image/png' }), 'signature.png');
    return f;
  };
  assert.equal(
    (await request(admin, sp + '/proctor-signature', 'POST', form())).status,
    403,
  );
  assert.equal(
    (
      await request(
        proctor,
        `/team-center/attendance/sessions/${created.data.id}/proctor-signature`,
        'POST',
        form(),
      )
    ).status,
    201,
  );
  assert.deepEqual(
    (await request(reader, sp + '/proctor-signature')).buffer,
    png,
  );
  const signedSheet = (await request(reader, sp + '/attendance-sheet')).data;
  assert.equal(signedSheet.sessionMeta.proctorSigned, true);
  // Exercise protected learner signature streaming using the same storage object.
  const signed = await db.offlineSession.findUnique({
    where: { id: created.data.id },
  });
  await db.offlineAttendance.update({
    where: { sessionId_userId: { sessionId: signed.id, userId: bulk[0].id } },
    data: {
      learnerSignatureKey: signed.proctorSignatureKey,
      learnerSignatureDriver: signed.proctorSignatureDriver,
    },
  });
  assert.deepEqual(
    (await request(reader, sp + '/roster/' + bulk[0].id + '/signature')).buffer,
    png,
  );
  assert.equal(
    (await request(other, sp + '/roster/' + bulk[0].id + '/signature')).status,
    403,
  );
  assert.equal((await request(admin, sp + '/close', 'POST')).status, 201);
  assert.equal(
    (await request(reader, sp + '/attendance-sheet')).data.summary.absent,
    104,
  );
  console.log(
    '[PASS] Offline course hours/language, notes/options, admin lifecycle/manual audit, read-only RBAC, assigned signer, protected PNG, full 105-row sheet, private/mismatched course isolation',
  );
};
