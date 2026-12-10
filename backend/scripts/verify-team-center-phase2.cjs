// Real HTTP + PostgreSQL regression checks; reuses the report harness's isolated setup.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });
const schema = `e2e_attendance_${randomBytes(6).toString('hex')}`;
const url = new URL(process.env.TEST_DATABASE_URL || process.env.DATABASE_URL);
url.searchParams.set('schema', schema);
process.env.DATABASE_URL = url.toString();
process.env.AUTO_MIGRATE = 'false';
process.env.EMAIL_ENABLED = 'false';
process.env.TRAINING_WORKER_ENABLED = 'false';
process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
process.env.MEDIA_STORAGE_DRIVER = 'local';
process.env.MEDIA_LOCAL_DIR = path.join(root, 'test-results', schema);
const dist = (p) => require(path.join(root, 'dist', p));

async function run() {
  const { PrismaClient } = require('@prisma/client');
  const cleanup = new PrismaClient();
  let app;
  try {
    execFileSync(
      process.execPath,
      [require.resolve('prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: root, stdio: 'pipe' },
    );
    const { NestFactory } = require('@nestjs/core');
    const { ValidationPipe } = require('@nestjs/common');
    const { JwtService } = require('@nestjs/jwt');
    app = await NestFactory.create(dist('app.module').AppModule, {
      logger: ['error'],
    });
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.listen(0);
    const base = (await app.getUrl()).replace('[::1]', 'localhost');
    const db = app.get(dist('prisma/prisma.service').PrismaService);
    const jwt = new JwtService({
      secret: dist('auth/constants').jwtConstants.secret,
    });
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
    });
    const user = (username) =>
      db.user.create({
        data: {
          username,
          email: `${username}@test.invalid`,
          password: 'h',
          memberships: {
            create: { organizationId: 'default-academic', role: 'student' },
          },
        },
      });
    const proctor = await user('proctor'),
      other = await user('other');
    const learners = await Promise.all(
      Array.from({ length: 5 }, (_, i) => user(`learner_${i}`)),
    );
    const course = await db.course.create({
      data: {
        title: 'Offline course',
        code: 'SAFE-101',
        deliveryMode: 'OFFLINE',
        requireAttendanceForCompletion: false,
        certificationEnabled: true,
        price: 0,
        authorId: proctor.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    await db.siteSettings.upsert({
      where: { id: 'default' },
      update: { autoIssueCertificates: false },
      create: { autoIssueCertificates: false },
    });
    const session = await db.offlineSession.create({
      data: {
        title: 'Class',
        courseId: course.id,
        proctorUserId: proctor.id,
        qrSecret: 'test-secret',
        startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 3600000),
        capacity: 1,
      },
    });
    const completionLesson = await db.lesson.create({
      data: { courseId: course.id, title: 'Required lesson', order: 1 },
    });
    for (const learner of learners)
      await db.enrollment.create({
        data: { userId: learner.id, courseId: course.id },
      });
    const request = async (actor, p, method = 'GET', body) => {
      const form = body instanceof FormData;
      const r = await fetch(base + p, {
        method,
        headers: {
          Authorization: `Bearer ${jwt.sign({ sub: actor.id })}`,
          ...(!form ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined
          ? { body: form ? body : JSON.stringify(body) }
          : {}),
      });
      const buffer = Buffer.from(await r.arrayBuffer());
      let data;
      try {
        data = JSON.parse(buffer.toString());
      } catch {
        data = null;
      }
      return { status: r.status, data, buffer };
    };
    const scope = await request(proctor, '/team-center/scope');
    assert.equal(scope.status, 200);
    assert.equal(scope.data.hasAccess, true);
    assert.equal(scope.data.hasDashboardAccess, false);
    assert.equal(scope.data.hasAttendanceAccess, true);
    for (const p of ['reports/units', 'certificates'])
      assert.equal((await request(proctor, '/team-center/' + p)).status, 403);
    console.log(
      '[PASS] Proctor capability without manager access; reports/certificates remain forbidden',
    );
    const admin = await user('admin');
    await db.user.update({ where: { id: admin.id }, data: { role: 'admin' } });
    const online = await db.course.create({
      data: {
        title: 'Online',
        price: 0,
        authorId: admin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
      },
    });
    const orderPath = '/admin/courses/learner-order';
    const orderedIds = [online.id, course.id];
    assert.equal((await request(proctor, orderPath, 'PUT', { orderedIds })).status, 403);
    await request(proctor, `/courses/${course.id}`, 'PATCH', { learnerDisplayOrder: 42 });
    await request(admin, `/courses/${course.id}`, 'PATCH', { learnerDisplayOrder: 42 });
    assert.notEqual(
      (await db.course.findUniqueOrThrow({ where: { id: course.id } })).learnerDisplayOrder,
      42,
    );
    const initialCourses = await request(admin, '/admin/courses?paginated=true');
    assert.deepEqual(initialCourses.data.items.map(({ id }) => id), [course.id, online.id]);
    assert.equal(initialCourses.data.items[0]._count.offlineSessions, 1);
    assert.equal(initialCourses.data.items[0]._count.lessons, 1);
    assert.equal(initialCourses.data.items[1]._count.offlineSessions, 0);
    assert.equal((await request(admin, orderPath, 'PUT', { orderedIds })).status, 200);
    const appended = await db.course.create({
      data: {
        title: 'A newly created course',
        price: 0,
        authorId: admin.id,
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const expectedOrder = [...orderedIds, appended.id];
    for (const [route, paginated] of [
      ['/admin/courses?paginated=true', true],
      ['/admin/courses', false],
      ['/courses', false],
      ['/learner/catalog?type=course', true],
    ]) {
      const result = await request(admin, route);
      assert.equal(result.status, 200);
      assert.deepEqual((paginated ? result.data.items : result.data).map(({ id }) => id), expectedOrder);
    }
    const orderedSessions = await request(proctor, '/team-center/attendance/sessions');
    assert.equal(orderedSessions.data.find(({ id }) => id === session.id).course.learnerDisplayOrder, 1);
    console.log('[PASS] Admin-only course ordering, new course append, catalog and attendance order');
    const input = {
      title: 'Admin class',
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt.toISOString(),
      proctorUserId: proctor.id,
      requireLearnerSignature: false,
    };
    assert.equal(
      (
        await request(
          admin,
          `/admin/courses/${online.id}/sessions`,
          'POST',
          input,
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          learners[0],
          `/admin/courses/${course.id}/sessions`,
          'POST',
          input,
        )
      ).status,
      403,
    );
    const adminSession = await request(
      admin,
      `/admin/courses/${course.id}/sessions`,
      'POST',
      input,
    );
    assert.equal(adminSession.status, 201);
    assert.ok(!('qrSecret' in adminSession.data));
    const adminSessionsPath = `/admin/courses/${course.id}/sessions`;
    const learnerSessionsPath = `/learner/courses/${course.id}/sessions`;
    const sessionIds = async (actor, endpoint) => {
      const result = await request(actor, endpoint);
      assert.equal(result.status, 200);
      return result.data.map(({ id }) => id);
    };
    const sessionOrder = [adminSession.data.id, session.id];
    const reorderPath = adminSessionsPath + '/reorder';
    assert.deepEqual(await sessionIds(admin, adminSessionsPath), [...sessionOrder].reverse());
    assert.equal(
      (await request(learners[0], reorderPath, 'PUT', { orderedIds: sessionOrder })).status,
      403,
    );
    assert.equal(
      (await request(admin, reorderPath, 'PUT', { orderedIds: sessionOrder.slice(0, 1) })).status,
      409,
    );
    assert.equal(
      (await request(admin, reorderPath, 'PUT', { orderedIds: sessionOrder })).status,
      200,
    );
    const earlier = await request(admin, adminSessionsPath, 'POST', {
      ...input,
      startsAt: new Date(session.startsAt.getTime() - 3600000).toISOString(),
    });
    assert.equal(earlier.status, 201);
    const expectedSessionOrder = [...sessionOrder, earlier.data.id];
    assert.deepEqual(await sessionIds(admin, adminSessionsPath), expectedSessionOrder);
    assert.deepEqual(await sessionIds(learners[0], learnerSessionsPath), expectedSessionOrder);
    assert.equal(
      (await request(admin, `${adminSessionsPath}/${earlier.data.id}`, 'DELETE')).status,
      200,
    );
    console.log('[PASS] Offline session order is shared by admin and learner, including append');
    const adminPrefix = `/admin/courses/${course.id}/sessions/${adminSession.data.id}`;
    assert.equal(
      (await request(admin, adminPrefix, 'PATCH', { title: 'Edited class' }))
        .status,
      200,
    );
    assert.equal(
      (
        await request(admin, adminPrefix + '/roster', 'POST', {
          userIds: learners.map((u) => u.id),
        })
      ).status,
      201,
    );
    assert.equal(
      (await request(admin, adminPrefix, 'DELETE')).data.deleted,
      true,
    );
    const privateOrg = await db.organization.create({
      data: { name: 'Private' },
    });
    const privateCourse = await db.course.create({
      data: {
        title: 'Private',
        price: 0,
        authorId: admin.id,
        organizationId: privateOrg.id,
        deliveryMode: 'OFFLINE',
      },
    });
    assert.equal(
      (await request(admin, `/admin/courses/${privateCourse.id}/sessions`))
        .status,
      404,
    );
    assert.equal(
      (
        await request(admin, `/admin/courses/${online.id}`, 'PATCH', {
          requireAttendanceForCompletion: true,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(admin, '/admin/settings', 'PATCH', {
          showLegacyOrganizationsNav: true,
        })
      ).status,
      200,
    );
    assert.equal(
      (await request(admin, '/site-settings/public')).data
        .showLegacyOrganizationsNav,
      true,
    );
    console.log(
      '[PASS] Admin CRUD/roster, permissions, private workspace 404, ONLINE configuration guard, public navigation settings',
    );
    await require('./verify-offline-course-admin.cjs')(db, request, {admin,proctor,other,learners,online,privateCourse});
    const reg = await Promise.all(
      learners.map((u) =>
        request(
          u,
          `/learner/offline-sessions/${session.id}/register`,
          'POST',
          {},
        ),
      ),
    );
    assert.equal(reg.filter((r) => r.status === 201).length, 1);
    assert.equal(reg.filter((r) => r.status === 409).length, 4);
    const learner = learners[reg.findIndex((r) => r.status === 201)];
    const prefix = `/team-center/attendance/sessions/${session.id}`;
    const assigned = await request(proctor, '/team-center/attendance/sessions');
    assert.equal(assigned.status, 200);
    assert.equal(assigned.data.find((item) => item.id === session.id)?.course.code, 'SAFE-101');
    const unassigned = await request(other, '/team-center/attendance/sessions');
    assert.equal(unassigned.status, 200);
    assert.ok(unassigned.data.every((item) => item.courseId !== course.id));
    assert.equal(
      (await request(other, prefix + '/start-checkin', 'POST', {})).status,
      403,
    );
    const sessionData = {
      title: 'Outside hours',
      courseId: course.id,
      proctorUserId: proctor.id,
      qrSecret: 'secret',
    };
    for (const delta of [-7200000, 7200000]) {
      const outside = await db.offlineSession.create({
        data: {
          ...sessionData,
          startsAt: new Date(Date.now() + delta),
          endsAt: new Date(Date.now() + delta + 3600000),
        },
      });
      assert.equal(
        (
          await request(
            proctor,
            `/team-center/attendance/sessions/${outside.id}/start-checkin`,
            'POST',
            {},
          )
        ).status,
        400,
      );
    }
    assert.equal((await request(proctor, prefix + '/qr')).status, 400);
    assert.equal(
      (await request(proctor, prefix + '/start-checkin', 'POST', {})).status,
      201,
    );
    const qrIn = (await request(proctor, prefix + '/qr')).data;
    assert.ok(qrIn.token && !('qrSecret' in qrIn));
    assert.equal((await request(other, prefix + '/qr')).status, 403);
    assert.equal(
      (
        await request(
          learner,
          `/learner/attendance/resolve?token=${encodeURIComponent(qrIn.token)}`,
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await request(learner, '/learner/attendance/submit', 'POST', {
          token: qrIn.token,
        })
      ).status,
      400,
    );
    const { signAttendanceToken } = dist('attendance/attendance-qr');
    for (const token of [
      qrIn.token.slice(0, -1) + (qrIn.token.endsWith('0') ? '1' : '0'),
      signAttendanceToken(
        session.id,
        'IN',
        session.qrSecret,
        Math.floor(Date.now() / 60000) - 3,
      ),
    ])
      assert.equal(
        (
          await request(
            learner,
            `/learner/attendance/resolve?token=${encodeURIComponent(token)}`,
          )
        ).status,
        400,
      );
    const unknownToken = signAttendanceToken(
      '00000000-0000-4000-8000-000000000000',
      'IN',
      'unknown',
    );
    assert.equal(
      (
        await request(
          learner,
          `/learner/attendance/resolve?token=${encodeURIComponent(unknownToken)}`,
        )
      ).status,
      400,
    );
    assert.equal(
      await db.auditLog.count({
        where: { action: 'ATTENDANCE_QR_SCAN', resourceId: session.id },
      }),
      3,
    );
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxoAAAAASUVORK5CYII=',
      'base64',
    );
    const form = (token, bytes = png) => {
      const f = new FormData();
      if (token) f.set('token', token);
      f.set(
        'signature',
        new Blob([bytes], { type: 'image/png' }),
        'signature.png',
      );
      return f;
    };
    for (const bytes of [Buffer.from('fake png'), Buffer.alloc(512 * 1024 + 5)])
      assert.equal(
        (
          await request(
            proctor,
            prefix + '/proctor-signature',
            'POST',
            form(null, bytes),
          )
        ).status,
        400,
      );
    assert.equal(
      (await request(proctor, prefix + '/proctor-signature', 'POST', form()))
        .status,
      201,
    );
    assert.deepEqual(
      (await request(proctor, prefix + '/proctor-signature')).buffer,
      png,
    );
    assert.equal(
      (await request(other, prefix + '/proctor-signature')).status,
      403,
    );
    assert.equal(
      (
        await request(
          learner,
          '/learner/attendance/submit',
          'POST',
          form(qrIn.token),
        )
      ).data.status,
      'CHECKED_IN',
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: learner.id, courseId: course.id },
      }),
      0,
    );
    assert.equal(
      (
        await request(learner, '/learner/attendance/submit', 'POST', {
          token: qrIn.token,
        })
      ).data.alreadyRecorded,
      true,
    );
    assert.equal(
      (await request(proctor, prefix + '/close', 'POST', {})).status,
      409,
    );
    await db.offlineSession.update({
      where: { id: session.id },
      data: { capacity: 5 },
    });
    const absent = learners.find((u) => u.id !== learner.id);
    await request(
      absent,
      `/learner/offline-sessions/${session.id}/register`,
      'POST',
      {},
    );
    assert.equal(
      (await request(proctor, prefix + '/start-checkout', 'POST', {})).status,
      201,
    );
    assert.equal(
      (
        await request(learner, '/learner/attendance/submit', 'POST', {
          token: qrIn.token,
        })
      ).status,
      400,
    );
    const qrOut = (await request(proctor, prefix + '/qr')).data;
    assert.equal(
      (
        await request(absent, '/learner/attendance/submit', 'POST', {
          token: qrOut.token,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await request(learner, '/learner/attendance/submit', 'POST', {
          token: qrOut.token,
        })
      ).data.status,
      'CHECKED_OUT',
    );
    assert.equal(
      (await request(proctor, prefix + '/close', 'POST', {})).status,
      201,
    );
    assert.equal(
      (
        await db.offlineAttendance.findUnique({
          where: {
            sessionId_userId: { sessionId: session.id, userId: absent.id },
          },
        })
      ).status,
      'ABSENT',
    );
    assert.equal((await request(proctor, prefix + '/qr')).status, 400);
    assert.equal(
      (await request(proctor, prefix + '/roster?filter=PRESENT')).data.summary
        .present,
      1,
    );
    console.log(
      '[PASS] Capacity race (1/5), hours, assigned proctor, QR phase/signature/expiry, PNG storage/stream/limits, idempotence, checkout prerequisite, absent on close',
    );
    await db.videoProgress.create({
      data: {
        userId: learner.id,
        courseId: course.id,
        lessonId: completionLesson.id,
        completed: true,
      },
    });
    const learnerEnrollment = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: learner.id, courseId: course.id } },
    });
    await db.$transaction((tx) =>
      app
        .get(dist('progress/course-completion.service').CourseCompletionService)
        .reconcileEnrollment(tx, learnerEnrollment.id),
    );
    const candidate = await db.certificate.findFirst({
      where: { userId: learner.id, courseId: course.id },
    });
    assert.ok(candidate);
    assert.equal(candidate.approvalStatus, 'PENDING');
    assert.equal(candidate.issuedAt, null);
    assert.equal(
      (
        await db.enrollment.findUnique({
          where: {
            userId_courseId: { userId: learner.id, courseId: course.id },
          },
        })
      ).progress,
      0,
    );
    const unit = await db.orgUnit.create({
      data: { code: 'OFFLINE_TEST', nameI18n: {}, managerUserId: other.id },
    });
    await db.user.update({
      where: { id: learner.id },
      data: { orgUnitId: unit.id },
    });
    const report = await request(other, '/team-center/reports/units');
    assert.equal(report.status, 200);
    assert.equal(report.data.summary.completedEnrollments, 1);
    assert.ok(
      (
        await request(other, '/team-center/certificates?source=COURSE')
      ).data.items.some((c) => c.id === candidate.id),
    );
    const dashboard = await request(learner, '/learner/dashboard');
    assert.equal(dashboard.status, 200);
    const myCourses = await request(learner, '/learner/my-courses');
    assert.equal(myCourses.status, 200);
    assert.ok(JSON.stringify(myCourses.data).includes('COMPLETED'));
    // Self-reported attendance does not gate completion; lessons and homework do.
    const noOut = await db.offlineSession.create({
      data: {
        ...sessionData,
        title: 'No checkout',
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        requireCheckOut: false,
        requireLearnerSignature: false,
      },
    });
    const p2 = `/team-center/attendance/sessions/${noOut.id}`;
    const next = learners.find(
      (u) => u.id !== learner.id && u.id !== absent.id,
    );
    await request(
      next,
      `/learner/offline-sessions/${noOut.id}/register`,
      'POST',
      {},
    );
    const homework = await db.homeworkAssignment.create({
      data: {
        title: 'Required',
        prompt: 'Required',
        courseId: course.id,
        requiredForCompletion: true,
        status: 'PUBLISHED',
      },
    });
    await db.course.update({
      where: { id: course.id },
      data: { homeworkEnabled: true },
    });
    await request(proctor, p2 + '/start-checkin', 'POST', {});
    const noOutQr = (await request(proctor, p2 + '/qr')).data;
    assert.equal(
      (
        await request(next, '/learner/attendance/submit', 'POST', {
          token: noOutQr.token,
        })
      ).data.status,
      'CHECKED_IN',
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: next.id, courseId: course.id },
      }),
      0,
    );
    assert.equal(
      (
        await db.enrollment.findUnique({
          where: { userId_courseId: { userId: next.id, courseId: course.id } },
        })
      ).progress,
      0,
    );
    await db.homeworkSubmission.create({
      data: {
        userId: next.id,
        assignmentId: homework.id,
        currentStatus: 'APPROVED',
      },
    });
    await db.videoProgress.create({
      data: {
        userId: next.id,
        courseId: course.id,
        lessonId: completionLesson.id,
        completed: true,
      },
    });
    const enrollment = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: next.id, courseId: course.id } },
    });
    await db.$transaction((tx) =>
      app
        .get(dist('progress/course-completion.service').CourseCompletionService)
        .reconcileEnrollment(tx, enrollment.id),
    );
    assert.equal(
      await db.certificate.count({
        where: { userId: next.id, courseId: course.id },
      }),
      1,
    );
    assert.equal(
      (await request(proctor, p2 + '/close', 'POST', {})).status,
      201,
    );
    // Manual updates require an audit note and never bypass the checkout prerequisite.
    const manualSession = await db.offlineSession.create({
      data: {
        ...sessionData,
        title: 'Manual',
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        requireLearnerSignature: false,
      },
    });
    const mp = `/team-center/attendance/sessions/${manualSession.id}`;
    await request(
      absent,
      `/learner/offline-sessions/${manualSession.id}/register`,
      'POST',
      {},
    );
    await request(proctor, mp + '/start-checkin', 'POST', {});
    assert.equal(
      (
        await request(proctor, mp + `/roster/${absent.id}`, 'PATCH', {
          status: 'CHECKED_IN',
          note: 'Verified in person',
        })
      ).status,
      200,
    );
    assert.equal(
      await db.auditLog.count({
        where: { action: 'ATTENDANCE_MANUAL', actorId: proctor.id },
      }),
      1,
    );
    assert.equal(
      (
        await request(
          proctor,
          mp + `/roster/${absent.id}`,
          'PATCH',
          { status: 'CHECKED_IN', note: 'Duplicate check-in' },
        )
      ).status,
      409,
    );
    assert.equal(
      (
        await request(
          proctor,
          mp + `/roster/${absent.id}/cancel`,
          'PATCH',
          { note: 'Wrong learner scanned the displayed code' },
        )
      ).status,
      200,
    );
    assert.equal(
      await db.auditLog.count({
        where: { action: 'ATTENDANCE_CANCELLED', actorId: proctor.id },
      }),
      1,
    );
    assert.equal(
      (
        await request(
          admin,
          `/admin/courses/${course.id}/sessions/${manualSession.id}`,
          'DELETE',
        )
      ).data.status,
      'CANCELLED',
    );
    assert.equal(
      await db.offlineAttendance.count({
        where: { sessionId: manualSession.id },
      }),
      1,
    );
    console.log(
      '[PASS] Learner self-report QR audit/idempotence/cancellation; completion and certificates follow lessons/coursework, not attendance',
    );
    const expiredOpen = await db.offlineSession.create({
      data: {
        ...sessionData,
        title: 'Expired open session',
        startsAt: new Date(Date.now() - 7200000),
        endsAt: new Date(Date.now() - 3600000),
        status: 'CHECK_IN_OPEN',
      },
    });
    const expiredPrefix = `/team-center/attendance/sessions/${expiredOpen.id}`;
    assert.equal(
      (await request(proctor, expiredPrefix + '/start-checkout', 'POST', {}))
        .status,
      201,
    );
    assert.equal((await request(proctor, expiredPrefix + '/qr')).status, 400);
    assert.equal(
      (await request(proctor, expiredPrefix + '/close', 'POST', {})).status,
      201,
    );
    console.log(
      '[PASS] Proctor can finish an expired open session without enabling late learner QR submissions',
    );
    const absentOnly = await db.offlineSession.create({
      data: {
        ...sessionData,
        title: 'Absent-only history',
        startsAt: session.startsAt,
        endsAt: session.endsAt,
        status: 'CLOSED',
        attendances: { create: { userId: absent.id, status: 'ABSENT' } },
      },
    });
    assert.equal(
      (
        await request(
          admin,
          `/admin/courses/${course.id}/sessions/${absentOnly.id}`,
          'DELETE',
        )
      ).data.status,
      'CANCELLED',
    );
    assert.equal(
      await db.offlineAttendance.count({
        where: { sessionId: absentOnly.id, status: 'ABSENT' },
      }),
      1,
    );
    console.log(
      '[PASS] Absent-only attendance history is preserved on session deletion',
    );
    const courseworkSession = await request(admin, adminSessionsPath, 'POST', input);
    assert.equal(courseworkSession.status, 201);
    const sessionId = courseworkSession.data.id;
    const assessment = await db.assessment.create({
      data: { title: 'Session assessment', status: 'PUBLISHED', visibility: 'ASSIGNED_ONLY' },
    });
    const linkPath = `/admin/assessments/${assessment.id}/course-links`;
    const linkPayload = { courseId: course.id, placement: 'SESSION', sessionId };
    assert.equal((await request(learner, linkPath, 'POST', linkPayload)).status, 403);
    assert.equal(
      (await request(admin, linkPath, 'POST', { ...linkPayload, courseId: online.id })).status,
      404,
    );
    const link = await request(admin, linkPath, 'POST', linkPayload);
    assert.equal(link.status, 201);
    assert.equal(link.data.session.id, sessionId);
    const assessmentLinksPath = `/admin/courses/${course.id}/assessment-links`;
    assert.equal((await request(admin, assessmentLinksPath)).data.counts.session, 1);
    assert.equal((await request(admin, assessmentLinksPath + '/reorder', 'PUT', {
      placement: 'SESSION', sessionId, orderedLinkIds: [link.data.id],
    })).status, 200);
    const homeworkPath = `/admin/courses/${course.id}/homework/assignments`;
    const homeworkInput = { title: 'Session homework', prompt: 'Submit your work', status: 'PUBLISHED', sessionId };
    assert.equal(
      (await request(admin, `/admin/courses/${online.id}/homework/assignments`, 'POST', homeworkInput)).status,
      404,
    );
    const sessionHomework = await request(admin, homeworkPath, 'POST', homeworkInput);
    assert.equal(sessionHomework.status, 201);
    assert.equal((await request(admin, homeworkPath)).data.items.find((item) => item.id === sessionHomework.data.id).session.id, sessionId);
    const learnerCourse = await request(learner, `/courses/${course.id}`);
    assert.equal(learnerCourse.data.assessmentLinks.find((item) => item.id === link.data.id).sessionId, sessionId);
    const learnerHomework = await request(learner, `/courses/${course.id}/homework`);
    assert.equal(learnerHomework.data.items.find((item) => item.id === sessionHomework.data.id).session.id, sessionId);
    const learnerAssessment = await request(learner, `/learner/assessments/${assessment.id}`);
    assert.equal(learnerAssessment.status, 200);
    assert.equal(learnerAssessment.data.linkedCourse.sessionTitle, courseworkSession.data.title);
    assert.equal((await request(admin, `${adminSessionsPath}/${sessionId}`, 'DELETE')).status, 409);
    console.log('[PASS] Admin and learner session coursework, scoped links, and deletion protection');

    const onlineLesson = await db.lesson.create({
      data: { courseId: online.id, title: 'Online chapter', order: 1 },
    });
    const chapterLink = await request(admin, linkPath, 'POST', {
      placement: 'CHAPTER', courseId: online.id, chapterId: onlineLesson.id,
    });
    assert.equal(chapterLink.status, 201);
    assert.equal(chapterLink.data.chapterId, onlineLesson.id);
    const chapterHomework = await request(admin, `/admin/courses/${online.id}/homework/assignments`, 'POST', {
      title: 'Chapter homework', prompt: 'Submit your work', lessonId: onlineLesson.id,
    });
    assert.equal(chapterHomework.status, 201);
    assert.equal(chapterHomework.data.lessonId, onlineLesson.id);
    const movedHomework = await request(admin, `${homeworkPath}/${sessionHomework.data.id}`, 'PATCH', {
      sessionId: null,
    });
    assert.equal(movedHomework.status, 200);
    assert.equal(movedHomework.data.sessionId, null);
    console.log('[PASS] Online chapter coursework and changing homework scope');
    if (process.env.TEAM_CENTER_BROWSER_VERIFY === 'true')
      await require('./team-center-browser.verify.cjs')({
        db,
        apiBase: base,
        jwt,
        proctor,
        learner,
      });
  } finally {
    if (app) await app.close();
    await cleanup.$executeRawUnsafe(
      `DROP SCHEMA IF EXISTS "${schema}" CASCADE`,
    );
    const remaining =
      await cleanup.$queryRaw`SELECT schema_name FROM information_schema.schemata WHERE schema_name = ${schema}`;
    assert.equal(remaining.length, 0);
    await cleanup.$disconnect();
    await require('node:fs/promises').rm(process.env.MEDIA_LOCAL_DIR, {
      recursive: true,
      force: true,
    });
    console.log('[PASS] Isolated schema and signature files removed');
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
