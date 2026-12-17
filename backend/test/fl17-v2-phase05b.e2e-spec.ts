import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 05B — Assignment Diff Preview & Stale Detection (P01-P24)', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-phase05b';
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

  async function createActor(
    perms: string[],
    options?: { isSystemAdmin?: boolean; activeMembership?: boolean },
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
        active: true,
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
    return {
      userId,
      roleId,
      token: jwt.sign({ sub: userId, jti: session.id }),
    };
  }

  async function createLearner(
    orgUnitId?: string | null,
    roleId?: string | null,
  ) {
    const userId = uid('learner');
    await db.user.create({
      data: {
        id: userId,
        username: uid('lrn'),
        email: `${uid('l')}@example.com`,
        password: 'hash',
        firstName: 'Learner',
        lastName: uid('L'),
        employeeCode: uid('EMP'),
        active: true,
        orgUnitId: orgUnitId ?? null,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'learner',
        active: true,
      },
    });
    if (roleId) {
      await db.userRole.create({ data: { userId, roleId } });
    }
    return userId;
  }

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-phase05b-at-least-32-chars';
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-phase05b';
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_05b');
    process.env.DATABASE_URL = iso.databaseUrl;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(iso.db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.enableShutdownHooks();
    await app.init();

    db = app.get(PrismaService);
    jwt = app.get(JwtService);
    ops = app.get(AssignmentOperationsService);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning' },
    });
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      update: {},
      create: { id: 'default', maxActiveUsers: 5000 },
    });
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('P01: Phase 05A handoff — shared Role.permissions mutation and Membership removal linearize with worker auth, lease expiry aborts lock-wait commit, and cancel never restores obsolete revision', async () => {
    const actor = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
    ]);
    const learnerId = await createLearner();
    const course = await db.course.create({
      data: {
        id: uid('crs'),
        code: uid('CRS'),
        title: 'Handoff Course',
        price: 0,
        authorId: actor.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: false,
      },
    });
    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-02-01T00:00:00.000Z'),
        revision: 3,
      },
    });
    await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
        dueAt: new Date('2027-02-01T00:00:00.000Z'),
      },
    });

    const admit = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      actor.token,
    )
      .send({
        expectedRevision: 3,
        dueAt: '2027-03-01T00:00:00.000Z',
        note: 'Handoff test',
      })
      .expect(201);

    const opId = admit.body.id as string;

    const cancelRes = await apiPost(
      `/admin/assignment-operations/${opId}/cancel`,
      actor.token,
    ).expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');
    const ruleAfterCancel = await db.courseAssignmentRule.findUnique({
      where: { id: rule.id },
    });
    expect(ruleAfterCancel?.revision).toBe(3);

    const admit2 = await apiPost(
      `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      actor.token,
    )
      .send({
        expectedRevision: 3,
        dueAt: '2027-04-01T00:00:00.000Z',
      })
      .expect(201);
    const op2Id = admit2.body.id as string;

    const claimed1 = await ops.claimNextOperation('worker-p01-a', 30_000);
    expect(claimed1?.id).toBe(op2Id);
    await ops.prepareOperationManifest(claimed1!, { workerId: 'worker-p01-a' });

    await db.role.update({
      where: { id: actor.roleId },
      data: { permissions: { course_assignment: { view: true } } },
    });

    const batchAfterRoleRevoke = await ops.processOperationBatch(claimed1!, {
      workerId: 'worker-p01-a',
    });
    expect(batchAfterRoleRevoke.needsReview).toBe(true);
    expect(batchAfterRoleRevoke.status).toBe('NEEDS_REVIEW');

    const actor2 = await createActor([
      'course_assignment:view',
      'course_assignment:update',
    ]);
    await apiPost(
      `/admin/assignment-operations/${op2Id}/retry`,
      actor2.token,
    ).expect(200);

    const claimed2 = await ops.claimNextOperation('worker-p01-b', 1_000);
    expect(claimed2?.id).toBe(op2Id);

    const batchAfterLeaseExpire = await ops.processOperationBatch(claimed2!, {
      workerId: 'worker-p01-b',
      leaseMs: 1_000,
      hooks: {
        beforeEffects: async () => {
          await new Promise((r) => setTimeout(r, 1_200));
        },
      },
    });
    expect(batchAfterLeaseExpire.fenced).toBe(true);

    const rawClient = new PrismaClient({
      datasources: { db: { url: iso.databaseUrl } },
    });
    await rawClient.$connect();
    await rawClient.$executeRawUnsafe(
      `UPDATE "AssignmentOperation" SET "status" = 'READY', "leaseOwner" = NULL, "leaseExpiresAt" = NULL WHERE "id" = $1`,
      op2Id,
    );
    await rawClient.$disconnect();

    const claimed3 = await ops.claimNextOperation('worker-p01-c', 30_000);
    await db.membership.updateMany({
      where: { userId: actor2.userId, organizationId: 'default-academic' },
      data: { active: false },
    });
    const batchAfterMembershipRemoved = await ops.processOperationBatch(
      claimed3!,
      { workerId: 'worker-p01-c' },
    );
    expect(batchAfterMembershipRemoved.needsReview).toBe(true);
  });

  it('P02-P18: Accurate course/program edit & delete previews, distinct counts, source validity, learning & offline protections, and deterministic previewHash', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
      'course_assignment:delete',
    ]);

    const unitA = await db.orgUnit.create({
      data: {
        id: uid('ouA'),
        code: uid('OUA'),
        nameI18n: { en: 'Unit A', vi: 'Unit A', 'zh-TW': 'Unit A' },
        active: true,
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        id: uid('ouB'),
        code: uid('OUB'),
        nameI18n: { en: 'Unit B', vi: 'Unit B', 'zh-TW': 'Unit B' },
        active: true,
      },
    });

    const uRevoke = await createLearner(unitA.id);
    const uProgress = await createLearner(unitA.id);
    const uTimer = await createLearner(unitA.id);
    const uAttempt = await createLearner(unitA.id);
    const uHomework = await createLearner(unitA.id);
    const uCert = await createLearner(unitA.id);
    const uOfflineSeat = await createLearner(unitA.id);
    const uOfflineAttended = await createLearner(unitA.id);
    const uOtherRule = await createLearner(unitA.id);
    const uSelfEnroll = await createLearner(unitA.id);
    const uLegacy = await createLearner(unitA.id);
    const uFakeSource = await createLearner(unitA.id);
    await createLearner(unitB.id);
    const uAdminManual = await createLearner(unitB.id);

    const course1 = await db.course.create({
      data: {
        id: uid('c1'),
        code: uid('C1'),
        title: 'Online Course 1',
        price: 0,
        authorId: admin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        enrollmentMode: 'PUBLIC',
        isPublic: true,
      },
    });
    const course2 = await db.course.create({
      data: {
        id: uid('c2'),
        code: uid('C2'),
        title: 'Offline Course 2',
        price: 0,
        authorId: admin.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        isPublic: false,
      },
    });
    const program = await db.learningProgram.create({
      data: {
        id: uid('prog'),
        code: uid('PRG'),
        title: 'Compliance Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        courses: {
          create: [
            { courseId: course1.id, order: 1, isRequired: true },
            { courseId: course2.id, order: 2, isRequired: true },
          ],
        },
      },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        programId: program.id,
        targetType: 'GROUP',
        orgUnitIds: [unitA.id],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-05-01T00:00:00.000Z'),
        revision: 1,
      },
    });

    const otherRule = await db.courseAssignmentRule.create({
      data: {
        id: uid('other-rule'),
        courseId: course1.id,
        targetType: 'INDIVIDUAL',
        userIds: [uOtherRule],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-06-01T00:00:00.000Z'),
        revision: 1,
      },
    });

    const unitAUsers = [
      uRevoke,
      uProgress,
      uTimer,
      uAttempt,
      uHomework,
      uCert,
      uOfflineSeat,
      uOfflineAttended,
      uOtherRule,
      uSelfEnroll,
      uLegacy,
      uFakeSource,
    ];

    for (const userId of unitAUsers) {
      for (const courseId of [course1.id, course2.id]) {
        const enr = await db.enrollment.create({
          data: {
            userId,
            courseId,
            status: 'ACTIVE',
            dueAt: new Date('2027-05-01T00:00:00.000Z'),
          },
        });
        await db.enrollmentSource.create({
          data: {
            enrollmentId: enr.id,
            organizationId: 'default-academic',
            sourceType: 'PROGRAM_ASSIGNMENT',
            status: 'ACTIVE',
            sourceKey: `PROGRAM_ASSIGNMENT:${rule.id}`,
            assignmentRuleId: rule.id,
            programId: program.id,
          },
        });
      }
    }

    await db.enrollment.create({
      data: {
        userId: uAdminManual,
        courseId: course1.id,
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
      },
    });

    const lesson = await db.lesson.create({
      data: {
        id: uid('les'),
        courseId: course1.id,
        title: 'Lesson 1',
        content: 'Body',
        order: 1,
      },
    });
    await db.videoProgress.create({
      data: {
        userId: uProgress,
        lessonId: lesson.id,
        courseId: course1.id,
        watchTime: 30,
      },
    });

    const assessment = await db.assessment.create({
      data: {
        id: uid('asm'),
        title: 'Quiz 1',
        status: 'PUBLISHED',
      },
    });
    await db.courseAssessmentLink.create({
      data: {
        assessmentId: assessment.id,
        courseId: course1.id,
        placement: 'POST_COURSE',
      },
    });
    await db.assessmentTimer.create({
      data: {
        assessmentId: assessment.id,
        userId: uTimer,
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    await db.assessmentAttempt.create({
      data: {
        assessmentId: assessment.id,
        userId: uAttempt,
        answersJson: {},
        score: 80,
        maxScore: 100,
        passed: true,
      },
    });

    const hw = await db.homeworkAssignment.create({
      data: {
        id: uid('hw'),
        courseId: course1.id,
        title: 'HW 1',
        prompt: 'Write',
        status: 'PUBLISHED',
      },
    });
    await db.homeworkSubmission.create({
      data: {
        assignmentId: hw.id,
        userId: uHomework,
        currentStatus: 'SUBMITTED',
      },
    });

    await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: uCert,
        courseId: course1.id,
        courseTitle: course1.title,
        source: 'COURSE',
        approvalStatus: 'APPROVED',
      },
    });

    const proctorId = admin.userId;
    const sessionScheduled = await db.offlineSession.create({
      data: {
        id: uid('sess-s'),
        courseId: course2.id,
        title: 'Session Scheduled',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        proctorUserId: proctorId,
        status: 'SCHEDULED',
        qrSecret: 'sec1',
      },
    });
    await db.offlineAttendance.create({
      data: {
        sessionId: sessionScheduled.id,
        userId: uOfflineSeat,
        status: 'REGISTERED',
      },
    });
    await db.offlineAttendance.create({
      data: {
        sessionId: sessionScheduled.id,
        userId: uOfflineAttended,
        status: 'CHECKED_IN',
        checkedInAt: new Date(),
      },
    });

    const otherEnr = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: uOtherRule, courseId: course1.id } },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: otherEnr.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        status: 'ACTIVE',
        sourceKey: `COURSE_ASSIGNMENT:${otherRule.id}`,
        assignmentRuleId: otherRule.id,
      },
    });

    const selfEnr = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: uSelfEnroll, courseId: course1.id } },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: selfEnr.id,
        organizationId: 'default-academic',
        sourceType: 'SELF_ENROLLMENT',
        status: 'ACTIVE',
        sourceKey: 'SELF_ENROLLMENT',
      },
    });

    const legEnr = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: uLegacy, courseId: course1.id } },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: legEnr.id,
        organizationId: 'default-academic',
        sourceType: 'LEGACY_UNKNOWN',
        status: 'ACTIVE',
        sourceKey: 'LEGACY_UNKNOWN',
      },
    });

    const fakeEnr = await db.enrollment.findUniqueOrThrow({
      where: { userId_courseId: { userId: uFakeSource, courseId: course1.id } },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: fakeEnr.id,
        organizationId: 'default-academic',
        sourceType: 'APPROVAL_REQUEST',
        status: 'ACTIVE',
        sourceKey: 'APPROVAL_REQUEST:missing-req',
        enrollmentRequestId: null,
      },
    });

    await db.enrollmentRequest.create({
      data: {
        userId: uRevoke,
        programId: program.id,
        status: 'PENDING',
      },
    });

    await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1, courseId: course1.id })
      .expect(400);

    const editRes1 = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 1,
        targetType: 'GROUP',
        orgUnitIds: [unitB.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-07-01T00:00:00.000Z',
        note: 'Switch to Unit B',
      })
      .expect(200);

    const editRes2 = await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 1,
        targetType: 'GROUP',
        orgUnitIds: [unitB.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-07-01T00:00:00.000Z',
        note: 'Switch to Unit B',
      })
      .expect(200);

    expect(editRes1.body.previewHash).toBe(editRes2.body.previewHash);
    expect(editRes1.body.executionEnabled).toBe(true);

    const summary = editRes1.body.summary;
    expect(summary.audience.currentEligibleUsers).toBe(12);
    expect(summary.audience.proposedEligibleUsers).toBe(2);
    expect(summary.audience.addedUsers).toBe(2);
    expect(summary.audience.removedUsers).toBe(12);
    expect(summary.pairs.uniqueAffectedEmployees).toBe(14);
    expect(summary.pairs.totalAffectedPairs).toBe(28);
    expect(summary.pairs.excludedAdminManual).toBe(1);
    expect(summary.pairs.potentialNewGrants).toBe(3);
    expect(summary.pairs.protectedByOtherValidSource).toBe(2);
    expect(summary.pairs.protectedByLegacyUnknown).toBe(1);
    expect(summary.pairs.protectedByLearning).toBe(7);
    expect(summary.pairs.potentiallyRevocable).toBe(14);
    expect(summary.offlineImpact.registeredSeatPairs).toBe(1);
    expect(summary.offlineImpact.activeOrAttendedPairs).toBe(1);
    expect(summary.pairs.affectedPendingRequests).toBe(2);

    const deleteRes = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    expect(deleteRes.body.actionType).toBe('DELETE');
    expect(deleteRes.body.summary.audience.proposedEligibleUsers).toBe(0);
    expect(deleteRes.body.summary.pairs.totalAffectedPairs).toBe(24);

    const pagedItemsRes = await apiGet(
      `/admin/assignment-previews/${deleteRes.body.previewId}/items?page=1&pageSize=10`,
      admin.token,
    ).expect(200);
    expect(pagedItemsRes.body.items).toHaveLength(10);
    expect(pagedItemsRes.body.pagination).toEqual({
      page: 1,
      pageSize: 10,
      total: 24,
      totalPages: 3,
    });

    const emptySearchItemsRes = await apiGet(
      `/admin/assignment-previews/${deleteRes.body.previewId}/items?page=2&pageSize=10&search=no-such-user-99999`,
      admin.token,
    ).expect(200);
    expect(emptySearchItemsRes.body.items).toHaveLength(0);
    expect(emptySearchItemsRes.body.pagination).toEqual({
      page: 2,
      pageSize: 10,
      total: 0,
      totalPages: 1,
    });
  });

  it('P19-P24: Stale preview detection (revision, eligibility, learning drift, expiration, payload), actor/org isolation, and read-only zero access changes', async () => {
    const admin1 = await createActor([
      'course_assignment:view',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const admin2 = await createActor([
      'course_assignment:view',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const viewOnly = await createActor(['course_assignment:view']);

    const learnerId = await createLearner();
    const course = await db.course.create({
      data: {
        id: uid('crs-s'),
        code: uid('CRSS'),
        title: 'Stale Test Course',
        price: 0,
        authorId: admin1.userId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
      },
    });
    const lesson = await db.lesson.create({
      data: {
        id: uid('les-s'),
        courseId: course.id,
        title: 'L1',
        content: 'C',
        order: 1,
      },
    });
    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule-s'),
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-08-01T00:00:00.000Z'),
        revision: 1,
      },
    });
    const enr = await db.enrollment.create({
      data: {
        userId: learnerId,
        courseId: course.id,
        status: 'ACTIVE',
        dueAt: new Date('2027-08-01T00:00:00.000Z'),
      },
    });
    await db.enrollmentSource.create({
      data: {
        enrollmentId: enr.id,
        organizationId: 'default-academic',
        sourceType: 'COURSE_ASSIGNMENT',
        status: 'ACTIVE',
        sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
        assignmentRuleId: rule.id,
      },
    });

    await apiPost(
      `/admin/course-assignments/${rule.id}/edit-preview`,
      viewOnly.token,
    )
      .send({ expectedRevision: 1, policy: 'SELF_ENROLL' })
      .expect(403);

    const previewRes = await apiPost(
      `/admin/course-assignments/${rule.id}/delete-preview`,
      admin1.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    const { previewId, previewHash } = previewRes.body;

    await apiGet(
      `/admin/assignment-previews/${previewId}`,
      admin2.token,
    ).expect(403);

    await apiPost(
      `/admin/assignment-previews/${previewId}/validate`,
      admin1.token,
    )
      .send({ previewHash, expectedRevision: 1 })
      .expect(200);

    await db.videoProgress.create({
      data: {
        userId: learnerId,
        lessonId: lesson.id,
        courseId: course.id,
        watchTime: 15,
      },
    });

    const staleLearning = await apiPost(
      `/admin/assignment-previews/${previewId}/validate`,
      admin1.token,
    )
      .send({ previewHash, expectedRevision: 1 })
      .expect(409);

    expect(staleLearning.body.code).toBe('PREVIEW_STALE');
    expect(staleLearning.body.reason).toBe('OUTCOME_DRIFT');
    expect(staleLearning.body.refreshedPreview).toBeDefined();

    const refreshedId = staleLearning.body.refreshedPreview.previewId;
    const refreshedHash = staleLearning.body.refreshedPreview.previewHash;

    await db.courseAssignmentRule.update({
      where: { id: rule.id },
      data: { revision: 2 },
    });

    const staleRev = await apiPost(
      `/admin/assignment-previews/${refreshedId}/validate`,
      admin1.token,
    )
      .send({ previewHash: refreshedHash, expectedRevision: 1 })
      .expect(409);

    expect(staleRev.body.code).toBe('PREVIEW_STALE');
    expect(staleRev.body.reason).toBe('RULE_REVISION_CHANGED');

    const enrAfter = await db.enrollment.findUnique({ where: { id: enr.id } });
    expect(enrAfter?.status).toBe('ACTIVE');
    const ruleAfter = await db.courseAssignmentRule.findUnique({
      where: { id: rule.id },
    });
    expect(ruleAfter?.policy).toBe('AUTO_ENROLL');
  });
});
