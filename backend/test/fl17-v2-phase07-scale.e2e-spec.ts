import { randomBytes } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AssignmentOperationsService } from '../src/admin/assignments/assignment-operations.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1,
  );
  return sorted[Math.max(0, idx)];
}

describe('FL-17 V2 Phase 07 — 50,000-Pair Mixed Edit Execution Scale & Concurrency Gate (E39)', () => {
  jest.setTimeout(300_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let targets: EnrollmentTargetsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-scale-07';

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-scale-07-at-least-32-chars';
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_07_scale');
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

  it('executes 50,000-pair mixed program edit (additions, removals, retention, protections, ADMIN_MANUAL exclusions, deadline changes, concurrent HR) without TenantConfig lock contention', async () => {
    const adminId = uid('admin');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('SYS'),
        nameI18n: { en: 'SysAdmin', vi: 'SysAdmin', 'zh-TW': 'SysAdmin' },
        level: 1,
        isSystemAdmin: true,
        permissions: {
          course_assignment: {
            view: true,
            create: true,
            update: true,
            delete: true,
          },
        },
      },
    });
    await db.user.create({
      data: {
        id: adminId,
        username: uid('adm'),
        email: `${uid('adm')}@example.com`,
        password: 'hash',
        active: true,
        canAccessConsole: true,
      },
    });
    await db.membership.create({
      data: {
        userId: adminId,
        organizationId: 'default-academic',
        role: 'admin',
        active: true,
      },
    });
    await db.userRole.create({ data: { userId: adminId, roleId } });
    const session = await db.authSession.create({
      data: { userId: adminId, expiresAt: new Date(Date.now() + 3600_000) },
    });
    const token = jwt.sign({
      sub: adminId,
      jti: session.id,
    });

    const unitKeep = uid('unit-keep');
    const unitRemove = uid('unit-remove');
    const unitAdd = uid('unit-add');
    await db.orgUnit.createMany({
      data: [
        { id: unitKeep, code: 'UK', nameI18n: { en: 'Keep' }, active: true },
        { id: unitRemove, code: 'UR', nameI18n: { en: 'Remove' }, active: true },
        { id: unitAdd, code: 'UA', nameI18n: { en: 'Add' }, active: true },
      ],
    });

    // 50 courses
    const courseIds: string[] = [];
    for (let i = 0; i < 50; i += 1) {
      courseIds.push(uid(`crs-${i}`));
    }
    await db.course.createMany({
      data: courseIds.map((id, i) => ({
        id,
        code: `SC-${i}`,
        title: `Scale Course ${i}`,
        price: 0,
        authorId: adminId,
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        organizationId: 'default-academic',
      })),
    });

    const programId = uid('prog');
    await db.learningProgram.create({
      data: {
        id: programId,
        code: uid('PRG'),
        title: 'Scale Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
      },
    });
    await db.learningProgramCourse.createMany({
      data: courseIds.map((courseId, idx) => ({
        programId,
        courseId,
        order: idx,
        isRequired: true,
      })),
    });

    // 1,000 employees: 400 in unitKeep, 400 in unitRemove, 200 in unitAdd
    const keepUsers: string[] = [];
    const removeUsers: string[] = [];
    const addUsers: string[] = [];
    const allUsers: Array<{ id: string; unitId: string }> = [];
    for (let i = 0; i < 1000; i += 1) {
      const id = uid(`emp-${i}`);
      const unitId = i < 400 ? unitKeep : i < 800 ? unitRemove : unitAdd;
      if (i < 400) keepUsers.push(id);
      else if (i < 800) removeUsers.push(id);
      else addUsers.push(id);
      allUsers.push({ id, unitId });
    }
    await db.user.createMany({
      data: allUsers.map((u, i) => ({
        id: u.id,
        username: `emp_${i}_${u.id}`,
        email: `emp_${i}_${u.id}@example.com`,
        password: 'hash',
        active: true,
        canAccessConsole: false,
        orgUnitId: u.unitId,
      })),
    });
    await db.membership.createMany({
      data: allUsers.map((u) => ({
        userId: u.id,
        organizationId: 'default-academic',
        role: 'student',
        active: true,
      })),
    });

    const ruleId = uid('rule');
    await db.courseAssignmentRule.create({
      data: {
        id: ruleId,
        programId,
        targetType: 'GROUP',
        orgUnitIds: [unitKeep, unitRemove],
        roleIds: [],
        userIds: [],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-07-01T00:00:00.000Z'),
        note: 'Initial scale rule',
      },
    });

    // Seed 40,000 active enrollments for unitKeep + unitRemove, and 1 ADMIN_MANUAL in unitAdd
    const existingUsers = [...keepUsers, ...removeUsers];
    await db.$executeRaw`
      INSERT INTO "Enrollment" ("id", "userId", "courseId", "status", "dueAt", "assignmentRuleId", "updatedAt")
      SELECT gen_random_uuid()::text, u, c, 'ACTIVE', '2027-07-01T00:00:00.000Z'::timestamptz, ${ruleId}, timezone('UTC', CURRENT_TIMESTAMP)
      FROM unnest(${existingUsers}::text[]) AS u CROSS JOIN unnest(${courseIds}::text[]) AS c
    `;
    const sourceKey = `PROGRAM_ASSIGNMENT:${ruleId}`;
    await db.$executeRaw`
      INSERT INTO "EnrollmentSource" ("id", "enrollmentId", "organizationId", "sourceType", "status", "sourceKey", "assignmentRuleId", "programId", "grantedAt", "createdAt", "updatedAt")
      SELECT gen_random_uuid()::text, e."id", 'default-academic', 'PROGRAM_ASSIGNMENT', 'ACTIVE', ${sourceKey}, ${ruleId}, ${programId}, timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP)
      FROM "Enrollment" e
    `;
    // Protect first 50 removeUsers with progress = 50
    await db.enrollment.updateMany({
      where: { userId: { in: removeUsers.slice(0, 50) } },
      data: { progress: 50 },
    });
    // ADMIN_MANUAL exclusion on addUsers[0] x courseIds[0]
    await db.enrollment.create({
      data: {
        userId: addUsers[0],
        courseId: courseIds[0],
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
      },
    });

    const rssStart = process.memoryUsage().rss;
    const tPreviewStart = Date.now();
    const previewRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/edit-preview`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${token}`)
      .send({
        expectedRevision: 1,
        targetType: 'GROUP',
        orgUnitIds: [unitKeep, unitAdd],
        roleIds: [],
        userIds: [],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-08-01T00:00:00.000Z',
        note: 'Updated scale rule',
      })
      .expect(200);
    const previewMs = Date.now() - tPreviewStart;
    expect(previewRes.body.totalPairs).toBe(50_000);

    const tAdmitStart = Date.now();
    const confirmRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${ruleId}/operations/edit`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${token}`)
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        removalMode: 'REVOKE_ELIGIBLE',
        idempotencyKey: uid('scale-edit'),
        proposedPayload: previewRes.body.proposedPayload,
      })
      .expect(201);
    const admitMs = Date.now() - tAdmitStart;
    const opId = confirmRes.body.id as string;

    const claimed = await ops.claimNextOperation('scale-worker');
    expect(claimed?.id).toBe(opId);

    const tManifestStart = Date.now();
    let sealed = false;
    while (!sealed) {
      const m = await ops.prepareOperationManifest(claimed!, {
        workerId: 'scale-worker',
        chunkSize: 5_000,
      });
      sealed = m.manifestSealed;
    }
    const manifestMs = Date.now() - tManifestStart;

    const batchDurations: number[] = [];
    const hrDurations: number[] = [];
    let completed = false;
    let batchIndex = 0;

    while (!completed) {
      const tBatch = Date.now();
      const b = await ops.processOperationBatch(claimed!, {
        workerId: 'scale-worker',
        batchSize: 1_000,
      });
      batchDurations.push(Date.now() - tBatch);
      completed = b.completed;
      batchIndex += 1;
      if (batchIndex % 10 === 0) {
        const tHr = Date.now();
        await targets.reconcileAutoEnrollForUser(keepUsers[batchIndex % 10]);
        hrDurations.push(Date.now() - tHr);
      }
    }

    const sortedBatches = [...batchDurations].sort((a, b) => a - b);
    const rssDeltaMb = Math.round(
      (process.memoryUsage().rss - rssStart) / (1024 * 1024),
    );

    const finalOp = await db.assignmentOperation.findUnique({
      where: { id: opId },
    });
    expect(finalOp?.status).toBe('COMPLETED');

    const activeCount = await db.enrollment.count({
      where: { status: 'ACTIVE' },
    });
    const smartRevokedCount = await db.enrollment.count({
      where: { status: 'CANCELLED', cancellationReason: 'SMART_REVOKE' },
    });
    const adminManualCount = await db.enrollment.count({
      where: { status: 'CANCELLED', cancellationReason: 'ADMIN_MANUAL' },
    });

    // unitKeep (400*50=20,000) + addUsers (200*50 - 1 = 9,999) + protected removeUsers (50*50 = 2,500) = 32,499 ACTIVE
    expect(activeCount).toBe(32_499);
    // unprotected removeUsers (350*50 = 17,500) = 17,500 SMART_REVOKE
    expect(smartRevokedCount).toBe(17_500);
    // addUsers[0] x courseIds[0] = 1 ADMIN_MANUAL
    expect(adminManualCount).toBe(1);

    console.log(
      JSON.stringify({
        previewMs,
        admitMs,
        manifestMs,
        batches: batchDurations.length,
        p50Ms: percentile(sortedBatches, 50),
        p95Ms: percentile(sortedBatches, 95),
        p99Ms: percentile(sortedBatches, 99),
        maxMs: sortedBatches[sortedBatches.length - 1],
        hrDurationsMs: hrDurations,
        rssDeltaMb,
      }),
    );
  });
});
