import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { AssignmentPreviewService } from '../src/admin/assignments/assignment-preview.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { mandatoryDeadlines } from '../src/enrollments/mandatory-course';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 07 — Full Assignment Editing, Policy Transitions & Admin Enrollment Management', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let worker: AssignmentOperationsWorker;
  let previewSvc: AssignmentPreviewService;
  let targets: EnrollmentTargetsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-phase07';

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
    options?: {
      isSystemAdmin?: boolean;
      orgUnitId?: string | null;
      managedUnitId?: string | null;
    },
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
        level: options?.isSystemAdmin ? 1 : 10,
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
        orgUnitId: options?.orgUnitId ?? null,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'admin',
        active: true,
      },
    });
    await db.userRole.create({
      data: { userId, roleId },
    });
    if (options?.managedUnitId) {
      await db.orgUnit.update({
        where: { id: options.managedUnitId },
        data: { managerUserId: userId },
      });
    }
    const session = await db.authSession.create({
      data: { userId, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const token = jwt.sign({
      sub: userId,
      jti: session.id,
    });
    return { userId, roleId, sessionId: session.id, token };
  }

  async function createLearner(orgUnitId?: string | null) {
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
        canAccessConsole: false,
        orgUnitId: orgUnitId ?? null,
      },
    });
    await db.membership.create({
      data: {
        userId,
        organizationId: 'default-academic',
        role: 'student',
        active: true,
      },
    });
    return userId;
  }

  async function createUnit(parentId?: string | null) {
    const id = uid('unit');
    await db.orgUnit.create({
      data: {
        id,
        code: uid('OU'),
        nameI18n: { en: id, vi: id, 'zh-TW': id },
        parentId: parentId ?? null,
        active: true,
      },
    });
    return id;
  }

  async function createCourse(
    authorId: string,
    opts?: {
      type?: 'ONLINE' | 'OFFLINE';
      status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
      enrollmentMode?: 'PUBLIC' | 'ASSIGNED_ONLY' | 'APPROVAL_REQUIRED';
      organizationId?: string;
    },
  ) {
    const id = uid('course');
    await db.course.create({
      data: {
        id,
        code: uid('CRS'),
        title: `Course ${id}`,
        price: 0,
        authorId,
        status: opts?.status ?? 'PUBLISHED',
        deliveryMode: opts?.type ?? 'ONLINE',
        enrollmentMode: opts?.enrollmentMode ?? 'PUBLIC',
        organizationId: opts?.organizationId ?? 'default-academic',
      },
    });
    return id;
  }

  async function drainWorker(maxCycles = 30) {
    for (let i = 0; i < maxCycles; i += 1) {
      const res = await worker.tick();
      if (
        res.operationsProcessed === 0 &&
        res.batchesProcessed === 0 &&
        res.reconciliationsProcessed === 0
      ) {
        break;
      }
    }
  }

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-phase07-at-least-32-chars';
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17_phase07');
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
    await app.init();

    db = app.get(PrismaService);
    jwt = app.get(JwtService);
    ops = app.get(AssignmentOperationsService);
    worker = app.get(AssignmentOperationsWorker);
    previewSvc = app.get(AssignmentPreviewService);
    targets = app.get(EnrollmentTargetsService);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning' },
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

  it('verifies Phase 06 handoff: bound offline-seat consent, remaining-impact preview + safe retry, and cross-process preview concurrency slots', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const unitId = await createUnit();
    const u1 = await createLearner(unitId);
    const courseId = await createCourse(admin.userId, { type: 'OFFLINE' });

    const s1 = uid('sess');
    const s2 = uid('sess');
    await db.offlineSession.createMany({
      data: [
        {
          id: s1,
          courseId,
          title: 'Session 1',
          startsAt: new Date(Date.now() + 86400_000),
          endsAt: new Date(Date.now() + 90000_000),
          capacity: 10,
          status: 'SCHEDULED',
          proctorUserId: admin.userId,
          qrSecret: uid('qr'),
        },
        {
          id: s2,
          courseId,
          title: 'Session 2',
          startsAt: new Date(Date.now() + 172800_000),
          endsAt: new Date(Date.now() + 176400_000),
          capacity: 10,
          status: 'SCHEDULED',
          proctorUserId: admin.userId,
          qrSecret: uid('qr'),
        },
      ],
    });

    const createRes = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId,
        targetType: 'GROUP',
        orgUnitIds: [unitId],
        roleIds: [],
        userIds: [],
        policy: 'AUTO_ENROLL',
        note: 'Offline rule',
      })
      .expect(201);
    const ruleId = createRes.body.rule.id as string;

    await db.offlineAttendance.create({
      data: { sessionId: s1, userId: u1, status: 'REGISTERED' },
    });

    const delPreviewRes = await apiPost(
      `/admin/course-assignments/${ruleId}/delete-preview`,
      admin.token,
    )
      .send({ expectedRevision: 1 })
      .expect(200);

    const confirmRes = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/delete`,
      admin.token,
    )
      .send({
        previewId: delPreviewRes.body.previewId,
        previewHash: delPreviewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        offlineSeatConsent: true,
        idempotencyKey: uid('idem'),
      })
      .expect(201);
    const opId = confirmRes.body.id as string;

    await db.offlineAttendance.create({
      data: { sessionId: s2, userId: u1, status: 'REGISTERED' },
    });

    await drainWorker();

    const pausedOp = await apiGet(
      `/admin/assignment-operations/${opId}`,
      admin.token,
    ).expect(200);
    expect(pausedOp.body.status).toBe('NEEDS_REVIEW');
    expect(pausedOp.body.failureCode).toBe('OFFLINE_SEAT_CONSENT_REQUIRED');

    const remRes = await apiGet(
      `/admin/assignment-operations/${opId}/remaining-preview`,
      admin.token,
    ).expect(200);
    expect(remRes.body.requiresRenewedOfflineConsent).toBe(true);
    expect(remRes.body.newlyAddedOfflineSeats.length).toBe(1);

    await apiPost(`/admin/assignment-operations/${opId}/retry`, admin.token)
      .send({})
      .expect(400);

    await apiPost(`/admin/assignment-operations/${opId}/retry`, admin.token)
      .send({
        remainingPreviewHash: remRes.body.remainingPreviewHash,
        renewedOfflineSeatConsent: true,
      })
      .expect(200);

    await drainWorker();

    const finalOp = await apiGet(
      `/admin/assignment-operations/${opId}`,
      admin.token,
    ).expect(200);
    expect(finalOp.body.status).toBe('COMPLETED');

    const seatRows = await db.offlineAttendance.findMany({
      where: { userId: u1 },
      orderBy: { sessionId: 'asc' },
    });
    expect(seatRows.every((s) => s.status === 'CANCELLED')).toBe(true);

    // Cross-process preview concurrency limit via AssignmentPreviewSlot
    const otherPreviewSvc = new AssignmentPreviewService(db, targets);
    await db.assignmentPreviewSlot.createMany({
      data: [
        {
          organizationId: 'default-academic',
          actorId: admin.userId,
          expiresAt: new Date(Date.now() + 60_000),
        },
        {
          organizationId: 'default-academic',
          actorId: admin.userId,
          expiresAt: new Date(Date.now() + 60_000),
        },
      ],
    });
    const rule2 = await db.courseAssignmentRule.create({
      data: {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [u1],
        policy: 'SELF_ENROLL',
      },
    });
    await expect(
      otherPreviewSvc.createDeletePreview(
        { id: admin.userId, sessionId: admin.sessionId },
        rule2.id,
        { expectedRevision: 1 },
      ),
    ).rejects.toMatchObject({ status: 429 });
    await db.assignmentPreviewSlot.deleteMany({
      where: { actorId: admin.userId },
    });
  });

  it('executes full assignment editing, audience changes, all 6 policy transitions, pending request resolution (C17), and versioned effective state', async () => {
    const admin = await createActor([
      'course_assignment:view',
      'course_assignment:create',
      'course_assignment:update',
      'course_assignment:delete',
    ]);
    const unitA = await createUnit();
    const unitB = await createUnit();
    const uA = await createLearner(unitA);
    const uB = await createLearner(unitB);
    const uAdminManual = await createLearner(unitB);
    const courseId = await createCourse(admin.userId, {
      enrollmentMode: 'APPROVAL_REQUIRED',
    });

    // uAdminManual has an ADMIN_MANUAL cancelled enrollment
    await db.enrollment.create({
      data: {
        userId: uAdminManual,
        courseId,
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
      },
    });

    // Pending enrollment requests for uB and uAdminManual
    const reqB = await db.enrollmentRequest.create({
      data: { userId: uB, courseId, status: 'PENDING', reason: 'Need course' },
    });
    const reqBlocked = await db.enrollmentRequest.create({
      data: {
        userId: uAdminManual,
        courseId,
        status: 'PENDING',
        reason: 'Blocked',
      },
    });

    const createRes = await apiPost('/admin/course-assignments', admin.token)
      .send({
        courseId,
        targetType: 'GROUP',
        orgUnitIds: [unitA],
        roleIds: [],
        userIds: [],
        policy: 'AUTO_ENROLL',
        note: 'Initial',
      })
      .expect(201);
    const ruleId = createRes.body.rule.id as string;

    // 1. AUTO_ENROLL -> SELF_ENROLL (with audience change unitA -> unitB, retaining uA)
    const p1 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 1,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        roleIds: [],
        userIds: [],
        policy: 'SELF_ENROLL',
        note: 'Now self enroll',
      })
      .expect(200);

    const op1 = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/edit`,
      admin.token,
    )
      .send({
        previewId: p1.body.previewId,
        previewHash: p1.body.previewHash,
        expectedRevision: 1,
        removalMode: 'RETAIN_ENROLLMENTS',
        idempotencyKey: uid('edit1'),
        proposedPayload: p1.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();
    const op1After = await apiGet(
      `/admin/assignment-operations/${op1.body.id}`,
      admin.token,
    ).expect(200);
    expect(op1After.body.status).toBe('COMPLETED');

    const enrA = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: uA, courseId } },
      include: { sources: true },
    });
    expect(enrA?.status).toBe('ACTIVE');
    expect(
      enrA?.sources.some(
        (s) => s.sourceType === 'MANUAL_RETENTION' && s.status === 'ACTIVE',
      ),
    ).toBe(true);
    // SELF_ENROLL must not enroll uB or resolve reqB
    expect(
      await db.enrollment.findUnique({
        where: { userId_courseId: { userId: uB, courseId } },
      }),
    ).toBeNull();
    expect(
      (await db.enrollmentRequest.findUnique({ where: { id: reqB.id } }))?.status,
    ).toBe('PENDING');

    // 2. SELF_ENROLL -> APPROVAL_REQUIRED
    const p2 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 2,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'APPROVAL_REQUIRED',
      })
      .expect(200);
    await apiPost(`/admin/course-assignments/${ruleId}/operations/edit`, admin.token)
      .send({
        previewId: p2.body.previewId,
        previewHash: p2.body.previewHash,
        expectedRevision: 2,
        idempotencyKey: uid('edit2'),
        proposedPayload: p2.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();
    expect(
      (await db.enrollmentRequest.findUnique({ where: { id: reqB.id } }))?.status,
    ).toBe('PENDING');

    // 3. APPROVAL_REQUIRED -> AUTO_ENROLL (resolves reqB with reviewedById: null & NO APPROVAL_REQUEST source; skips uAdminManual)
    const p3 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 3,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-06-01T10:00:00.000Z',
      })
      .expect(200);
    await apiPost(`/admin/course-assignments/${ruleId}/operations/edit`, admin.token)
      .send({
        previewId: p3.body.previewId,
        previewHash: p3.body.previewHash,
        expectedRevision: 3,
        idempotencyKey: uid('edit3'),
        proposedPayload: p3.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();

    const enrB = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: uB, courseId } },
      include: { sources: true },
    });
    expect(enrB?.status).toBe('ACTIVE');
    expect(
      enrB?.sources.some(
        (s) => s.sourceType === 'COURSE_ASSIGNMENT' && s.status === 'ACTIVE',
      ),
    ).toBe(true);
    expect(
      enrB?.sources.some((s) => s.sourceType === 'APPROVAL_REQUEST'),
    ).toBe(false);

    const reqBAfter = await db.enrollmentRequest.findUnique({
      where: { id: reqB.id },
    });
    expect(reqBAfter?.status).toBe('APPROVED');
    expect(reqBAfter?.reviewedById).toBeNull();

    // uAdminManual remains CANCELLED/ADMIN_MANUAL and reqBlocked remains PENDING
    const enrBlocked = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: uAdminManual, courseId } },
    });
    expect(enrBlocked?.status).toBe('CANCELLED');
    expect(enrBlocked?.cancellationReason).toBe('ADMIN_MANUAL');
    expect(
      (await db.enrollmentRequest.findUnique({ where: { id: reqBlocked.id } }))
        ?.status,
    ).toBe('PENDING');

    // 4. AUTO_ENROLL -> APPROVAL_REQUIRED with REVOKE_ELIGIBLE (revokes uB, preserves uA with MANUAL_RETENTION)
    const p4 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 4,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'APPROVAL_REQUIRED',
      })
      .expect(200);
    await apiPost(`/admin/course-assignments/${ruleId}/operations/edit`, admin.token)
      .send({
        previewId: p4.body.previewId,
        previewHash: p4.body.previewHash,
        expectedRevision: 4,
        removalMode: 'REVOKE_ELIGIBLE',
        idempotencyKey: uid('edit4'),
        proposedPayload: p4.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();

    const enrBAfterRevoke = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: uB, courseId } },
    });
    expect(enrBAfterRevoke?.status).toBe('CANCELLED');
    expect(enrBAfterRevoke?.cancellationReason).toBe('SMART_REVOKE');

    // 5. APPROVAL_REQUIRED -> SELF_ENROLL (does not enroll uB)
    const p5 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 5,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'SELF_ENROLL',
      })
      .expect(200);
    await apiPost(`/admin/course-assignments/${ruleId}/operations/edit`, admin.token)
      .send({
        previewId: p5.body.previewId,
        previewHash: p5.body.previewHash,
        expectedRevision: 5,
        idempotencyKey: uid('edit5'),
        proposedPayload: p5.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();
    expect(
      (
        await db.enrollment.findUnique({
          where: { userId_courseId: { userId: uB, courseId } },
        })
      )?.status,
    ).toBe('CANCELLED');

    // 6. SELF_ENROLL -> AUTO_ENROLL (reactivates SMART_REVOKE uB with same Enrollment.id)
    const p6 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 6,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'AUTO_ENROLL',
      })
      .expect(200);
    await apiPost(`/admin/course-assignments/${ruleId}/operations/edit`, admin.token)
      .send({
        previewId: p6.body.previewId,
        previewHash: p6.body.previewHash,
        expectedRevision: 6,
        idempotencyKey: uid('edit6'),
        proposedPayload: p6.body.proposedPayload,
      })
      .expect(201);
    await drainWorker();

    const enrBReactivated = await db.enrollment.findUnique({
      where: { userId_courseId: { userId: uB, courseId } },
    });
    expect(enrBReactivated?.id).toBe(enrB?.id);
    expect(enrBReactivated?.status).toBe('ACTIVE');

    // Versioned effective rule state check mid-operation
    const p7 = await apiPost(
      `/admin/course-assignments/${ruleId}/edit-preview`,
      admin.token,
    )
      .send({
        expectedRevision: 7,
        targetType: 'GROUP',
        orgUnitIds: [unitB],
        policy: 'SELF_ENROLL',
      })
      .expect(200);
    const op7 = await apiPost(
      `/admin/course-assignments/${ruleId}/operations/edit`,
      admin.token,
    )
      .send({
        previewId: p7.body.previewId,
        previewHash: p7.body.previewHash,
        expectedRevision: 7,
        idempotencyKey: uid('edit7'),
        proposedPayload: p7.body.proposedPayload,
      })
      .expect(201);
    // Before processing, uB is still mandatory
    const beforeMap = await db.$transaction((tx) =>
      mandatoryDeadlines(tx, uB, [courseId]),
    );
    expect(beforeMap.has(courseId)).toBe(true);

    // Prepare manifest & process batch
    await worker.tick();
    await drainWorker();
    const afterMap = await db.$transaction((tx) =>
      mandatoryDeadlines(tx, uB, [courseId]),
    );
    expect(afterMap.has(courseId)).toBe(false);
    expect(
      (
        await apiGet(`/admin/assignment-operations/${op7.body.id}`, admin.token).expect(
          200,
        )
      ).body.status,
    ).toBe('COMPLETED');
  });

  it('enforces explicit ADMIN_MANUAL cancellation, protected learning blocks, explicit reactivation, and RBAC/scope isolation', async () => {
    const sysAdmin = await createActor(
      [
        'course_assignment:view',
        'course_assignment:create',
        'course_assignment:update',
        'course_assignment:delete',
      ],
      { isSystemAdmin: true },
    );
    const unit1 = await createUnit();
    const unit2 = await createUnit();
    const mgr1 = await createActor(
      [
        'course_assignment:view',
        'course_assignment:create',
        'course_assignment:delete',
      ],
      { managedUnitId: unit1 },
    );

    const u1 = await createLearner(unit1);
    const u2 = await createLearner(unit2);
    const courseId = await createCourse(sysAdmin.userId);

    const enr1 = await db.enrollment.create({
      data: { userId: u1, courseId, status: 'ACTIVE' },
    });
    const enr2 = await db.enrollment.create({
      data: { userId: u2, courseId, status: 'ACTIVE', progress: 25 },
    });

    // Manager 1 sees only unit1 in GET /admin/enrollments
    const listMgr = await apiGet('/admin/enrollments', mgr1.token).expect(200);
    const listedIds = (listMgr.body.items as Array<{ id: string }>).map(
      (i) => i.id,
    );
    expect(listedIds).toContain(enr1.id);
    expect(listedIds).not.toContain(enr2.id);

    // Out-of-scope cancel is 403
    await apiPost(`/admin/enrollments/${enr2.id}/cancel`, mgr1.token)
      .send({
        reason: 'Cross unit attempt',
        expectedUpdatedAt: enr2.updatedAt.toISOString(),
      })
      .expect(403);

    // Protected learning blocks sysAdmin cancel (409 ENROLLMENT_PROTECTED_LEARNING)
    await apiPost(`/admin/enrollments/${enr2.id}/cancel`, sysAdmin.token)
      .send({
        reason: 'Has progress',
        expectedUpdatedAt: enr2.updatedAt.toISOString(),
      })
      .expect(409);

    // Manager 1 cancels enr1 -> ADMIN_MANUAL, preserves Enrollment.id
    const cancelRes = await apiPost(
      `/admin/enrollments/${enr1.id}/cancel`,
      mgr1.token,
    )
      .send({
        reason: 'Explicit admin removal',
        expectedUpdatedAt: enr1.updatedAt.toISOString(),
      })
      .expect(200);
    expect(cancelRes.body.id).toBe(enr1.id);
    expect(cancelRes.body.status).toBe('CANCELLED');
    expect(cancelRes.body.cancellationReason).toBe('ADMIN_MANUAL');

    // Manager 1 reactivates enr1 -> ACTIVE, same Enrollment.id, ADMIN_MANUAL source
    const reactivateRes = await apiPost(
      `/admin/enrollments/${enr1.id}/reactivate`,
      mgr1.token,
    )
      .send({
        reason: 'Explicit admin restore',
        expectedUpdatedAt: cancelRes.body.updatedAt,
      })
      .expect(200);
    expect(reactivateRes.body.id).toBe(enr1.id);
    expect(reactivateRes.body.status).toBe('ACTIVE');
    expect(reactivateRes.body.cancellationReason).toBeNull();

    const sources = await db.enrollmentSource.findMany({
      where: { enrollmentId: enr1.id, status: 'ACTIVE' },
    });
    expect(sources.some((s) => s.sourceType === 'ADMIN_MANUAL')).toBe(true);
  });
});
