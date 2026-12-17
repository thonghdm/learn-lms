import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { resolve } from 'path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { EnterpriseUsersService } from '../src/admin/enterprise-users/enterprise-users.service';
import { OrgUnitTransferService } from '../src/admin/org-units/org-unit-transfer.service';
import ProgressService from '../src/progress/progress.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

describe('FL-17 V2 Phase 05A — Durable Assignment Operations (D01-D23)', () => {
  jest.setTimeout(180_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let worker: AssignmentOperationsWorker;
  let usersService: EnterpriseUsersService;
  let transferService: OrgUnitTransferService;
  let progressService: ProgressService;

  const prevWorkerFlag = process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED;

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-phase05a-at-least-32-chars';
    process.env.INTERNAL_API_KEY =
      process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-05a';
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_05a');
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
    transferService = app.get(OrgUnitTransferService);
    progressService = app.get(ProgressService);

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
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = prevWorkerFlag;
    await app?.close();
    await iso?.cleanup();
  });

  async function createAcademicUser(opts: {
    prefix: string;
    roleName?: string;
    permissions?: Record<string, Record<string, boolean>>;
    isSystemAdmin?: boolean;
    orgUnitId?: string | null;
    active?: boolean;
    academicActive?: boolean;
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
        role: opts.isSystemAdmin ? 'admin' : 'student',
        active: opts.active ?? true,
        canAccessConsole:
          Object.keys(opts.permissions ?? {}).length > 0 ||
          Boolean(opts.isSystemAdmin),
        orgUnitId: opts.orgUnitId ?? null,
        userRoles: { create: { roleId: role.id } },
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: opts.isSystemAdmin ? 'admin' : 'learner',
            active: opts.academicActive ?? true,
          },
        },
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

  async function createPublishedCourseWithUsers(
    authorId: string,
    learners: Array<{ id: string }>,
    opts?: {
      ruleDueAt?: Date | null;
      enrollmentDueAt?: Date | null;
      independentDueAt?: Date | null;
      adminManualCancelled?: boolean;
    },
  ) {
    const tag = randomBytes(4).toString('hex');
    const course = await db.course.create({
      data: {
        code: `C_${tag}`,
        title: `Course ${tag}`,
        price: 0,
        organization: { connect: { id: 'default-academic' } },
        status: 'PUBLISHED',
        isPublic: false,
        enrollmentMode: 'ASSIGNED_ONLY',
        author: { connect: { id: authorId } },
        lessons: {
          create: {
            title: 'Lesson 1',
            order: 1,
            videoDurationSeconds: 120,
          },
        },
      },
      include: { lessons: true },
    });

    const rule = await db.courseAssignmentRule.create({
      data: {
        courseId: course.id,
        targetType: 'INDIVIDUAL',
        userIds: learners.map((l) => l.id),
        policy: 'AUTO_ENROLL',
        dueAt: opts?.ruleDueAt ?? new Date('2026-12-30T10:00:00.000Z'),
        note: 'Initial rule',
        createdById: authorId,
      },
    });

    for (const learner of learners) {
      const enrollment = await db.enrollment.create({
        data: {
          userId: learner.id,
          courseId: course.id,
          status: opts?.adminManualCancelled ? 'CANCELLED' : 'ACTIVE',
          cancellationReason: opts?.adminManualCancelled
            ? 'ADMIN_MANUAL'
            : null,
          cancelledAt: opts?.adminManualCancelled ? new Date() : null,
          dueAt: opts?.enrollmentDueAt ?? rule.dueAt,
          independentDueAt: opts?.independentDueAt ?? null,
          assignmentRuleId: rule.id,
        },
      });
      await db.enrollmentSource.create({
        data: {
          enrollmentId: enrollment.id,
          organizationId: 'default-academic',
          sourceType: 'COURSE_ASSIGNMENT',
          sourceKey: `COURSE_ASSIGNMENT:${rule.id}`,
          assignmentRuleId: rule.id,
          grantedById: authorId,
        },
      });
    }

    return { course, rule };
  }

  it('D01-D03: atomic creation, idempotent duplicate submission, and concurrent rule reservation conflict', async () => {
    const admin = await createAcademicUser({
      prefix: 'd01_admin',
      isSystemAdmin: true,
      permissions: {
        course_assignment: {
          view: true,
          create: true,
          update: true,
          delete: true,
        },
      },
    });
    const l1 = await createAcademicUser({ prefix: 'd01_l1' });
    const l2 = await createAcademicUser({ prefix: 'd01_l2' });
    const { rule } = await createPublishedCourseWithUsers(admin.user.id, [
      l1.user,
      l2.user,
    ]);

    const key = `idem-${randomBytes(4).toString('hex')}`;
    const payload = {
      expectedRevision: 1,
      dueAt: '2026-12-25T10:00:00.000Z',
      note: 'Updated via durable op',
      idempotencyKey: key,
    };

    const res1 = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send(payload)
      .expect(201);

    expect(res1.body.status).toBe('PENDING');
    expect(res1.body.manifestSealed).toBe(false);
    expect(res1.body.totalItems).toBe(0);
    expect(res1.body.appliedRevision).toBeNull();

    const res2 = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send(payload)
      .expect(201);
    expect(res2.body.id).toBe(res1.body.id);

    await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ ...payload, note: 'Different note' })
      .expect(409);

    await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        expectedRevision: 1,
        dueAt: '2026-12-24T10:00:00.000Z',
        idempotencyKey: `other-${key}`,
      })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`/admin/course-assignments/${rule.id}`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, note: 'Blocked while reserved' })
      .expect(409);

    await worker.tick({ batchSize: 10 });
    const statusAfter = await request(app.getHttpServer())
      .get(`/admin/assignment-operations/${res1.body.id}`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(statusAfter.body.status).toBe('COMPLETED');
    expect(statusAfter.body.manifestSealed).toBe(true);
    expect(statusAfter.body.totalItems).toBe(2);
    expect(statusAfter.body.appliedRevision).toBe(2);
    expect(statusAfter.body.progress.applied).toBe(2);
  });

  it('D04: two independent OS worker processes execute batches concurrently without duplicate outcomes', async () => {
    const admin = await createAcademicUser({
      prefix: 'd04_admin',
      isSystemAdmin: true,
      permissions: { course_assignment: { view: true, update: true } },
    });
    const learners = [];
    for (let i = 0; i < 20; i++) {
      learners.push((await createAcademicUser({ prefix: `d04_l${i}` })).user);
    }
    const { course, rule } = await createPublishedCourseWithUsers(
      admin.user.id,
      learners,
    );

    const createRes = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        expectedRevision: 1,
        dueAt: '2026-12-20T08:00:00+07:00',
      })
      .expect(201);

    const scriptPath = resolve(__dirname, 'phase05a-worker-process.cjs');
    const runChild = () =>
      new Promise<{ pid: number; workerId: string; totalBatches: number }>(
        (resolveP, rejectP) => {
          const child = spawn(process.execPath, [scriptPath], {
            cwd: resolve(__dirname, '..'),
            env: {
              ...process.env,
              DATABASE_URL: iso.databaseUrl,
              BATCH_SIZE: '4',
              MAX_LOOPS: '30',
            },
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          let out = '';
          let err = '';
          child.stdout.on('data', (d) => (out += d.toString()));
          child.stderr.on('data', (d) => (err += d.toString()));
          child.on('exit', (code) => {
            if (code !== 0) {
              rejectP(new Error(`Worker exited ${code}: ${err}`));
              return;
            }
            const lines = out.trim().split('\n').filter(Boolean);
            resolveP(JSON.parse(lines[lines.length - 1]));
          });
        },
      );

    const [w1, w2] = await Promise.all([runChild(), runChild()]);
    expect(w1.pid).not.toBe(w2.pid);
    expect(w1.workerId).not.toBe(w2.workerId);
    expect(w1.totalBatches + w2.totalBatches).toBeGreaterThanOrEqual(5);

    const finalOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: createRes.body.id },
    });
    expect(finalOp.status).toBe('COMPLETED');
    expect(finalOp.appliedCount).toBe(20);
    expect(finalOp.failedCount).toBe(0);

    const updatedEnrollments = await db.enrollment.count({
      where: {
        courseId: course.id,
        dueAt: new Date('2026-12-20T01:00:00.000Z'),
      },
    });
    expect(updatedEnrollments).toBe(20);
  });

  it('D05-D10: duplicate delivery, crash before/after commit, restart recovery, lease reclaim, and stale fencing', async () => {
    const admin = await createAcademicUser({
      prefix: 'd06_admin',
      isSystemAdmin: true,
      permissions: { course_assignment: { view: true, update: true } },
    });
    const l1 = await createAcademicUser({ prefix: 'd06_l1' });
    const l2 = await createAcademicUser({ prefix: 'd06_l2' });
    const { course, rule } = await createPublishedCourseWithUsers(
      admin.user.id,
      [l1.user, l2.user],
    );

    const res = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-21T10:00:00.000Z' })
      .expect(201);
    const opId = res.body.id;

    // D06: Crash before commit
    const claim1 = await ops.claimNextOperation('worker-a', 30_000);
    expect(claim1).not.toBeNull();
    expect(claim1!.fenceToken).toBe(1);
    await ops.prepareOperationManifest(claim1!, { workerId: 'worker-a' });

    await expect(
      ops.processOperationBatch(claim1!, {
        workerId: 'worker-a',
        batchSize: 1,
        hooks: {
          beforeEffects: () => {
            throw new Error('CRASH_BEFORE_COMMIT');
          },
        },
      }),
    ).resolves.toMatchObject({ needsReview: true });

    const enrollmentsBeforeRecovery = await db.enrollment.findMany({
      where: { courseId: course.id },
      select: { dueAt: true },
    });
    expect(
      enrollmentsBeforeRecovery.every(
        (e) => e.dueAt?.toISOString() === '2026-12-30T10:00:00.000Z',
      ),
    ).toBe(true);

    // Retry and simulate expired lease reclaim + stale worker fencing (D09 + D10)
    await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${opId}/retry`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);

    const staleClaim = await ops.claimNextOperation('worker-stale', 30_000);
    expect(staleClaim).not.toBeNull();
    expect(staleClaim!.fenceToken).toBe(2);

    // Force lease expiry in PostgreSQL
    await db.$executeRaw`
      UPDATE "AssignmentOperation"
      SET "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) - interval '5 seconds'
      WHERE "id" = ${opId}
    `;

    // D09: Worker B reclaims expired lease with fenceToken = 3
    const reclaim = await ops.claimNextOperation('worker-b', 30_000);
    expect(reclaim).not.toBeNull();
    expect(reclaim!.fenceToken).toBe(3);
    expect(reclaim!.leaseOwner).toBe('worker-b');

    // D10: Stale worker tries to commit with old fenceToken=2 -> fenced!
    const staleResult = await ops.processOperationBatch(staleClaim!, {
      workerId: 'worker-stale',
      batchSize: 1,
    });
    expect(staleResult.fenced).toBe(true);
    expect(staleResult.processedItems).toBe(0);

    // D07: Worker B processes batch 1 and crashes AFTER commit
    let afterCommitFired = false;
    await expect(
      ops.processOperationBatch(reclaim!, {
        workerId: 'worker-b',
        batchSize: 1,
        hooks: {
          afterCommit: () => {
            afterCommitFired = true;
            throw new Error('CRASH_AFTER_COMMIT');
          },
        },
      }),
    ).rejects.toThrow('CRASH_AFTER_COMMIT');
    expect(afterCommitFired).toBe(true);

    // D08 + D05: Recovery processes remaining 1 item without replaying or double-counting item 1
    const afterBatch1 = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opId },
    });
    expect(afterBatch1.appliedCount).toBe(1);

    // Expire lease to simulate backend restart recovery
    await db.$executeRaw`
      UPDATE "AssignmentOperation"
      SET "leaseExpiresAt" = timezone('UTC', CURRENT_TIMESTAMP) - interval '5 seconds'
      WHERE "id" = ${opId}
    `;
    await worker.tick({ batchSize: 10 });

    const finalOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opId },
    });
    expect(finalOp.status).toBe('COMPLETED');
    expect(finalOp.appliedCount).toBe(2);
    expect(finalOp.skippedCount).toBe(0);
    expect(finalOp.fenceToken).toBe(4);
  });

  it('D11-D15: transient retry, NEEDS_REVIEW, checkpoint recovery, revision drift, and permission revocation', async () => {
    const admin = await createAcademicUser({
      prefix: 'd11_admin',
      permissions: { course_assignment: { view: true, update: true } },
    });
    const learners = [
      (await createAcademicUser({ prefix: 'd11_l1' })).user,
      (await createAcademicUser({ prefix: 'd11_l2' })).user,
      (await createAcademicUser({ prefix: 'd11_l3' })).user,
    ];
    const { rule } = await createPublishedCourseWithUsers(
      admin.user.id,
      learners,
    );

    // D11 + D13: Transient 55P03 failure -> RETRY_PENDING -> retry completes all 3 items across checkpoints
    const res1 = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-22T10:00:00.000Z' })
      .expect(201);

    const claim = await ops.claimNextOperation('worker-t', 30_000);
    expect(claim).not.toBeNull();
    await ops.prepareOperationManifest(claim!, { workerId: 'worker-t' });
    const transientRes = await ops.processOperationBatch(claim!, {
      workerId: 'worker-t',
      batchSize: 1,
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
    expect(transientRes.status).toBe('RETRY_PENDING');

    await db.$executeRaw`
      UPDATE "AssignmentOperation"
      SET "nextRetryAt" = timezone('UTC', CURRENT_TIMESTAMP) - interval '1 second'
      WHERE "id" = ${res1.body.id}
    `;
    await worker.tick({ batchSize: 1 });
    const done1 = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: res1.body.id },
    });
    expect(done1.status).toBe('COMPLETED');
    expect(done1.appliedCount).toBe(3);

    // D14: Revision drift mid-flight pauses as NEEDS_REVIEW
    const res2 = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 2, dueAt: '2026-12-23T10:00:00.000Z' })
      .expect(201);
    const claim2 = await ops.claimNextOperation('worker-d14', 30_000);
    await db.courseAssignmentRule.update({
      where: { id: rule.id },
      data: { revision: { increment: 1 } },
    });
    const driftRes = await ops.processOperationBatch(claim2!, {
      workerId: 'worker-d14',
      batchSize: 2,
    });
    expect(driftRes.needsReview).toBe(true);
    expect(driftRes.status).toBe('NEEDS_REVIEW');

    // Cancel before effects on D14 op (0 items applied)
    const cancelRes = await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${res2.body.id}/cancel`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(cancelRes.body.status).toBe('CANCELLED');

    // D15: Actor permission revoked mid-flight -> NEEDS_REVIEW
    const currentRule = await db.courseAssignmentRule.findUniqueOrThrow({
      where: { id: rule.id },
    });
    const res3 = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        expectedRevision: currentRule.revision,
        dueAt: '2026-12-24T10:00:00.000Z',
      })
      .expect(201);
    const claim3 = await ops.claimNextOperation('worker-d15', 30_000);
    await db.role.update({
      where: { id: admin.role.id },
      data: { permissions: { course_assignment: { view: true } } },
    });
    const permRes = await ops.processOperationBatch(claim3!, {
      workerId: 'worker-d15',
      batchSize: 2,
    });
    expect(permRes.needsReview).toBe(true);
    const op3 = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: res3.body.id },
    });
    expect(op3.failureCode).toBe('ACTOR_PERMISSION_REVOKED');

    // Restore permission and cancel
    await db.role.update({
      where: { id: admin.role.id },
      data: {
        permissions: { course_assignment: { view: true, update: true } },
      },
    });
    await request(app.getHttpServer())
      .post(`/admin/assignment-operations/${res3.body.id}/cancel`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
  });

  it('D16-D21: HR transfer, older HR event superseded, learner activity, independentDueAt, ADMIN_MANUAL, and audit', async () => {
    const admin = await createAcademicUser({
      prefix: 'd16_admin',
      isSystemAdmin: true,
      permissions: {
        course_assignment: { view: true, update: true },
        employee: { update: true },
      },
    });
    const unitA = await db.orgUnit.create({
      data: {
        code: `UA_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'Unit A' },
        active: true,
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: `UB_${randomBytes(3).toString('hex')}`,
        nameI18n: { en: 'Unit B' },
        active: true,
      },
    });
    const lActive = await createAcademicUser({
      prefix: 'd16_la',
      orgUnitId: unitA.id,
    });
    const lManual = await createAcademicUser({
      prefix: 'd16_lm',
      orgUnitId: unitA.id,
    });
    const lIndep = await createAcademicUser({
      prefix: 'd16_li',
      orgUnitId: unitA.id,
    });

    const { course, rule } = await createPublishedCourseWithUsers(
      admin.user.id,
      [lActive.user, lIndep.user],
      { ruleDueAt: new Date('2026-12-30T10:00:00.000Z') },
    );
    await db.enrollment.update({
      where: {
        userId_courseId: { userId: lIndep.user.id, courseId: course.id },
      },
      data: {
        independentDueAt: new Date('2026-12-10T10:00:00.000Z'),
        dueAt: new Date('2026-12-10T10:00:00.000Z'),
      },
    });
    await db.enrollment.create({
      data: {
        userId: lManual.user.id,
        courseId: course.id,
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
        cancelledAt: new Date(),
      },
    });

    // D17: Newer HR event supersedes older HR event
    const tNew = new Date('2026-12-17T12:00:00.000Z');
    const tOld = new Date('2026-12-17T11:00:00.000Z');
    const enqNew = await ops.enqueueReconciliation(db, {
      userId: lActive.user.id,
      triggerType: 'ORG_UNIT_TRANSFER',
      eventTimestamp: tNew,
    });
    expect(enqNew.enqueued).toBe(true);
    const enqOld = await ops.enqueueReconciliation(db, {
      userId: lActive.user.id,
      triggerType: 'ORG_UNIT_TRANSFER',
      eventTimestamp: tOld,
    });
    expect(enqOld.superseded).toBe(true);

    // D16 + D18 + D19 + D20 + D21: Concurrent HR update + learner progress + durable deadline reconcile
    const opRes = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ expectedRevision: 1, dueAt: '2026-12-20T10:00:00.000Z' })
      .expect(201);

    await Promise.all([
      usersService.update(admin.user.id, lActive.user.id, {
        orgUnitId: unitB.id,
      }),
      progressService.updateVideoProgress(lActive.user.id, {
        lessonId: course.lessons[0].id,
        courseId: course.id,
        watchTime: 120,
        completed: true,
      }),
      worker.tick({ batchSize: 1 }),
    ]);

    const finalOp = await request(app.getHttpServer())
      .get(`/admin/assignment-operations/${opRes.body.id}`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(200);
    expect(finalOp.body.status).toBe('COMPLETED');
    expect(finalOp.body.progress.applied + finalOp.body.progress.skipped).toBe(
      2,
    );

    // D19: independentDueAt earlier than rule dueAt preserved
    const indepEnroll = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: lIndep.user.id, courseId: course.id },
      },
    });
    expect(indepEnroll.independentDueAt?.toISOString()).toBe(
      '2026-12-10T10:00:00.000Z',
    );
    expect(indepEnroll.dueAt?.toISOString()).toBe('2026-12-10T10:00:00.000Z');

    // D20: ADMIN_MANUAL stays CANCELLED
    const manualEnroll = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: lManual.user.id, courseId: course.id },
      },
    });
    expect(manualEnroll.status).toBe('CANCELLED');
    expect(manualEnroll.cancellationReason).toBe('ADMIN_MANUAL');

    // D18: Learner progress preserved
    const activeEnroll = await db.enrollment.findUniqueOrThrow({
      where: {
        userId_courseId: { userId: lActive.user.id, courseId: course.id },
      },
    });
    expect(activeEnroll.progress).toBeGreaterThan(0);

    // D21: AuditLog created for CREATE and COMPLETED
    const audits = await db.auditLog.findMany({
      where: { resourceId: opRes.body.id, resourceType: 'AssignmentOperation' },
    });
    expect(audits.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'COURSE_ASSIGNMENT_OPERATION.CREATE',
        'COURSE_ASSIGNMENT_OPERATION.COMPLETED',
      ]),
    );
    void transferService;
  });

  it('D22-D23: worker disable flag, graceful shutdown, and cross-organization isolation', async () => {
    // D22: disabled worker has no active timer
    expect(worker.isTimerActive()).toBe(false);

    // Enable worker on a dedicated instance and verify shutdown clears timer
    const prevFlag = process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED;
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'true';
    const w2 = new AssignmentOperationsWorker(ops);
    w2.onModuleInit();
    expect(w2.isTimerActive()).toBe(true);
    await w2.onModuleDestroy();
    expect(w2.isTimerActive()).toBe(false);
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = prevFlag;

    // D23: Cross-organization isolation -> 404
    const admin = await createAcademicUser({
      prefix: 'd23_admin',
      isSystemAdmin: true,
      permissions: { course_assignment: { view: true, update: true } },
    });
    const privateOrg = await db.organization.create({
      data: {
        name: 'Private Org',
      },
    });
    const privateOp = await db.assignmentOperation.create({
      data: {
        organizationId: privateOrg.id,
        type: 'DEADLINE_RECONCILE',
        source: 'ADMIN',
        payloadHash: 'hash',
        proposedConfig: {},
        status: 'READY',
      },
    });
    await request(app.getHttpServer())
      .get(`/admin/assignment-operations/${privateOp.id}`)
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${admin.token}`)
      .expect(404);
  });
});
