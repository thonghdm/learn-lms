import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { EnterpriseUsersService } from '../src/admin/enterprise-users/enterprise-users.service';
import { LeaveDateService } from '../src/admin/enterprise-users/leave-date.service';
import { OrgUnitsService } from '../src/admin/org-units/org-units.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 05A — Hardening Gate (H01-H13)', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let worker: AssignmentOperationsWorker;
  let usersService: EnterpriseUsersService;
  let leaveDateService: LeaveDateService;
  let orgUnitsService: OrgUnitsService;

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-hardening-at-least-32-chars';
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-hardening';
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_h');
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
    worker = app.get(AssignmentOperationsWorker);
    usersService = app.get(EnterpriseUsersService);
    leaveDateService = app.get(LeaveDateService);
    orgUnitsService = app.get(OrgUnitsService);

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
      },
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

  async function createAcademicUser(opts: {
    prefix: string;
    permissions?: Record<string, Record<string, boolean>>;
    isSystemAdmin?: boolean;
    orgUnitId?: string | null;
  }) {
    const tag = `${opts.prefix}_${randomBytes(4).toString('hex')}`;
    const role = await db.role.create({
      data: {
        code: `role_${tag}`,
        nameI18n: { en: `Role ${tag}` },
        level: opts.isSystemAdmin ? 1 : 2,
        isSystemAdmin: Boolean(opts.isSystemAdmin),
        permissions: opts.permissions ?? {},
      },
    });
    const user = await db.user.create({
      data: {
        username: `u_${tag}`,
        email: `${tag}@example.com`,
        password: 'hash',
        firstName: opts.prefix,
        lastName: 'User',
        role: opts.isSystemAdmin ? 'admin' : 'student',
        canAccessConsole: Boolean(opts.isSystemAdmin || opts.permissions),
        active: true,
        orgUnitId: opts.orgUnitId ?? null,
      },
    });
    await db.userRole.create({
      data: { userId: user.id, roleId: role.id },
    });
    await db.membership.create({
      data: {
        organizationId: 'default-academic',
        userId: user.id,
        role: opts.isSystemAdmin ? 'admin' : 'learner',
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
      jti: session.id,
    });
    return { user, role, session, token };
  }

  async function createPublishedCourse(
    prefix: string,
    authorId: string,
    enrollmentMode:
      'PUBLIC' | 'ASSIGNED_ONLY' | 'APPROVAL_REQUIRED' = 'ASSIGNED_ONLY',
  ) {
    const tag = `${prefix}_${randomBytes(4).toString('hex')}`;
    return db.course.create({
      data: {
        code: `C_${tag}`,
        title: `Course ${tag}`,
        price: 0,
        authorId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: enrollmentMode === 'PUBLIC',
        enrollmentMode,
      },
    });
  }

  it('H01: effective deadline consistency across dashboard, enrollment status, reports, and HR during partial batch execution', async () => {
    const admin = await createAcademicUser({
      prefix: 'h01_admin',
      isSystemAdmin: true,
    });
    const unit = await db.orgUnit.create({
      data: {
        code: `OU_H01_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'H01 Unit' },
        active: true,
      },
    });
    const u1 = await createAcademicUser({
      prefix: 'h01_u1',
      orgUnitId: unit.id,
    });
    const u2 = await createAcademicUser({
      prefix: 'h01_u2',
      orgUnitId: unit.id,
    });
    const course = await createPublishedCourse('h01', admin.user.id);

    const t1 = '2026-12-30T10:00:00.000Z';
    const t2 = '2026-12-20T10:00:00.000Z';

    const ruleRes = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
        dueAt: t1,
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    // Admit operation to T2
    const opRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/operations/deadline-reconcile`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: t2 })
      .expect(201);
    expect(opRes.body.status).toBe('PENDING');

    // Before any batch runs: Rule, Dashboard, Status, and Enrollment all agree on T1
    const ruleAtAdmission = await db.courseAssignmentRule.findUniqueOrThrow({
      where: { id: ruleId },
    });
    expect(ruleAtAdmission.dueAt?.toISOString()).toBe(t1);
    expect(ruleAtAdmission.revision).toBe(1);

    const dashU1Before = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${u1.token}`)
      .expect(200);
    const mCourseU1Before = dashU1Before.body.mandatoryByDue.find(
      (c: { courseId: string }) => c.courseId === course.id,
    );
    expect(mCourseU1Before.dueAt).toBe(t1);

    // Seal manifest and process ONLY batch 1 (1 item)
    const claimed = await ops.claimNextOperation('worker-h01', 30_000);
    expect(claimed).not.toBeNull();
    await ops.prepareOperationManifest(claimed!, { workerId: 'worker-h01' });
    const batch1 = await ops.processOperationBatch(claimed!, {
      workerId: 'worker-h01',
      batchSize: 1,
    });
    expect(batch1.completed).toBe(false);
    expect(batch1.appliedItems).toBe(1);

    // Find which user was applied and which is still pending
    const items = await db.assignmentOperationItem.findMany({
      where: { operationId: opRes.body.id },
    });
    const appliedItem = items.find((i) => i.status === 'APPLIED')!;
    const pendingItem = items.find((i) => i.status === 'PENDING')!;
    const appliedUser = appliedItem.userId === u1.user.id ? u1 : u2;
    const pendingUser = pendingItem.userId === u1.user.id ? u1 : u2;

    // Applied user: Dashboard, Enrollment.dueAt, and Status ALL agree on T2
    const dashApplied = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${appliedUser.token}`)
      .expect(200);
    expect(
      dashApplied.body.mandatoryByDue.find(
        (c: { courseId: string }) => c.courseId === course.id,
      ).dueAt,
    ).toBe(t2);

    const statusApplied = await request(app.getHttpServer())
      .get(`/enrollments/${course.id}/status`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${appliedUser.token}`)
      .expect(200);
    expect(statusApplied.body.enrollment.dueAt).toBe(t2);

    const myCoursesApplied = await request(app.getHttpServer())
      .get('/enrollments/my-courses')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${appliedUser.token}`)
      .expect(200);
    expect(
      myCoursesApplied.body.find(
        (e: { courseId: string }) => e.courseId === course.id,
      ).dueAt,
    ).toBe(t2);

    // Pending user: Dashboard, Enrollment.dueAt, and Status ALL agree on T1
    const dashPending = await request(app.getHttpServer())
      .get('/learner/dashboard')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${pendingUser.token}`)
      .expect(200);
    expect(
      dashPending.body.mandatoryByDue.find(
        (c: { courseId: string }) => c.courseId === course.id,
      ).dueAt,
    ).toBe(t1);

    // Force HR reconciliation on appliedUser mid-flight: must NOT revert T2 back to T1!
    await ops.enqueueReconciliation(db, {
      userId: appliedUser.user.id,
      triggerType: 'ORG_UNIT_TRANSFER',
    });
    await ops.flushPendingReconciliationsForUsers([appliedUser.user.id]);
    const eAppliedAfterHr = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: appliedUser.user.id, courseId: course.id },
      },
    });
    expect(eAppliedAfterHr.dueAt?.toISOString()).toBe(t2);

    // Process remaining batch -> finalization swaps rule to T2 and revision 2
    const batch2 = await ops.processOperationBatch(claimed!, {
      workerId: 'worker-h01',
      batchSize: 1,
    });
    expect(batch2.completed).toBe(true);

    const ruleFinal = await db.courseAssignmentRule.findUniqueOrThrow({
      where: { id: ruleId },
    });
    expect(ruleFinal.dueAt?.toISOString()).toBe(t2);
    expect(ruleFinal.revision).toBe(2);
  });

  it('H02: cancellation before first item leaves zero residual deadlines across concurrent HR, self-enroll, approval, and independentDueAt', async () => {
    const admin = await createAcademicUser({
      prefix: 'h02_admin',
      isSystemAdmin: true,
    });
    const unit = await db.orgUnit.create({
      data: {
        code: `OU_H02_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'H02 Unit' },
        active: true,
      },
    });
    const existingLearner = await createAcademicUser({
      prefix: 'h02_exist',
      orgUnitId: unit.id,
    });
    const newHrLearner = await createAcademicUser({ prefix: 'h02_hr' });
    const selfLearner = await createAcademicUser({ prefix: 'h02_self' });
    const approvalLearner = await createAcademicUser({ prefix: 'h02_appr' });

    const course = await createPublishedCourse('h02', admin.user.id, 'PUBLIC');
    const t1 = '2026-12-30T10:00:00.000Z';
    const tCancelled = '2026-12-18T10:00:00.000Z';
    const tIndep = '2026-12-25T10:00:00.000Z';

    const ruleRes = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
        dueAt: t1,
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    // Admit operation to tCancelled
    const opRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/operations/deadline-reconcile`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: tCancelled })
      .expect(201);

    // During interval before first item:
    // 1. Concurrent HR move into unit
    await usersService.update(admin.user.id, newHrLearner.user.id, {
      orgUnitId: unit.id,
    });
    // 2. Learner self-enrollment
    await request(app.getHttpServer())
      .post('/enrollments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${selfLearner.token}`)
      .send({ courseId: course.id })
      .expect(201);
    // 3. Independent deadline on approvalLearner
    await db.enrollment.create({
      data: {
        userId: approvalLearner.user.id,
        courseId: course.id,
        status: 'ACTIVE',
        dueAt: new Date(tIndep),
        independentDueAt: new Date(tIndep),
      },
    });

    // Cancel operation before first item
    const cancelRes = await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${opRes.body.id}/cancel`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');

    const ruleAfter = await db.courseAssignmentRule.findUniqueOrThrow({
      where: { id: ruleId },
    });
    expect(ruleAfter.dueAt?.toISOString()).toBe(t1);
    expect(ruleAfter.revision).toBe(1);

    const hrEnrollment = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: newHrLearner.user.id, courseId: course.id },
      },
    });
    expect(hrEnrollment.dueAt?.toISOString()).toBe(t1);

    const existingEnrollment = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: {
          userId: existingLearner.user.id,
          courseId: course.id,
        },
      },
    });
    expect(existingEnrollment.dueAt?.toISOString()).toBe(t1);

    const indepEnrollment = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: {
          userId: approvalLearner.user.id,
          courseId: course.id,
        },
      },
    });
    expect(indepEnrollment.independentDueAt?.toISOString()).toBe(tIndep);
  });

  it('H03 & H04: authorization linearization before effect commit, admin retry takeover, and audit actor preservation', async () => {
    const admin1 = await createAcademicUser({
      prefix: 'h03_a1',
      permissions: {
        course_assignment: { view: true, create: true, update: true },
      },
    });
    const admin2 = await createAcademicUser({
      prefix: 'h03_a2',
      isSystemAdmin: true,
    });
    const learner = await createAcademicUser({ prefix: 'h03_l1' });
    const course = await createPublishedCourse('h03', admin2.user.id);

    const ruleRes = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin2.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'INDIVIDUAL',
        userIds: [learner.user.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-30T10:00:00.000Z',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    const opRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/operations/deadline-reconcile`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin1.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-21T10:00:00.000Z' })
      .expect(201);

    const claimed = await ops.claimNextOperation('worker-h03', 30_000);
    await ops.prepareOperationManifest(claimed!, { workerId: 'worker-h03' });

    // Revoke admin1 permission AFTER initial worker check, BEFORE effect commit
    const batchRes = await ops.processOperationBatch(claimed!, {
      workerId: 'worker-h03',
      batchSize: 10,
      hooks: {
        beforeEffects: async () => {
          await db.role.update({
            where: { id: admin1.role.id },
            data: { permissions: { course_assignment: { view: true } } },
          });
        },
      },
    });
    expect(batchRes.needsReview).toBe(true);
    expect(batchRes.appliedItems).toBe(0);

    const enrollmentAfterRevoke = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: learner.user.id, courseId: course.id },
      },
    });
    expect(enrollmentAfterRevoke.dueAt?.toISOString()).toBe(
      '2026-12-30T10:00:00.000Z',
    );

    // H04: admin2 takes over via retry while preserving original actorId = admin1
    const retryRes = await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${opRes.body.id}/retry`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin2.token}`)
      .expect(200);
    expect(retryRes.body.actorId).toBe(admin1.user.id);
    expect(retryRes.body.authorizedById).toBe(admin2.user.id);
    expect(retryRes.body.status).toBe('READY');

    await worker.tick({ batchSize: 10 });
    const completedOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opRes.body.id },
    });
    expect(completedOp.status).toBe('COMPLETED');
    expect(completedOp.actorId).toBe(admin1.user.id);
    expect(completedOp.authorizedById).toBe(admin2.user.id);
  });

  it('H05 & H06: TenantConfig FOR UPDATE lock hold budget and pg_blocking_pids contention verification', async () => {
    const admin = await createAcademicUser({
      prefix: 'h05_admin',
      isSystemAdmin: true,
    });
    const learner = await createAcademicUser({ prefix: 'h05_l1' });
    const course = await createPublishedCourse('h05', admin.user.id);

    const ruleRes = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'INDIVIDUAL',
        userIds: [learner.user.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-30T10:00:00.000Z',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    // Hold TenantConfig FOR UPDATE on an independent PrismaClient connection
    const blocker = new PrismaClient({
      datasources: { db: { url: iso.databaseUrl } },
    });
    const observer = new PrismaClient({
      datasources: { db: { url: iso.databaseUrl } },
    });

    let releaseBlocker!: () => void;
    const blockerDone = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });

    try {
      let blockerPid = 0;
      let setLocked!: () => void;
      const lockedReady = new Promise<void>((resolve) => {
        setLocked = resolve;
      });

      const blockerTx = blocker.$transaction(async (btx) => {
        const pidRows = await btx.$queryRaw<Array<{ pid: number }>>`
          SELECT pg_backend_pid() AS pid
        `;
        blockerPid = pidRows[0].pid;
        await btx.$queryRaw`
          SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE
        `;
        setLocked();
        await blockerDone;
      });

      await lockedReady;

      // Start admission while blocker holds TenantConfig FOR UPDATE -> must block on blockerPid
      const admissionPromise = request(app.getHttpServer())
        .post(
          `/admin/course-assignments/${ruleId}/operations/deadline-reconcile`,
        )
        .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ expectedRevision: 1, dueAt: '2026-12-22T10:00:00.000Z' })
        .then((res) => res);

      let observedBlocking = false;
      for (let i = 0; i < 80; i++) {
        const res = await observer.$queryRaw<Array<{ pid: number }>>`
          SELECT pid FROM pg_stat_activity WHERE ${blockerPid} = ANY(pg_blocking_pids(pid))
        `;
        if (res.length > 0) {
          observedBlocking = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      expect(observedBlocking).toBe(true);

      releaseBlocker();
      await blockerTx;
      const admissionRes = await admissionPromise;
      expect(admissionRes.status).toBe(201);

      // Now verify worker batch execution does NOT block behind TenantConfig FOR UPDATE
      const claimed = await ops.claimNextOperation('worker-h06', 30_000);
      await ops.prepareOperationManifest(claimed!, { workerId: 'worker-h06' });

      let releaseBatchBlocker!: () => void;
      const batchBlockerDone = new Promise<void>((resolve) => {
        releaseBatchBlocker = resolve;
      });
      let setBatchLocked!: () => void;
      const batchLockedReady = new Promise<void>((resolve) => {
        setBatchLocked = resolve;
      });
      const batchBlockerTx = blocker.$transaction(async (btx) => {
        await btx.$queryRaw`
          SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR UPDATE
        `;
        setBatchLocked();
        await batchBlockerDone;
      });
      await batchLockedReady;

      const batchStart = Date.now();
      const batchRes = await ops.processOperationBatch(claimed!, {
        workerId: 'worker-h06',
        batchSize: 10,
      });
      const batchMs = Date.now() - batchStart;
      releaseBatchBlocker();
      await batchBlockerTx;

      expect(batchRes.completed).toBe(true);
      expect(batchMs).toBeLessThan(2000);
    } finally {
      releaseBlocker();
      await blocker.$disconnect().catch(() => undefined);
      await observer.$disconnect().catch(() => undefined);
    }
  });

  it('H07 & H08: overlapping rules concurrency and rule deletion during reconciliation preserve combined min deadline', async () => {
    const admin = await createAcademicUser({
      prefix: 'h07_admin',
      isSystemAdmin: true,
    });
    const learner = await createAcademicUser({ prefix: 'h07_l1' });
    const course = await createPublishedCourse('h07', admin.user.id);

    const r1 = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'INDIVIDUAL',
        userIds: [learner.user.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-28T10:00:00.000Z',
      })
      .expect(201);
    const r2 = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'INDIVIDUAL',
        userIds: [learner.user.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-29T10:00:00.000Z',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${r1.body.rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-25T10:00:00.000Z' })
      .expect(201);

    await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${r2.body.rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-20T10:00:00.000Z' })
      .expect(201);

    await worker.tick({ batchSize: 10 });

    const enrollment = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: learner.user.id, courseId: course.id },
      },
    });
    expect(enrollment.dueAt?.toISOString()).toBe('2026-12-20T10:00:00.000Z');

    // Delete r2 -> effective deadline must fall back to r1's 2026-12-25
    await request(app.getHttpServer())
      .delete(`/admin/course-assignments/${r2.body.rule.id}`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const enrollmentAfterDelete = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: learner.user.id, courseId: course.id },
      },
    });
    expect(enrollmentAfterDelete.dueAt?.toISOString()).toBe(
      '2026-12-25T10:00:00.000Z',
    );
  });

  it('H09 & H10: HR lease fencing protects business tx, LeaveDate/Deactivation/Subtree enqueue durably', async () => {
    const admin = await createAcademicUser({
      prefix: 'h09_admin',
      isSystemAdmin: true,
    });
    const unit = await db.orgUnit.create({
      data: {
        code: `OU_H09_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'H09 Unit' },
        active: true,
      },
    });
    const parentUnit = await db.orgUnit.create({
      data: {
        code: `OU_H09_P_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'H09 Parent' },
        active: true,
      },
    });
    const course = await createPublishedCourse('h09', admin.user.id);

    await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'GROUP',
        orgUnitIds: [parentUnit.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-27T10:00:00.000Z',
      })
      .expect(201);

    const staleUser = await createAcademicUser({
      prefix: 'h09_stale',
      orgUnitId: parentUnit.id,
    });

    // Enqueue and claim HR reconciliation, then expire its lease and reclaim with worker 2
    await ops.enqueueReconciliation(db, {
      userId: staleUser.user.id,
      triggerType: 'ORG_UNIT_TRANSFER',
    });
    const claim1 = await ops.claimNextReconciliation(
      'hr-worker-1',
      30_000,
      staleUser.user.id,
    );
    expect(claim1).not.toBeNull();

    await db.$executeRaw`
      UPDATE "AssignmentReconciliationRequest"
      SET "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) - interval '1 second'
      WHERE "id" = ${claim1!.id}
    `;

    const claim2 = await ops.claimNextReconciliation(
      'hr-worker-2',
      30_000,
      staleUser.user.id,
    );
    expect(claim2).not.toBeNull();
    expect(claim2!.fenceToken).toBe(2);

    // Stale worker 1 attempts processReconciliation -> must be fenced INSIDE business tx!
    const staleOutcome = await ops.processReconciliation(
      claim1!,
      'hr-worker-1',
    );
    expect(staleOutcome.fenced).toBe(true);
    expect(staleOutcome.completed).toBe(false);

    const enrollmentAfterStale = await db.enrollment.findUnique({
      where: {
        userId_courseId: { userId: staleUser.user.id, courseId: course.id },
      },
    });
    expect(enrollmentAfterStale).toBeNull();

    // Worker 2 completes validly
    const validOutcome = await ops.processReconciliation(
      claim2!,
      'hr-worker-2',
    );
    expect(validOutcome.completed).toBe(true);
    const enrollmentAfterValid = await db.enrollment.findUnique({
      where: {
        userId_courseId: { userId: staleUser.user.id, courseId: course.id },
      },
    });
    expect(enrollmentAfterValid).not.toBeNull();

    // Subtree move enqueues in-transaction
    const childLearner = await createAcademicUser({
      prefix: 'h09_sub',
      orgUnitId: unit.id,
    });
    await orgUnitsService.update(admin.user.id, unit.id, {
      parentId: parentUnit.id,
    });
    const subEnrollment = await db.enrollment.findUnique({
      where: {
        userId_courseId: { userId: childLearner.user.id, courseId: course.id },
      },
    });
    expect(subEnrollment).not.toBeNull();

    // LeaveDateService enqueues reconciliation
    const departingUser = await createAcademicUser({
      prefix: 'h09_leave',
      orgUnitId: parentUnit.id,
    });
    await db.user.update({
      where: { id: departingUser.user.id },
      data: { leaveDate: new Date(Date.now() - 60_000) },
    });
    await leaveDateService.suspendDeparted();
    const leaveReq = await db.assignmentReconciliationRequest.findFirst({
      where: {
        userId: departingUser.user.id,
        triggerType: 'LEAVE_DATE_SUSPEND',
      },
    });
    expect(leaveReq).not.toBeNull();
  });

  it('H11-H13: retry resets attempt budget and graceful shutdown releases lease back to READY', async () => {
    const admin = await createAcademicUser({
      prefix: 'h11_admin',
      isSystemAdmin: true,
    });
    const learner = await createAcademicUser({ prefix: 'h11_l1' });
    const course = await createPublishedCourse('h11', admin.user.id);

    const ruleRes = await request(app.getHttpServer())
      .post('/admin/course-assignments')
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        courseIds: [course.id],
        targetType: 'INDIVIDUAL',
        userIds: [learner.user.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2026-12-30T10:00:00.000Z',
      })
      .expect(201);
    const ruleId = ruleRes.body.rule.id as string;

    const opRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/operations/deadline-reconcile`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-19T10:00:00.000Z' })
      .expect(201);

    // Exhaust maxAttempts with transient errors
    await db.assignmentOperation.update({
      where: { id: opRes.body.id },
      data: { attempts: 4, maxAttempts: 5 },
    });
    const c1 = await ops.claimNextOperation('worker-h12', 30_000);
    await ops.prepareOperationManifest(c1!, { workerId: 'worker-h12' });
    const failRes = await ops.processOperationBatch(c1!, {
      workerId: 'worker-h12',
      hooks: {
        beforeEffects: () => {
          throw new Prisma.PrismaClientKnownRequestError('lock timeout', {
            code: 'P2010',
            clientVersion: '6.19.3',
            meta: { code: '55P03' },
          });
        },
      },
    });
    expect(failRes.status).toBe('NEEDS_REVIEW');

    // Retry resets attempts to 0 so another transient error can still RETRY_PENDING
    await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${opRes.body.id}/retry`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const c2 = await ops.claimNextOperation('worker-h12', 30_000);
    expect(c2!.attempts).toBe(1);
    const retryRes = await ops.processOperationBatch(c2!, {
      workerId: 'worker-h12',
      hooks: {
        beforeEffects: () => {
          throw new Prisma.PrismaClientKnownRequestError('lock timeout', {
            code: 'P2010',
            clientVersion: '6.19.3',
            meta: { code: '55P03' },
          });
        },
      },
    });
    expect(retryRes.status).toBe('RETRY_PENDING');

    // Duplicate cancel on terminal/active checks: releaseLeaseOnShutdown returns to READY
    await db.$executeRaw`
      UPDATE "AssignmentOperation"
      SET "status" = 'PROCESSING'::"AssignmentOperationStatus",
          "leaseOwner" = 'worker-sd',
          "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) + interval '30 seconds',
          "fenceToken" = "fenceToken" + 1
      WHERE "id" = ${opRes.body.id}
    `;
    const activeOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opRes.body.id },
    });
    await ops.releaseLeaseOnShutdown(activeOp, 'worker-sd');
    const released = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opRes.body.id },
    });
    expect(released.status).toBe('READY');
    expect(released.leaseOwner).toBeNull();
  });
});
