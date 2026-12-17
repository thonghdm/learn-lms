import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { AssignmentOperationsWorker } from '../src/admin/assignments/assignment-operations.worker';
import { EnterpriseUsersService } from '../src/admin/enterprise-users/enterprise-users.service';
import ProgressService from '../src/progress/progress.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[idx];
}

describe('FL-17 V2 Phase 05A — D24 50,000-Pair Scale Gate', () => {
  jest.setTimeout(300_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let worker: AssignmentOperationsWorker;
  let usersService: EnterpriseUsersService;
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

    iso = createIsolatedPostgresTestDb('fl17v2_05a_scale');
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
      create: { id: 'default', maxActiveUsers: 10000 },
    });
  });

  afterAll(async () => {
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = prevWorkerFlag;
    await app?.close();
    await iso?.cleanup();
  });

  it('D24: reconciles 50,000 pairs (1,000 employees x 50 courses) in bounded batches with concurrent HR and learner activity', async () => {
    const tag = randomBytes(4).toString('hex');
    const adminRole = await db.role.create({
      data: {
        code: `scale_admin_${tag}`,
        nameI18n: { en: `Scale Admin ${tag}` },
        level: 1,
        isSystemAdmin: true,
        permissions: {
          course_assignment: { view: true, update: true },
          employee: { update: true },
        },
      },
    });
    const admin = await db.user.create({
      data: {
        username: `scale_admin_${tag}`,
        email: `scale_admin_${tag}@example.com`,
        password: 'hash',
        role: 'admin',
        active: true,
        canAccessConsole: true,
        userRoles: { create: { roleId: adminRole.id } },
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
      },
    });
    const session = await db.authSession.create({
      data: { userId: admin.id, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const token = jwt.sign({
      sub: admin.id,
      jti: session.id,
    });

    const unitA = await db.orgUnit.create({
      data: {
        code: `SCALE_A_${tag}`,
        nameI18n: { en: 'Scale A' },
        active: true,
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: `SCALE_B_${tag}`,
        nameI18n: { en: 'Scale B' },
        active: true,
      },
    });

    await db.$executeRaw`
      WITH new_users AS (
        INSERT INTO "User" ("id", "username", "email", "password", "role", "active", "orgUnitId", "createdAt", "updatedAt")
        SELECT
          gen_random_uuid()::text,
          ${`su_${tag}_`} || g,
          ${`su_${tag}_`} || g || '@example.com',
          'hash',
          'student',
          TRUE,
          ${unitA.id},
          timezone('UTC', CURRENT_TIMESTAMP),
          timezone('UTC', CURRENT_TIMESTAMP)
        FROM generate_series(1, 1000) AS g
        RETURNING "id"
      )
      INSERT INTO "Membership" ("id", "organizationId", "userId", "role", "active")
      SELECT
        gen_random_uuid()::text,
        'default-academic',
        "id",
        'learner',
        TRUE
      FROM new_users
    `;

    const sampleUsers = await db.user.findMany({
      where: { orgUnitId: unitA.id },
      select: { id: true },
      take: 10,
      orderBy: { id: 'asc' },
    });

    await db.$executeRaw`
      WITH new_courses AS (
        INSERT INTO "Course" ("id", "code", "title", "price", "organizationId", "status", "isPublic", "enrollmentMode", "authorId", "createdAt", "updatedAt")
        SELECT
          gen_random_uuid()::text,
          ${`SC_${tag}_`} || g,
          ${`Scale Course ${tag} `} || g,
          0,
          'default-academic',
          'PUBLISHED'::"CourseStatus",
          FALSE,
          'ASSIGNED_ONLY'::"CourseEnrollmentMode",
          ${admin.id},
          timezone('UTC', CURRENT_TIMESTAMP),
          timezone('UTC', CURRENT_TIMESTAMP)
        FROM generate_series(1, 50) AS g
        RETURNING "id"
      )
      INSERT INTO "Lesson" ("id", "courseId", "title", "order", "videoDurationSeconds", "createdAt", "updatedAt")
      SELECT
        gen_random_uuid()::text,
        "id",
        'Lesson 1',
        1,
        120,
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM new_courses
    `;

    const program = await db.learningProgram.create({
      data: {
        code: `SP_${tag}`,
        title: `Scale Program ${tag}`,
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });

    await db.$executeRaw`
      INSERT INTO "LearningProgramCourse" ("programId", "courseId", "order", "isRequired")
      SELECT
        ${program.id},
        c."id",
        ROW_NUMBER() OVER (ORDER BY c."id") - 1,
        TRUE
      FROM "Course" c
      WHERE c."code" LIKE ${`SC_${tag}_%`}
    `;

    const initialDue = new Date('2026-12-30T10:00:00.000Z');
    const rule = await db.courseAssignmentRule.create({
      data: {
        programId: program.id,
        targetType: 'GROUP',
        orgUnitIds: [unitA.id],
        roleIds: [],
        userIds: [],
        policy: 'AUTO_ENROLL',
        dueAt: initialDue,
        createdById: admin.id,
      },
    });

    await db.$executeRaw`
      INSERT INTO "Enrollment" ("id", "userId", "courseId", "status", "dueAt", "assignmentRuleId", "createdAt", "updatedAt")
      SELECT
        gen_random_uuid()::text,
        u."id",
        c."id",
        'ACTIVE'::"EnrollmentStatus",
        ${initialDue},
        ${rule.id},
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM "User" u
      CROSS JOIN "Course" c
      WHERE u."orgUnitId" = ${unitA.id}
        AND c."code" LIKE ${`SC_${tag}_%`}
    `;

    const firstLesson = await db.lesson.findFirstOrThrow({
      where: { course: { code: { startsWith: `SC_${tag}_` } } },
      select: { id: true, courseId: true },
    });

    const admissionStart = performance.now();
    const createRes = await request(app.getHttpServer())
      .post(
        `/admin/course-assignments/${rule.id}/operations/deadline-reconcile`,
      )
      .set('x-internal-api-key', process.env.INTERNAL_API_KEY!)
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedRevision: 1,
        dueAt: '2026-12-22T10:00:00.000Z',
        note: '50k scale gate',
      })
      .expect(201);
    const admissionMs = Math.round(performance.now() - admissionStart);
    expect(createRes.body.status).toBe('PENDING');
    expect(createRes.body.manifestSealed).toBe(false);
    expect(createRes.body.totalItems).toBe(0);

    const claimed = await ops.claimNextOperation('scale-worker', 120_000);
    expect(claimed).not.toBeNull();

    const manifestStart = performance.now();
    let manifestSealed = claimed!.manifestSealed;
    let totalPrepared = claimed!.totalItems;
    while (!manifestSealed) {
      const prep = await ops.prepareOperationManifest(claimed!, {
        workerId: 'scale-worker',
        leaseMs: 120_000,
      });
      expect(prep.fenced).toBe(false);
      expect(prep.needsReview).toBe(false);
      manifestSealed = prep.manifestSealed;
      totalPrepared = prep.totalItems;
    }
    const manifestPrepMs = Math.round(performance.now() - manifestStart);
    expect(totalPrepared).toBe(50_000);

    const batchDurations: number[] = [];
    const hrDurations: number[] = [];
    const learnerDurations: number[] = [];
    let timeoutCount = 0;
    let hrIndex = 0;

    const memBefore = process.memoryUsage().rss;
    const execStart = performance.now();

    while (true) {
      const batchStart = performance.now();
      const [batchRes] = await Promise.all([
        ops.processOperationBatch(claimed!, {
          workerId: 'scale-worker',
          leaseMs: 120_000,
          batchSize: 1_000,
        }),
        hrIndex < 5
          ? (async () => {
              const targetUser = sampleUsers[hrIndex++];
              const hs = performance.now();
              try {
                await usersService.update(admin.id, targetUser.id, {
                  orgUnitId: unitB.id,
                });
              } catch {
                timeoutCount++;
              }
              hrDurations.push(Math.round(performance.now() - hs));
            })()
          : Promise.resolve(),
        hrIndex < 5
          ? (async () => {
              const learner = sampleUsers[hrIndex];
              if (!learner) return;
              const ls = performance.now();
              try {
                await progressService.updateVideoProgress(learner.id, {
                  lessonId: firstLesson.id,
                  courseId: firstLesson.courseId,
                  watchTime: 60,
                });
              } catch {
                timeoutCount++;
              }
              learnerDurations.push(Math.round(performance.now() - ls));
            })()
          : Promise.resolve(),
      ]);
      batchDurations.push(Math.round(performance.now() - batchStart));
      if (batchRes.completed || batchRes.fenced || batchRes.needsReview) break;
    }

    const totalExecMs = Math.round(performance.now() - execStart);
    const memAfter = process.memoryUsage().rss;

    const sortedBatches = [...batchDurations].sort((a, b) => a - b);
    const sortedHr = [...hrDurations].sort((a, b) => a - b);
    const sortedLearner = [...learnerDurations].sort((a, b) => a - b);

    const finalOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: createRes.body.id },
    });

    const summary = {
      totalItems: finalOp.totalItems,
      status: finalOp.status,
      admissionMs,
      manifestPrepMs,
      totalExecMs,
      batchCount: batchDurations.length,
      batchP50Ms: percentile(sortedBatches, 50),
      batchP95Ms: percentile(sortedBatches, 95),
      batchP99Ms: percentile(sortedBatches, 99),
      batchMaxMs: sortedBatches[sortedBatches.length - 1] ?? 0,
      hrSamples: hrDurations.length,
      hrP50Ms: percentile(sortedHr, 50),
      hrMaxMs: sortedHr[sortedHr.length - 1] ?? 0,
      learnerSamples: learnerDurations.length,
      learnerP50Ms: percentile(sortedLearner, 50),
      learnerMaxMs: sortedLearner[sortedLearner.length - 1] ?? 0,
      timeoutCount,
      appliedCount: finalOp.appliedCount,
      skippedCount: finalOp.skippedCount,
      failedCount: finalOp.failedCount,
      rssDeltaMb: Math.round((memAfter - memBefore) / (1024 * 1024)),
    };

    console.log('PHASE_05A_D24_SCALE_METRICS=' + JSON.stringify(summary));

    expect(finalOp.status).toBe('COMPLETED');
    expect(finalOp.appliedCount + finalOp.skippedCount).toBe(50_000);
    expect(finalOp.failedCount).toBe(0);
    expect(timeoutCount).toBe(0);
    expect(hrDurations.every((d) => d < 5_000)).toBe(true);
    void worker;
  });
});
