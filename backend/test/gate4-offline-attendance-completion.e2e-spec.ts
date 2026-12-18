import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { CourseCompletionService } from '../src/progress/course-completion.service';
import {
  createIsolatedPostgresTestDb,
  type IsolatedPostgresTestDb,
} from './postgres-test-db';

const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

describe('Gate 4 Offline Attendance Completion & FL-17 Compatibility (PG16)', () => {
  jest.setTimeout(60_000);

  let iso: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let jwt: JwtService;
  let uploadDir: string;
  let adminToken: string;
  let learnerToken: string;
  let adminId: string;
  let learnerId: string;
  let orgUnitId: string;
  const internalKey = 'test-internal-api-key-gate4';

  function req(method: 'get' | 'post' | 'patch' | 'delete', path: string, token = adminToken) {
    return request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .set('x-internal-api-key', internalKey);
  }

  async function seedActor(
    username: string,
    email: string,
    roleName: string,
    isSystemAdmin: boolean,
    permissions: Record<string, Record<string, boolean>>,
    unitId: string,
  ) {
    const user = await db.user.create({
      data: {
        email,
        username,
        firstName: username,
        lastName: 'Tester',
        employeeCode: `EMP-${username.toUpperCase()}`,
        password: 'hash',
        role: isSystemAdmin ? 'admin' : 'learner',
        canAccessConsole: isSystemAdmin,
        orgUnitId: unitId,
        active: true,
      },
    });
    const role = await db.role.create({
      data: {
        code: `ROLE_${username.toUpperCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        nameI18n: { en: roleName },
        level: isSystemAdmin ? 1 : 2,
        isSystemAdmin,
        permissions,
      },
    });
    await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
    await db.membership.create({
      data: {
        organizationId: 'default-academic',
        userId: user.id,
        role: isSystemAdmin ? 'admin' : 'learner',
        active: true,
      },
    });
    const session = await db.authSession.create({
      data: {
        userId: user.id,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({
      sub: user.id,
      email: user.email,
      role: user.role,
      jti: session.id,
    });
    return { user, token };
  }

  beforeAll(async () => {
    uploadDir = mkdtempSync(join(tmpdir(), 'gate4-uploads-'));
    process.env.MEDIA_LOCAL_DIR = uploadDir;
    process.env.MEDIA_STORAGE_DRIVER = 'local';
    process.env.JWT_SECRET = 'gate4-test-secret';
    process.env.INTERNAL_API_KEY = internalKey;

    iso = createIsolatedPostgresTestDb('gate4');
    db = iso.db;

    const mod = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = mod.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = app.get(JwtService);

    await db.tenantConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default' },
      update: {},
    });
    await db.organization.upsert({
      where: { id: 'default-academic' },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
      update: {
        modules: JSON.stringify(['certifications']),
      },
    });
    await db.siteSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', autoIssueCertificates: true },
      update: { autoIssueCertificates: true },
    });

    const unit = await db.orgUnit.create({
      data: {
        code: 'G4-UNIT',
        nameI18n: { en: 'Gate 4 Unit' },
        active: true,
      },
    });
    orgUnitId = unit.id;

    const admin = await seedActor(
      'g4admin',
      'g4admin@test.local',
      'System Admin',
      true,
      {},
      orgUnitId,
    );
    adminToken = admin.token;
    adminId = admin.user.id;

    const learner = await seedActor(
      'g4learner',
      'g4learner@test.local',
      'Learner',
      false,
      {},
      orgUnitId,
    );
    learnerToken = learner.token;
    learnerId = learner.user.id;
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
    rmSync(uploadDir, { recursive: true, force: true });
  });

  it('Seam 1: enables requireAttendanceForCompletion only on OFFLINE courses, preserves duplicate, and enforces FL-16 structural protection', async () => {
    const onlineReject = await req('post', '/admin/courses').send({
      title: 'Online Reject Attendance',
      description: 'Should reject requireAttendanceForCompletion',
      deliveryMode: 'ONLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
    });
    expect(onlineReject.status).toBe(400);

    const offlineCreated = await req('post', '/admin/courses').send({
      title: 'Offline Store Training',
      description: 'Pure offline training',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'PUBLISHED',
      isPublic: false,
    });
    expect(offlineCreated.status).toBe(201);
    expect(offlineCreated.body.requireAttendanceForCompletion).toBe(true);
    expect(offlineCreated.body.status).toBe('PUBLISHED');

    const duplicated = await req(
      'post',
      `/admin/courses/${offlineCreated.body.id}/duplicate`,
    ).send({});
    expect(duplicated.status).toBe(201);
    expect(duplicated.body.requireAttendanceForCompletion).toBe(true);
    expect(duplicated.body.status).toBe('DRAFT');

    await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: offlineCreated.body.id,
        status: 'ACTIVE',
      },
    });

    const metadataUpdate = await req(
      'patch',
      `/admin/courses/${offlineCreated.body.id}`,
    ).send({
      title: 'Offline Store Training Updated',
      requireAttendanceForCompletion: true,
    });
    expect(metadataUpdate.status).toBe(200);
    expect(metadataUpdate.body.title).toBe('Offline Store Training Updated');

    const protectedToggle = await req(
      'patch',
      `/admin/courses/${offlineCreated.body.id}`,
    ).send({
      requireAttendanceForCompletion: false,
    });
    expect(protectedToggle.status).toBe(409);
    expect(protectedToggle.body.code).toBe('COURSE_STRUCTURE_PROTECTED');
  });

  it('Seam 2: completes pure offline and blended courses via qualifying attendance with AND logic and concurrency-safe certificate snapshot', async () => {
    const completion = app.get(CourseCompletionService);
    const pureCourse = await req('post', '/admin/courses').send({
      title: 'Pure Offline Barista',
      description: 'No lessons, attendance only',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'PUBLISHED',
      isPublic: false,
    });
    expect(pureCourse.status).toBe(201);
    const pureCourseId = pureCourse.body.id;

    const pureEnrollment = await db.enrollment.create({
      data: { userId: learnerId, courseId: pureCourseId, status: 'ACTIVE' },
    });

    const cancelledSession = await db.offlineSession.create({
      data: {
        courseId: pureCourseId,
        title: 'Cancelled Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        status: 'CANCELLED',
        qrSecret: 'secret-cancelled',
      },
    });
    await db.offlineAttendance.create({
      data: {
        sessionId: cancelledSession.id,
        userId: learnerId,
        status: 'CHECKED_OUT',
        checkedInAt: new Date(),
        checkedOutAt: new Date(),
        learnerSignatureKey: 'sig/cancelled.png',
        learnerSignatureDriver: 'local',
      },
    });
    const cancelledAttSession = await db.offlineSession.create({
      data: {
        courseId: pureCourseId,
        title: 'Active Session With Cancelled Attendance',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: false,
        requireLearnerSignature: false,
        status: 'CLOSED',
        qrSecret: 'secret-cancelled-att',
      },
    });
    await db.offlineAttendance.create({
      data: {
        sessionId: cancelledAttSession.id,
        userId: learnerId,
        status: 'CANCELLED',
        checkedInAt: new Date(),
      },
    });

    const beforeEval = await completion.evaluateCourseCompletion(
      db,
      learnerId,
      pureCourseId,
    );
    expect(beforeEval.eligible).toBe(false);
    expect(beforeEval.reason).toBe('ATTENDANCE_INCOMPLETE');

    const activeSession = await db.offlineSession.create({
      data: {
        courseId: pureCourseId,
        title: 'Main Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: true,
        requireLearnerSignature: true,
        status: 'SCHEDULED',
        qrSecret: 'secret-active-1',
      },
    });
    await db.offlineAttendance.create({
      data: {
        sessionId: activeSession.id,
        userId: learnerId,
        status: 'REGISTERED',
      },
    });

    await req('post', `/team-center/attendance/sessions/${activeSession.id}/start-checkin`).expect(201);
    const qrIn = await req('get', `/team-center/attendance/sessions/${activeSession.id}/qr`).expect(200);

    await request(app.getHttpServer())
      .post('/learner/attendance/submit')
      .set('Authorization', `Bearer ${learnerToken}`)
      .set('x-internal-api-key', internalKey)
      .field('token', qrIn.body.token)
      .attach('signature', VALID_PNG, 'signature.png')
      .expect(201);

    const afterCheckInEval = await completion.evaluateCourseCompletion(
      db,
      learnerId,
      pureCourseId,
    );
    expect(afterCheckInEval.eligible).toBe(false);
    expect(afterCheckInEval.reason).toBe('ATTENDANCE_INCOMPLETE');

    await req('post', `/team-center/attendance/sessions/${activeSession.id}/start-checkout`).expect(201);
    const qrOut = await req('get', `/team-center/attendance/sessions/${activeSession.id}/qr`).expect(200);

    await Promise.all([
      request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .set('x-internal-api-key', internalKey)
        .send({ token: qrOut.body.token }),
      request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .set('x-internal-api-key', internalKey)
        .send({ token: qrOut.body.token }),
    ]);

    const afterCheckOutEval = await completion.evaluateCourseCompletion(
      db,
      learnerId,
      pureCourseId,
    );
    expect(afterCheckOutEval.eligible).toBe(true);
    expect(afterCheckOutEval.reason).toBeNull();

    const certs = await db.certificate.findMany({
      where: { userId: learnerId, courseId: pureCourseId },
      include: { snapshot: true },
    });
    expect(certs).toHaveLength(1);
    expect(certs[0].approvalStatus).toBe('APPROVED');
    expect(certs[0].snapshot).not.toBeNull();

    const blendedCourse = await req('post', '/admin/courses').send({
      title: 'Blended Offline Course',
      description: 'Offline + lesson + homework',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'DRAFT',
    });
    expect(blendedCourse.status).toBe(201);
    const blendedId = String(blendedCourse.body.id);

    const lesson = await db.lesson.create({
      data: { courseId: blendedId, title: 'Prep Lesson', content: 'Read', order: 1 },
    });
    await db.course.update({
      where: { id: blendedId },
      data: { status: 'PUBLISHED', homeworkEnabled: true },
    });
    const hw = await db.homeworkAssignment.create({
      data: {
        courseId: blendedId,
        title: 'Prep HW',
        prompt: 'Submit prep',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });
    const assessment = await db.assessment.create({
      data: {
        title: 'Blended Required Quiz',
        status: 'PUBLISHED',
        passScore: 1,
        graded: true,
        createdById: adminId,
      },
    });
    await db.courseAssessmentLink.create({
      data: {
        course: { connect: { id: blendedId } },
        assessment: { connect: { id: assessment.id } },
        placement: 'POST_COURSE',
        requiredForCompletion: true,
      },
    });
    await db.enrollment.create({
      data: { userId: learnerId, courseId: blendedId, status: 'ACTIVE' },
    });
    const blendedSession = await db.offlineSession.create({
      data: {
        courseId: blendedId,
        title: 'Blended Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: false,
        requireLearnerSignature: false,
        status: 'CHECK_IN_OPEN',
        qrSecret: 'secret-blended',
      },
    });
    await db.offlineAttendance.create({
      data: { sessionId: blendedSession.id, userId: learnerId, status: 'REGISTERED' },
    });

    await req('patch', `/team-center/attendance/sessions/${blendedSession.id}/roster/${learnerId}`).send({
      status: 'CHECKED_IN',
      note: 'Manual check-in',
    }).expect(200);

    const blendedAfterAtt = await completion.evaluateCourseCompletion(db, learnerId, blendedId);
    expect(blendedAfterAtt.eligible).toBe(false);
    expect(blendedAfterAtt.reason).toBe('LESSONS_INCOMPLETE');

    await db.videoProgress.create({
      data: { userId: learnerId, courseId: blendedId, lessonId: lesson.id, completed: true, watchTime: 60 },
    });
    const blendedAfterLesson = await completion.evaluateCourseCompletion(db, learnerId, blendedId);
    expect(blendedAfterLesson.eligible).toBe(false);
    expect(blendedAfterLesson.reason).toBe('HOMEWORK_INCOMPLETE');

    await db.homeworkSubmission.create({
      data: {
        assignmentId: hw.id,
        userId: learnerId,
        currentStatus: 'APPROVED',
      },
    });
    const blendedAfterHw = await completion.evaluateCourseCompletion(db, learnerId, blendedId);
    expect(blendedAfterHw.eligible).toBe(false);
    expect(blendedAfterHw.reason).toBe('ASSESSMENTS_INCOMPLETE');

    await db.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        userId: learnerId,
        score: 1,
        maxScore: 1,
        passed: true,
        answersJson: [],
      },
    });
    await db.$transaction((tx) => completion.reconcileEnrollment(tx, pureEnrollment.id));
    const blendedFinal = await completion.evaluateCourseCompletion(db, learnerId, blendedId);
    expect(blendedFinal.eligible).toBe(true);
    expect(blendedFinal.reason).toBeNull();
  });

  it('Seam 3: aligns enrollments, learner dashboard, catalog/program progress, admin overview KPIs, unenroll guard, and FL-17 Smart Revoke', async () => {
    const pureCourse = await req('post', '/admin/courses').send({
      title: 'Cross-Surface Offline Course',
      description: 'Pure offline for cross-surface check',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'PUBLISHED',
      isPublic: false,
    });
    expect(pureCourse.status).toBe(201);
    const courseId = pureCourse.body.id;

    const program = await db.learningProgram.create({
      data: {
        title: 'Offline Program',
        status: 'PUBLISHED',
        staged: false,
        courses: {
          create: [{ courseId, order: 1, isRequired: true }],
        },
      },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        course: { connect: { id: courseId } },
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        createdById: adminId,
      },
    });
    const enrollment = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId,
        status: 'ACTIVE',
        assignmentRuleId: rule.id,
        sources: {
          create: {
            organizationId: 'default-academic',
            sourceType: 'COURSE_ASSIGNMENT',
            status: 'ACTIVE',
            sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
            assignmentRuleId: rule.id,
          },
        },
      },
    });

    const session = await db.offlineSession.create({
      data: {
        courseId,
        title: 'Cross-Surface Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: false,
        requireLearnerSignature: false,
        status: 'CHECK_IN_OPEN',
        qrSecret: 'secret-cross',
      },
    });
    await db.offlineAttendance.create({
      data: { sessionId: session.id, userId: learnerId, status: 'REGISTERED' },
    });
    await req('patch', `/team-center/attendance/sessions/${session.id}/roster/${learnerId}`).send({
      status: 'CHECKED_IN',
      note: 'Checked in',
    }).expect(200);

    const myEnrollments = await req('get', '/enrollments/my-courses', learnerToken).expect(200);
    const myEntry = myEnrollments.body.find((e: { courseId: string }) => e.courseId === courseId);
    expect(myEntry).toBeDefined();
    expect(myEntry.completed).toBe(true);
    expect(myEntry.progress).toBe(100);

    const dashboard = await req('get', '/learner/dashboard', learnerToken).expect(200);
    const dashItem = (dashboard.body.mandatoryGroups ?? [])
      .flatMap((g: { courses?: Array<{ courseId: string; status: string; progress: number }> }) => g.courses ?? [])
      .find((c: { courseId: string }) => c.courseId === courseId);
    expect(dashItem).toBeDefined();
    expect(dashItem.status).toBe('COMPLETED');
    expect(dashItem.progress).toBe(100);
    expect(dashboard.body.kpis.completedTotal).toBeGreaterThanOrEqual(1);

    const programDetail = await req('get', `/learner/programs/${program.id}`, learnerToken).expect(200);
    expect(programDetail.body.completed).toBe(true);
    expect(programDetail.body.progress).toBe(100);

    const myCatalog = await req('get', '/learner/my-courses?type=course', learnerToken).expect(200);
    const catalogCourse = myCatalog.body.items.find(
      (i: { kind: string; courseId?: string }) => i.kind === 'course' && i.courseId === courseId,
    );
    expect(catalogCourse).toBeDefined();
    expect(catalogCourse.completed).toBe(true);
    expect(catalogCourse.progress).toBe(100);

    const overview = await req('get', `/admin/overview/summary?courseId=${courseId}`).expect(200);
    expect(overview.body.trainingKpis.completedEnrollments).toBeGreaterThanOrEqual(1);

    await req('delete', `/enrollments/${courseId}`, learnerToken).expect(409);

    const preview = await req(
      'post',
      `/admin/course-assignments/${rule.id}/delete-preview`,
    ).send({ expectedRevision: 1 });
    expect(preview.status).toBe(200);
    expect(preview.body.summary.pairs.protectedByLearning).toBe(1);
    expect(preview.body.summary.pairs.potentiallyRevocable).toBe(0);
    expect(preview.body.summary.offlineImpact.activeOrAttendedPairs).toBe(1);

    const op = await req(
      'post',
      `/admin/course-assignments/${rule.id}/operations/delete`,
    ).send({
      expectedRevision: 1,
      actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
      previewId: preview.body.previewId,
      previewHash: preview.body.previewHash,
      idempotencyKey: `gate4-del-${Date.now()}`,
    });
    expect(op.status).toBe(201);
    const stillActive = await db.enrollment.findUnique({ where: { id: enrollment.id } });
    expect(stillActive?.status).toBe('ACTIVE');
  });

  it('Seam 4: preserves committed attendance & signature on reconciliation failure/crash and recovers durably & idempotently without re-checkout', async () => {
    const completion = app.get(CourseCompletionService);
    const courseRes = await req('post', '/admin/courses').send({
      title: 'Two-Tx Recovery Course',
      description: 'Tests TX1/TX2 failure and durable recovery',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'PUBLISHED',
      isPublic: false,
    });
    expect(courseRes.status).toBe(201);
    const courseId = String(courseRes.body.id);

    await db.enrollment.create({
      data: { userId: learnerId, courseId, status: 'ACTIVE' },
    });
    const session = await db.offlineSession.create({
      data: {
        courseId,
        title: 'Recovery Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: true,
        requireLearnerSignature: true,
        status: 'CHECK_IN_OPEN',
        checkInOpenedAt: new Date(),
        qrSecret: 'secret-recovery',
      },
    });
    await db.offlineAttendance.create({
      data: { sessionId: session.id, userId: learnerId, status: 'REGISTERED' },
    });

    const qrIn = await req(
      'get',
      `/team-center/attendance/sessions/${session.id}/qr`,
    ).expect(200);
    await request(app.getHttpServer())
      .post('/learner/attendance/submit')
      .set('Authorization', `Bearer ${learnerToken}`)
      .set('x-internal-api-key', internalKey)
      .field('token', qrIn.body.token)
      .attach('signature', VALID_PNG, 'signature.png')
      .expect(201);

    await req(
      'post',
      `/team-center/attendance/sessions/${session.id}/start-checkout`,
    ).expect(201);
    const qrOut = await req(
      'get',
      `/team-center/attendance/sessions/${session.id}/qr`,
    ).expect(200);

    const origReconcile = completion.reconcileEnrollmentByUserCourse.bind(completion);
    completion.reconcileEnrollmentByUserCourse = async () => {
      throw new Error('Injected TX2 reconciliation failure');
    };
    try {
      const checkoutRes = await request(app.getHttpServer())
        .post('/learner/attendance/submit')
        .set('Authorization', `Bearer ${learnerToken}`)
        .set('x-internal-api-key', internalKey)
        .send({ token: qrOut.body.token });
      expect(checkoutRes.status).toBe(201);
      expect(checkoutRes.body.status).toBe('CHECKED_OUT');
    } finally {
      completion.reconcileEnrollmentByUserCourse = origReconcile;
    }

    const attAfterFail = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: session.id, userId: learnerId } },
    });
    expect(attAfterFail.status).toBe('CHECKED_OUT');
    expect(attAfterFail.learnerSignatureKey).toBeTruthy();
    expect(
      existsSync(join(uploadDir, attAfterFail.learnerSignatureKey!)),
    ).toBe(true);

    const certsBeforeRecovery = await db.certificate.findMany({
      where: { userId: learnerId, courseId },
    });
    expect(certsBeforeRecovery).toHaveLength(0);

    await req(
      'post',
      `/team-center/attendance/sessions/${session.id}/close`,
    ).expect(201);

    const firstRecovery = await completion.recoverPendingAttendanceCompletions();
    expect(firstRecovery.reconciled).toBeGreaterThanOrEqual(1);
    expect(firstRecovery.failed).toBe(0);

    const certsAfterRecovery = await db.certificate.findMany({
      where: { userId: learnerId, courseId },
      include: { snapshot: true },
    });
    expect(certsAfterRecovery).toHaveLength(1);
    expect(certsAfterRecovery[0].approvalStatus).toBe('APPROVED');
    expect(certsAfterRecovery[0].snapshot).not.toBeNull();

    const secondRecovery = await completion.recoverPendingAttendanceCompletions();
    expect(secondRecovery.scanned).toBe(0);
    expect(secondRecovery.reconciled).toBe(0);
  });

  it('Seam 5: handles concurrent attendance cancellation and completion reconciliation while preserving approved certificates', async () => {
    const completion = app.get(CourseCompletionService);
    const courseRes = await req('post', '/admin/courses').send({
      title: 'Concurrent Cancel Preserve Cert Course',
      description: 'Tests concurrent cancel and certificate preservation',
      deliveryMode: 'OFFLINE',
      instructorId: adminId,
      requireAttendanceForCompletion: true,
      certificationEnabled: true,
      status: 'PUBLISHED',
      isPublic: false,
    });
    expect(courseRes.status).toBe(201);
    const courseId = String(courseRes.body.id);

    const enrollment = await db.enrollment.create({
      data: { userId: learnerId, courseId, status: 'ACTIVE' },
    });
    const session = await db.offlineSession.create({
      data: {
        courseId,
        title: 'Concurrent Session',
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() + 3600_000),
        proctorUserId: adminId,
        requireCheckOut: false,
        requireLearnerSignature: false,
        status: 'CHECK_IN_OPEN',
        checkInOpenedAt: new Date(),
        qrSecret: 'secret-concurrent',
      },
    });
    await db.offlineAttendance.create({
      data: { sessionId: session.id, userId: learnerId, status: 'REGISTERED' },
    });

    await req(
      'patch',
      `/team-center/attendance/sessions/${session.id}/roster/${learnerId}`,
    )
      .send({ status: 'CHECKED_IN', note: 'Present' })
      .expect(200);

    const initialCert = await db.certificate.findFirst({
      where: { userId: learnerId, courseId },
      include: { snapshot: true },
    });
    expect(initialCert?.approvalStatus).toBe('APPROVED');
    expect(initialCert?.snapshot).not.toBeNull();

    const [cancelRes] = await Promise.all([
      req(
        'patch',
        `/team-center/attendance/sessions/${session.id}/roster/${learnerId}/cancel`,
      ).send({ note: 'Proctor revoked attendance after check-in' }),
      db.$transaction((tx) => completion.reconcileEnrollment(tx, enrollment.id)),
    ]);
    expect(cancelRes.status).toBe(200);

    const cancelledAtt = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: session.id, userId: learnerId } },
    });
    expect(cancelledAtt.status).toBe('CANCELLED');
    expect(cancelledAtt.checkedInAt).not.toBeNull();

    const preservedCerts = await db.certificate.findMany({
      where: { userId: learnerId, courseId },
      include: { snapshot: true },
    });
    expect(preservedCerts).toHaveLength(1);
    expect(preservedCerts[0].approvalStatus).toBe('APPROVED');
    expect(preservedCerts[0].snapshot).not.toBeNull();
  });
});
