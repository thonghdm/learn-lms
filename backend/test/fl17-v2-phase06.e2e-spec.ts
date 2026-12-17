import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 06 — Smart Revoke & Learning Data Protection (S01-S28, S30, C12-C16)', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let worker: AssignmentOperationsWorker;
  let targets: EnrollmentTargetsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-phase06';

  const apiPost = (path: string, token: string) =>
    request(app.getHttpServer())
      .post(path)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${token}`);
  const apiGet = (path: string, token: string) =>
    request(app.getHttpServer())
      .get(path)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${token}`);
  const apiDelete = (path: string, token: string) =>
    request(app.getHttpServer())
      .delete(path)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${token}`);

  async function createActor(
    perms: string[],
    options?: { isSystemAdmin?: boolean; activeMembership?: boolean; active?: boolean },
  ) {
    const userId = uid('actor');
    const roleId = uid('role');
    const permMap: Record<string, Record<string, boolean>> = {};
    for (const p of perms) {
      const [mod, act] = p.split(':');
      if (mod && act) {
        permMap[mod] = { ...(permMap[mod] ?? {}), [act]: true };
      }
    }
    await db.role.create({
      data: {
        id: roleId,
        code: uid('ROLE'),
        nameI18n: { en: 'Test Role', vi: 'Test Role', 'zh-TW': 'Test Role' },
        level: 10,
        permissions: permMap,
        isSystemAdmin: options?.isSystemAdmin ?? false,
      },
    });
    await db.user.create({
      data: {
        id: userId,
        username: uid('user'),
        email: `${uid('u')}@example.com`,
        password: 'hash',
        firstName: 'Admin',
        lastName: 'Tester',
        active: options?.active ?? true,
        canAccessConsole: true,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'admin',
        active: options?.activeMembership ?? true,
      },
    });
    await db.userRole.create({
      data: { userId, roleId },
    });
    const session = await db.authSession.create({
      data: {
        userId,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const token = jwt.sign({
      sub: userId,
      jti: session.id,
    });
    return { userId, roleId, token };
  }

  async function createLearner(orgUnitId?: string) {
    const userId = uid('learner');
    await db.user.create({
      data: {
        id: userId,
        username: uid('lrn'),
        email: `${uid('l')}@example.com`,
        password: 'hash',
        firstName: 'Learner',
        lastName: userId.slice(-4),
        active: true,
        orgUnitId: orgUnitId ?? null,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'user',
        active: true,
      },
    });
    return userId;
  }

  async function runOperationToCompletion(operationId: string) {
    for (let i = 0; i < 20; i++) {
      await worker.tick({ batchSize: 100 });
      const op = await db.assignmentOperation.findUniqueOrThrow({
        where: { id: operationId },
      });
      if (
        ['COMPLETED', 'FAILED', 'CANCELLED', 'NEEDS_REVIEW'].includes(op.status)
      ) {
        return op;
      }
    }
    throw new Error(`Operation ${operationId} did not finish within 20 ticks`);
  }

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    iso = createIsolatedPostgresTestDb('fl17_v2_phase06');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useFactory({
        factory: () => iso.db,
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    db = iso.db;
    jwt = moduleRef.get(JwtService);
    ops = moduleRef.get(AssignmentOperationsService);
    worker = moduleRef.get(AssignmentOperationsWorker);
    targets = moduleRef.get(EnrollmentTargetsService);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', mode: 'academic' },
    });
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default' },
    });
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('S02-S07, S19-S20: confirms keep-enrollments default, idempotent admission, MANUAL_RETENTION, PREVIEW_STALE, and effective deadline recompute', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const otherAdmin = await createActor([
      'course_assignment:view',
      'course_assignment:delete',
    ]);
    const u1 = await createLearner();
    const u2 = await createLearner();

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        title: 'Phase 06 Keep Course',
        code: uid('C06K'),
        price: 0,
        authorId: admin.userId,
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });

    const r1Res = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [u1, u2],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-02-01T10:00:00.000Z',
      })
      .expect(201);
    const r1Id = r1Res.body.rule.id as string;

    const r2Res = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [u2],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-03-01T10:00:00.000Z',
      })
      .expect(201);
    const r2Id = r2Res.body.rule.id as string;

    const previewRes = await apiPost(
      `/admin/course-assignments/${r1Id}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);
    expect(previewRes.body.executionEnabled).toBe(true);

    // Cross-actor confirmation rejected (403)
    await apiPost(
      `/admin/course-assignments/${r1Id}/operations/delete`,
      otherAdmin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
        idempotencyKey: uid('idem-cross'),
      })
      .expect(403);

    // Mismatched hash rejected with 409 PREVIEW_STALE
    const staleHashRes = await apiPost(
      `/admin/course-assignments/${r1Id}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: 'wrong-hash',
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
        idempotencyKey: uid('idem-stale'),
      })
      .expect(409);
    expect(staleHashRes.body.code).toBe('PREVIEW_STALE');

    // Valid idempotent confirmation
    const idemKey = uid('idem-keep');
    const opRes1 = await apiPost(
      `/admin/course-assignments/${r1Id}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
        idempotencyKey: idemKey,
        proposedPayload: { action: 'DELETE' },
      })
      .expect(201);

    // Identical repeat returns existing operation
    const opRes2 = await apiPost(
      `/admin/course-assignments/${r1Id}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
        idempotencyKey: idemKey,
        proposedPayload: { action: 'DELETE' },
      })
      .expect(201);
    expect(opRes2.body.id).toBe(opRes1.body.id);

    // Conflicting idempotency key payload fails safely
    const conflictIdem = await apiPost(
      `/admin/course-assignments/${r1Id}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        idempotencyKey: idemKey,
      })
      .expect(409);
    expect(conflictIdem.body.code).toBe('IDEMPOTENCY_KEY_CONFLICT');

    // Overlapping rule operation / metadata mutation blocked by active reservation
    const patchDuringOp = await request(app.getHttpServer())
      .patch(`/admin/course-assignments/${r1Id}`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, note: 'blocked' })
      .expect(409);
    expect(patchDuringOp.body.code).toBe('ASSIGNMENT_OPERATION_ACTIVE');

    const finalOp = await runOperationToCompletion(opRes1.body.id);
    expect(finalOp.status).toBe('COMPLETED');
    expect(finalOp.retainedCount).toBe(2);

    // Rule deleted, enrollments retained
    expect(
      await db.courseAssignmentRule.findUnique({ where: { id: r1Id } }),
    ).toBeNull();

    const e1 = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: u1, courseId: course.id } },
      include: { sources: true },
    });
    expect(e1.status).toBe('ACTIVE');
    expect(e1.dueAt).toBeNull();
    expect(
      e1.sources.some(
        (s) =>
          s.sourceType === 'MANUAL_RETENTION' &&
          s.status === 'ACTIVE' &&
          s.sourceKey === `MANUAL_RETENTION:${finalOp.id}`,
      ),
    ).toBe(true);
    expect(
      e1.sources.some(
        (s) =>
          s.sourceType === 'COURSE_ASSIGNMENT' &&
          s.status === 'REVOKED' &&
          s.revokeReason === 'CREATED_MANUAL_RETENTION',
      ),
    ).toBe(true);

    // u2 retained by r2 without duplicate MANUAL_RETENTION, dueAt recomputed to r2's 2027-03-01
    const e2 = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: u2, courseId: course.id } },
      include: { sources: true },
    });
    expect(e2.status).toBe('ACTIVE');
    expect(e2.dueAt?.toISOString()).toBe('2027-03-01T10:00:00.000Z');
    expect(
      e2.sources.some(
        (s) =>
          s.sourceType === 'COURSE_ASSIGNMENT' &&
          s.assignmentRuleId === r2Id &&
          s.status === 'ACTIVE',
      ),
    ).toBe(true);
    expect(
      e2.sources.some((s) => s.sourceType === 'MANUAL_RETENTION'),
    ).toBe(false);
  });

  it('S08-S18, C12-C16: Smart Revoke protects learning, legacy, independent sources, ADMIN_MANUAL, and requires explicit offline seat consent', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:delete',
    ]);
    const unit = await db.orgUnit.create({
      data: {
        id: uid('unit'),
        code: uid('U'),
        nameI18n: { en: 'Unit', vi: 'Unit', 'zh-TW': 'Unit' },
        active: true,
      },
    });

    const uEligible = await createLearner(unit.id);
    const uSelf = await createLearner(unit.id);
    const uLegacy = await createLearner(unit.id);
    const uVideo = await createLearner(unit.id);
    const uAttempt = await createLearner(unit.id);
    const uTimer = await createLearner(unit.id);
    const uHomework = await createLearner(unit.id);
    const uCert = await createLearner(unit.id);
    const uSeat = await createLearner(unit.id);
    const uAttended = await createLearner(unit.id);
    const uAdminManual = await createLearner(unit.id);

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        title: 'Phase 06 Smart Revoke Offline Course',
        code: uid('C06SR'),
        price: 0,
        authorId: admin.userId,
        status: 'PUBLISHED',
        deliveryMode: 'OFFLINE',
        enrollmentMode: 'PUBLIC',
      },
    });
    const lesson = await db.lesson.create({
      data: {
        id: uid('lesson'),
        courseId: course.id,
        title: 'L1',
        order: 1,
      },
    });
    const hw = await db.homeworkAssignment.create({
      data: {
        id: uid('hw'),
        courseId: course.id,
        title: 'HW1',
        prompt: 'Do it',
      },
    });
    const quiz = await db.assessment.create({
      data: {
        id: uid('quiz'),
        title: 'Quiz 1',
        createdById: admin.userId,
      },
    });
    await db.courseAssessmentLink.create({
      data: {
        id: uid('cal'),
        courseId: course.id,
        assessmentId: quiz.id,
        placement: 'POST_COURSE',
      },
    });
    const session = await db.offlineSession.create({
      data: {
        id: uid('sess'),
        courseId: course.id,
        title: 'Offline Session 1',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        proctorUserId: admin.userId,
        qrSecret: uid('qr'),
        status: 'SCHEDULED',
      },
    });

    const ruleRes = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId: course.id,
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    const enrFor = (userId: string) =>
      db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId, courseId: course.id } },
      });

    // uSelf: independent SELF_ENROLLMENT
    const eSelf = await enrFor(uSelf);
    await db.enrollmentSource.create({
      data: {
        enrollmentId: eSelf.id,
        organizationId: 'default-academic',
        sourceType: 'SELF_ENROLLMENT',
        sourceKey: 'SELF_ENROLLMENT',
      },
    });

    // uLegacy: LEGACY_UNKNOWN
    const eLegacy = await enrFor(uLegacy);
    await db.enrollmentSource.create({
      data: {
        enrollmentId: eLegacy.id,
        organizationId: 'default-academic',
        sourceType: 'LEGACY_UNKNOWN',
        sourceKey: 'LEGACY_UNKNOWN',
      },
    });

    // uVideo: C12 VideoProgress
    await db.videoProgress.create({
      data: { userId: uVideo, lessonId: lesson.id, courseId: course.id, watchTime: 45 },
    });

    // uAttempt: C13 AssessmentAttempt
    await db.assessmentAttempt.create({
      data: {
        id: uid('att'),
        assessmentId: quiz.id,
        userId: uAttempt,
        score: 8,
        maxScore: 10,
        passed: true,
        answersJson: {},
      },
    });

    // uTimer: C13 active AssessmentTimer
    await db.assessmentTimer.create({
      data: {
        assessmentId: quiz.id,
        userId: uTimer,
        expiresAt: new Date(Date.now() + 600_000),
      },
    });

    // uHomework: C14 HomeworkSubmission
    await db.homeworkSubmission.create({
      data: {
        id: uid('hws'),
        assignmentId: hw.id,
        userId: uHomework,
        currentStatus: 'SUBMITTED',
      },
    });

    // uCert: C15 Certificate
    await db.certificate.create({
      data: {
        id: uid('cert'),
        organizationId: 'default-academic',
        userId: uCert,
        courseId: course.id,
        courseTitle: course.title,
        source: 'COURSE',
        approvalStatus: 'APPROVED',
        issuedAt: new Date(),
      },
    });

    // uSeat: C16 future REGISTERED seat
    await db.offlineAttendance.create({
      data: {
        id: uid('oa-seat'),
        sessionId: session.id,
        userId: uSeat,
        status: 'REGISTERED',
      },
    });

    // uAttended: C16 CHECKED_IN + signature
    await db.offlineAttendance.create({
      data: {
        id: uid('oa-att'),
        sessionId: session.id,
        userId: uAttended,
        status: 'CHECKED_IN',
        checkedInAt: new Date(),
        learnerSignatureKey: 'sig-key-1',
      },
    });

    // uAdminManual: ADMIN_MANUAL cancelled
    await db.enrollment.update({
      where: { userId_courseId: { userId: uAdminManual, courseId: course.id } },
      data: {
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
        cancelledAt: new Date(),
      },
    });

    const previewRes = await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    // Without offlineSeatConsent -> 400 OFFLINE_SEAT_CONSENT_REQUIRED
    const missingConsent = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        offlineSeatConsent: false,
        idempotencyKey: uid('idem-no-seat'),
      })
      .expect(400);
    expect(missingConsent.body.code).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    // Confirm with offlineSeatConsent: true
    const opRes = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        offlineSeatConsent: true,
        idempotencyKey: uid('idem-sr'),
        proposedPayload: { action: 'DELETE' },
      })
      .expect(201);

    const finalOp = await runOperationToCompletion(opRes.body.id);
    if (finalOp.status !== 'COMPLETED') {
      throw new Error(`Unexpected op status ${finalOp.status}: ${finalOp.failureCode} - ${finalOp.failureMessage}`);
    }
    expect(finalOp.status).toBe('COMPLETED');

    // uEligible & uSeat revoked with SMART_REVOKE (preserving IDs and records)
    const afterEligible = await enrFor(uEligible);
    expect(afterEligible.status).toBe('CANCELLED');
    expect(afterEligible.cancellationReason).toBe('SMART_REVOKE');

    const afterSeat = await enrFor(uSeat);
    expect(afterSeat.status).toBe('CANCELLED');
    expect(afterSeat.cancellationReason).toBe('SMART_REVOKE');
    const releasedOa = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: session.id, userId: uSeat } },
    });
    expect(releasedOa.status).toBe('CANCELLED');

    // All protected learners remain ACTIVE with historical records intact
    for (const protectedUser of [
      uSelf,
      uLegacy,
      uVideo,
      uAttempt,
      uTimer,
      uHomework,
      uCert,
      uAttended,
    ]) {
      const enr = await enrFor(protectedUser);
      expect(enr.status).toBe('ACTIVE');
    }

    // Checked-in attendance & signature preserved
    const keptOa = await db.offlineAttendance.findUniqueOrThrow({
      where: { sessionId_userId: { sessionId: session.id, userId: uAttended } },
    });
    expect(keptOa.status).toBe('CHECKED_IN');
    expect(keptOa.learnerSignatureKey).toBe('sig-key-1');

    // ADMIN_MANUAL stays ADMIN_MANUAL
    const afterAdminManual = await enrFor(uAdminManual);
    expect(afterAdminManual.status).toBe('CANCELLED');
    expect(afterAdminManual.cancellationReason).toBe('ADMIN_MANUAL');
  });

  it('S22, S25, S26: prevents HR reconciliation from restoring revoked sources, handles lease fencing, and pauses in NEEDS_REVIEW on offline drift', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:delete',
    ]);
    const unit = await db.orgUnit.create({
      data: {
        id: uid('unit'),
        code: uid('UDRIFT'),
        nameI18n: { en: 'Drift Unit', vi: 'Drift Unit', 'zh-TW': 'Drift Unit' },
        active: true,
      },
    });
    const u1 = await createLearner(unit.id);
    const u2 = await createLearner(unit.id);

    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        title: 'Drift & HR Course',
        code: uid('CDRIFT'),
        price: 0,
        authorId: admin.userId,
        status: 'PUBLISHED',
        deliveryMode: 'OFFLINE',
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    const session = await db.offlineSession.create({
      data: {
        id: uid('sess'),
        courseId: course.id,
        title: 'Drift Session',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        proctorUserId: admin.userId,
        qrSecret: uid('qr'),
        status: 'SCHEDULED',
      },
    });

    const ruleRes = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId: course.id,
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    const previewRes = await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    const opRes = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        idempotencyKey: uid('idem-drift'),
      })
      .expect(201);

    // Prepare manifest + process batch 1 (size 1 -> u1 or u2)
    const claimed1 = await ops.claimNextOperation('worker-a', 30_000);
    expect(claimed1?.id).toBe(opRes.body.id);
    const prep = await ops.prepareOperationManifest(claimed1!, { workerId: 'worker-a', chunkSize: 10 });
    expect(prep).toMatchObject({ manifestSealed: true, fenced: false, needsReview: false });
    const batch1 = await ops.processOperationBatch(claimed1!, {
      workerId: 'worker-a',
      batchSize: 1,
    });
    expect(batch1.appliedItems).toBe(1);

    // Determine which user was revoked and which is still pending
    const items = await db.assignmentOperationItem.findMany({
      where: { operationId: opRes.body.id },
    });
    const appliedItem = items.find((i) => i.status === 'APPLIED')!;
    const pendingItem = items.find((i) => i.status === 'PENDING')!;

    // S22: HR reconciliation for appliedItem.userId MUST NOT restore the revoked enrollment
    await targets.reconcileAutoEnrollForUser(appliedItem.userId);
    const enrAfterHr = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: appliedItem.userId, courseId: course.id },
      },
    });
    expect(enrAfterHr.status).toBe('CANCELLED');
    expect(enrAfterHr.cancellationReason).toBe('SMART_REVOKE');

    // S25: Stale worker fence rejected
    const fenced = await ops.processOperationBatch(
      { ...claimed1!, fenceToken: claimed1!.fenceToken - 1 },
      { workerId: 'worker-a', batchSize: 1 },
    );
    expect(fenced.fenced).toBe(true);

    // S26: Pending learner registers an offline seat after preview -> worker pauses in NEEDS_REVIEW
    await db.offlineAttendance.create({
      data: {
        id: uid('oa-late'),
        sessionId: session.id,
        userId: pendingItem.userId,
        status: 'REGISTERED',
      },
    });
    const batch2 = await ops.processOperationBatch(claimed1!, {
      workerId: 'worker-a',
      batchSize: 1,
    });
    expect(batch2.needsReview).toBe(true);
    expect(batch2.status).toBe('NEEDS_REVIEW');

    // Cancel after effects is rejected (409)
    await apiPost(
      `/admin/assignment-operations/${opRes.body.id}/cancel`,
      admin.token,
    ).expect(409);

    // Cleanup via retry -> still NEEDS_REVIEW without seat consent; test completed via seat cancellation
    await db.offlineAttendance.update({
      where: {
        sessionId_userId: { sessionId: session.id, userId: pendingItem.userId },
      },
      data: { status: 'CANCELLED' },
    });
    await apiPost(
      `/admin/assignment-operations/${opRes.body.id}/retry`,
      admin.token,
    ).expect(200);
    const completedOp = await runOperationToCompletion(opRes.body.id);
    expect(completedOp.status).toBe('COMPLETED');
  });

  it('S27, S28, S30: enforces RBAC, org isolation, legacy DELETE guard, and safe preview cleanup', async () => {
    const viewOnly = await createActor(['course_assignment:view']);
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:delete',
    ]);

    const privateOrg = await db.organization.create({
      data: { id: uid('priv-org'), name: 'Private Org', mode: 'enterprise' },
    });
    const privCourse = await db.course.create({
      data: {
        id: uid('priv-course'),
        organizationId: privateOrg.id,
        title: 'Private Course',
        code: uid('PRV'),
        price: 0,
        authorId: admin.userId,
        status: 'PUBLISHED',
      },
    });
    const privRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('priv-rule'),
        courseId: privCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [],
        policy: 'AUTO_ENROLL',
      },
    });

    // Cross-org delete preview & legacy delete return 404
    await apiPost(
      `/admin/course-assignments/${privRule.id}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(404);
    await apiDelete(`/admin/course-assignments/${privRule.id}`, admin.token).expect(
      404,
    );

    // View-only actor gets 403 on delete-preview & legacy delete
    const course = await db.course.create({
      data: {
        id: uid('course'),
        organizationId: 'default-academic',
        title: 'RBAC Course',
        code: uid('CRBAC'),
        price: 0,
        authorId: admin.userId,
        status: 'PUBLISHED',
      },
    });
    const uRbac = await createLearner();
    const ruleRes = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [uRbac],
        policy: 'AUTO_ENROLL',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      viewOnly.token,
    )
      .send({ expectedRevision: 1 })
      .expect(403);
    await apiDelete(`/admin/course-assignments/${ruleId}`, viewOnly.token).expect(
      403,
    );

    // S30: Expired unconsumed preview is cleaned up, while operation-consumed preview is preserved
    const prev1 = await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);
    const prev2 = await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    // Force prev1 to look expired & unconsumed, prev2 consumed by operation
    await db.assignmentChangePreview.update({
      where: { id: prev1.body.previewId },
      data: { expiresAt: new Date(Date.now() - 3600_000) },
    });
    const opRes = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: prev2.body.previewId,
        previewHash: prev2.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_KEEP_ENROLLMENTS',
        idempotencyKey: uid('idem-s30'),
      })
      .expect(201);
    await db.assignmentChangePreview.update({
      where: { id: prev2.body.previewId },
      data: { expiresAt: new Date(Date.now() - 3600_000) },
    });

    // Trigger another preview creation to run cleanup
    const rule2 = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule2'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [],
        policy: 'AUTO_ENROLL',
      },
    });
    await apiPost(
      `/admin/course-assignments/${rule2.id}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    expect(
      await db.assignmentChangePreview.findUnique({
        where: { id: prev1.body.previewId },
      }),
    ).toBeNull();
    expect(
      await db.assignmentChangePreview.findUnique({
        where: { id: prev2.body.previewId },
      }),
    ).not.toBeNull();

    await runOperationToCompletion(opRes.body.id);
    // Cleanup rule2 via legacy non-destructive delete
    await apiDelete(`/admin/course-assignments/${rule2.id}`, admin.token).expect(
      200,
    );
  });
});
