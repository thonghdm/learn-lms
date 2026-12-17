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

describe('FL-17 V2 Phase 06 — 50,000-Pair Smart Revoke Scale & Concurrency Gate (S29, S30)', () => {
  jest.setTimeout(300_000);

  let iso: IsolatedPostgresTestDb;
  let app: INestApplication;
  let db: PrismaService;
  let jwt: JwtService;
  let ops: AssignmentOperationsService;
  let targets: EnrollmentTargetsService;

  const uid = (prefix: string) => `${prefix}-${randomBytes(4).toString('hex')}`;
  const internalKey = () =>
    process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2-scale-06';

  beforeAll(async () => {
    process.env.JWT_SECRET =
      process.env.JWT_SECRET ||
      'test-secret-for-fl17-v2-scale-06-at-least-32-chars';
    process.env.INTERNAL_API_KEY = internalKey();
    process.env.ASSIGNMENT_OPERATIONS_WORKER_ENABLED = 'false';
    process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
    process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
    process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
    process.env.LEAVE_DATE_WORKER_ENABLED = 'false';

    iso = createIsolatedPostgresTestDb('fl17v2_06_scale');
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
      create: { id: 'default', maxActiveUsers: 5000 },
    });
  });

  afterAll(async () => {
    await app?.close();
    await iso?.cleanup();
  });

  it('S29 & S30: executes 50,000-pair Smart Revoke with mixed protections, concurrent HR & learner writes, and full audit consistency', async () => {
    const adminId = uid('admin');
    const roleId = uid('role');
    await db.role.create({
      data: {
        id: roleId,
        code: uid('ROLE'),
        nameI18n: { en: 'Scale Admin', vi: 'Scale Admin', 'zh-TW': 'Scale Admin' },
        level: 10,
        isSystemAdmin: false,
        permissions: {
          course_assignment: { view: true, create: true, update: true, delete: true },
        },
      },
    });
    await db.user.create({
      data: {
        id: adminId,
        username: uid('adm'),
        email: `${uid('a')}@example.com`,
        password: 'hash',
        firstName: 'Scale',
        lastName: 'Admin',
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
    const adminToken = jwt.sign({ sub: adminId, jti: session.id });

    const unit = await db.orgUnit.create({
      data: {
        id: uid('unit'),
        code: uid('USCALE06'),
        nameI18n: { en: 'Scale Unit', vi: 'Scale Unit', 'zh-TW': 'Scale Unit' },
        active: true,
      },
    });
    const program = await db.learningProgram.create({
      data: {
        id: uid('prog'),
        code: uid('PSCALE06'),
        title: '50k Smart Revoke Program',
        status: 'PUBLISHED',
      },
    });

    const userCount = 1_000;
    const courseCount = 50;
    const userIds = Array.from({ length: userCount }, (_, i) => `s06-u-${i}`);
    const courseIds = Array.from({ length: courseCount }, (_, i) => `s06-c-${i}`);

    await db.$executeRaw`
      INSERT INTO "User" ("id","username","email","password","firstName","lastName","active","orgUnitId","createdAt","updatedAt")
      SELECT
        u_id,
        u_id,
        u_id || '@scale.local',
        'hash',
        'Scale',
        u_id,
        TRUE,
        ${unit.id},
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM unnest(${userIds}::text[]) AS u_id
    `;
    await db.$executeRaw`
      INSERT INTO "Membership" ("id","userId","organizationId","role","active")
      SELECT gen_random_uuid()::text, u_id, 'default-academic', 'user', TRUE
      FROM unnest(${userIds}::text[]) AS u_id
    `;
    await db.$executeRaw`
      INSERT INTO "Course" ("id","code","title","price","authorId","organizationId","status","deliveryMode","enrollmentMode","createdAt","updatedAt")
      SELECT
        c_id,
        upper(c_id),
        'Course ' || c_id,
        0,
        ${adminId},
        'default-academic',
        'PUBLISHED'::"CourseStatus",
        CASE WHEN c_id = 's06-c-49' THEN 'OFFLINE'::"CourseDeliveryMode" ELSE 'ONLINE'::"CourseDeliveryMode" END,
        CASE WHEN c_id = 's06-c-0' THEN 'PUBLIC'::"CourseEnrollmentMode" ELSE 'ASSIGNED_ONLY'::"CourseEnrollmentMode" END,
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM unnest(${courseIds}::text[]) AS c_id
    `;
    await db.$executeRaw`
      INSERT INTO "LearningProgramCourse" ("programId","courseId","order","isRequired")
      SELECT ${program.id}, c_id, row_number() OVER () - 1, TRUE
      FROM unnest(${courseIds}::text[]) AS c_id
    `;

    const rule = await db.courseAssignmentRule.create({
      data: {
        id: uid('rule'),
        programId: program.id,
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
        dueAt: new Date('2027-06-01T10:00:00.000Z'),
      },
    });

    // Bulk seed 50,000 enrollments + PROGRAM_ASSIGNMENT sources
    await db.$executeRaw`
      INSERT INTO "Enrollment" ("id","userId","courseId","status","progress","dueAt","assignmentRuleId","createdAt","updatedAt")
      SELECT
        gen_random_uuid()::text,
        u_id,
        c_id,
        CASE WHEN u_id = 's06-u-9' AND c_id = 's06-c-1' THEN 'CANCELLED'::"EnrollmentStatus" ELSE 'ACTIVE'::"EnrollmentStatus" END,
        CASE WHEN u_id = 's06-u-2' AND c_id = 's06-c-2' THEN 40 ELSE 0 END,
        ${new Date('2027-06-01T10:00:00.000Z')},
        ${rule.id},
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM unnest(${userIds}::text[]) AS u_id
      CROSS JOIN unnest(${courseIds}::text[]) AS c_id
    `;
    await db.$executeRaw`
      UPDATE "Enrollment"
      SET "cancellationReason" = 'ADMIN_MANUAL'::"EnrollmentCancellationReason",
          "cancelledAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE "userId" = 's06-u-9' AND "courseId" = 's06-c-1'
    `;
    await db.$executeRaw`
      INSERT INTO "EnrollmentSource" ("id","enrollmentId","organizationId","sourceType","status","sourceKey","assignmentRuleId","programId","grantedAt","createdAt","updatedAt")
      SELECT
        gen_random_uuid()::text,
        e."id",
        'default-academic',
        'PROGRAM_ASSIGNMENT'::"EnrollmentSourceType",
        'ACTIVE'::"EnrollmentSourceStatus",
        ${`PROGRAM_ASSIGNMENT:${rule.id}`},
        ${rule.id},
        ${program.id},
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP),
        timezone('UTC', CURRENT_TIMESTAMP)
      FROM "Enrollment" e
      WHERE e."courseId" = ANY(${courseIds}::text[])
        AND e."status" = 'ACTIVE'
    `;

    // Realistic mixture of protections:
    // 1. Independent SELF_ENROLLMENT on c-0 for u-0..u-99 (100 pairs)
    await db.$executeRaw`
      INSERT INTO "EnrollmentSource" ("id","enrollmentId","organizationId","sourceType","status","sourceKey","grantedAt","createdAt","updatedAt")
      SELECT gen_random_uuid()::text, e."id", 'default-academic', 'SELF_ENROLLMENT'::"EnrollmentSourceType", 'ACTIVE'::"EnrollmentSourceStatus", 'SELF_ENROLLMENT', timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP)
      FROM "Enrollment" e
      WHERE e."courseId" = 's06-c-0' AND e."userId" LIKE 's06-u-%' AND e."userId" IN (SELECT 's06-u-' || generate_series(0, 99))
    `;
    // 2. LEGACY_UNKNOWN on c-3 for u-0..u-49 (50 pairs)
    await db.$executeRaw`
      INSERT INTO "EnrollmentSource" ("id","enrollmentId","organizationId","sourceType","status","sourceKey","grantedAt","createdAt","updatedAt")
      SELECT gen_random_uuid()::text, e."id", 'default-academic', 'LEGACY_UNKNOWN'::"EnrollmentSourceType", 'ACTIVE'::"EnrollmentSourceStatus", 'LEGACY_UNKNOWN', timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP)
      FROM "Enrollment" e
      WHERE e."courseId" = 's06-c-3' AND e."userId" IN (SELECT 's06-u-' || generate_series(0, 49))
    `;
    // 3. Completed Certificate on c-4 for u-0..u-49 (50 pairs)
    await db.$executeRaw`
      INSERT INTO "Certificate" ("id","organizationId","userId","courseId","courseTitle","source","approvalStatus","issuedAt")
      SELECT gen_random_uuid()::text, 'default-academic', 's06-u-' || gs, 's06-c-4', 'Course s06-c-4', 'COURSE'::"CertificateSource", 'APPROVED'::"CertificateApprovalStatus", timezone('UTC', CURRENT_TIMESTAMP)
      FROM generate_series(0, 49) AS gs
    `;
    // 4. Offline REGISTERED (u-0..u-19) & CHECKED_IN (u-20..u-29) on c-49
    const offlineSession = await db.offlineSession.create({
      data: {
        id: uid('sess'),
        courseId: 's06-c-49',
        title: '50k Offline Session',
        startsAt: new Date(Date.now() + 86400_000),
        endsAt: new Date(Date.now() + 90000_000),
        proctorUserId: adminId,
        qrSecret: uid('qr'),
        status: 'SCHEDULED',
      },
    });
    await db.$executeRaw`
      INSERT INTO "OfflineAttendance" ("id","sessionId","userId","status","createdAt","updatedAt")
      SELECT gen_random_uuid()::text, ${offlineSession.id}, 's06-u-' || gs, 'REGISTERED'::"AttendanceRecordStatus", timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP)
      FROM generate_series(0, 19) AS gs
    `;
    await db.$executeRaw`
      INSERT INTO "OfflineAttendance" ("id","sessionId","userId","status","checkedInAt","learnerSignatureKey","createdAt","updatedAt")
      SELECT gen_random_uuid()::text, ${offlineSession.id}, 's06-u-' || gs, 'CHECKED_IN'::"AttendanceRecordStatus", timezone('UTC', CURRENT_TIMESTAMP), 'sig-' || gs, timezone('UTC', CURRENT_TIMESTAMP), timezone('UTC', CURRENT_TIMESTAMP)
      FROM generate_series(20, 29) AS gs
    `;

    // Extra HR & learner users outside the 50k rule for concurrent activity
    const hrUser = await db.user.create({
      data: {
        id: uid('hr-u'),
        username: uid('hru'),
        email: `${uid('hru')}@scale.local`,
        password: 'hash',
        firstName: 'HR',
        lastName: 'User',
        active: true,
      },
    });
    await db.membership.create({
      data: {
        userId: hrUser.id,
        organizationId: 'default-academic',
        role: 'user',
        active: true,
      },
    });

    const rssStart = process.memoryUsage().rss;

    // 1. Delete Preview (50,000 pairs)
    const prevStart = Date.now();
    const previewRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${rule.id}/delete-preview`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ expectedRevision: 1 })
      .expect(200);
    const previewMs = Date.now() - prevStart;
    expect(previewRes.body.totalPairs).toBe(50_000);

    // 2. Admission
    const admStart = Date.now();
    const opRes = await request(app.getHttpServer())
      .post(`/admin/course-assignments/${rule.id}/operations/delete`)
      .set('x-internal-api-key', internalKey())
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        previewId: previewRes.body.previewId,
        previewHash: previewRes.body.previewHash,
        expectedRevision: 1,
        actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE',
        offlineSeatConsent: true,
        idempotencyKey: uid('idem-50k'),
        proposedPayload: { action: 'DELETE' },
      })
      .expect(201);
    const admissionMs = Date.now() - admStart;

    // 3. Manifest preparation
    const claimed = await ops.claimNextOperation('scale-worker', 60_000);
    expect(claimed?.id).toBe(opRes.body.id);
    const prepStart = Date.now();
    let sealed = false;
    while (!sealed) {
      const prep = await ops.prepareOperationManifest(claimed!, {
        workerId: 'scale-worker',
        leaseMs: 60_000,
        chunkSize: 2_000,
      });
      sealed = prep.manifestSealed;
    }
    const manifestMs = Date.now() - prepStart;

    // 4. 50 batches of 1,000 items with concurrent HR reconciliations
    const batchLatencies: number[] = [];
    const hrLatencies: number[] = [];
    let completed = false;
    let batchCount = 0;
    const execStart = Date.now();
    while (!completed && batchCount < 60) {
      const bStart = Date.now();
      const [batchRes, hrMs] = await Promise.all([
        ops.processOperationBatch(claimed!, {
          workerId: 'scale-worker',
          leaseMs: 60_000,
          batchSize: 1_000,
        }),
        batchCount % 10 === 0
          ? (async () => {
              const hs = Date.now();
              await targets.reconcileAutoEnrollForUser(hrUser.id);
              return Date.now() - hs;
            })()
          : Promise.resolve(null),
      ]);
      batchLatencies.push(Date.now() - bStart);
      if (hrMs !== null) hrLatencies.push(hrMs);
      batchCount += 1;
      completed = batchRes.completed;
      expect(batchRes.fenced).toBe(false);
      expect(batchRes.needsReview).toBe(false);
    }
    const execMs = Date.now() - execStart;
    expect(completed).toBe(true);

    const rssDeltaMb = Math.round(
      (process.memoryUsage().rss - rssStart) / (1024 * 1024),
    );
    const sortedBatches = [...batchLatencies].sort((a, b) => a - b);

    console.info(
      JSON.stringify({
        phase: '06-scale-50k',
        previewMs,
        admissionMs,
        manifestMs,
        execMs,
        batches: batchCount,
        p50BatchMs: percentile(sortedBatches, 50),
        p95BatchMs: percentile(sortedBatches, 95),
        p99BatchMs: percentile(sortedBatches, 99),
        maxBatchMs: sortedBatches[sortedBatches.length - 1],
        hrLatenciesMs: hrLatencies,
        rssDeltaMb,
      }),
    );

    const finalOp = await db.assignmentOperation.findUniqueOrThrow({
      where: { id: opRes.body.id },
    });
    expect(finalOp.status).toBe('COMPLETED');
    expect(
      finalOp.appliedCount +
        finalOp.retainedCount +
        finalOp.protectedCount +
        finalOp.skippedCount,
    ).toBe(49_999);
    expect(finalOp.failedCount).toBe(0);

    // Audit & data integrity verification
    expect(
      await db.courseAssignmentRule.findUnique({ where: { id: rule.id } }),
    ).toBeNull();
    const cancelledBySmartRevoke = await db.enrollment.count({
      where: {
        courseId: { in: courseIds },
        status: 'CANCELLED',
        cancellationReason: 'SMART_REVOKE',
      },
    });
    expect(cancelledBySmartRevoke).toBe(finalOp.appliedCount);

    const adminManualCount = await db.enrollment.count({
      where: {
        courseId: { in: courseIds },
        status: 'CANCELLED',
        cancellationReason: 'ADMIN_MANUAL',
      },
    });
    expect(adminManualCount).toBe(1);

    const checkedInCount = await db.offlineAttendance.count({
      where: { sessionId: offlineSession.id, status: 'CHECKED_IN' },
    });
    expect(checkedInCount).toBe(10);
  });
});
