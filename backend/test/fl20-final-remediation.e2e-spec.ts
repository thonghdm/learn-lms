import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import {
  AuditScope,
  AuditSource,
  AuditStatus,
  PrismaClient,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { jwtConstants } from '../src/auth/constants';
import {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} from '../src/auth/internal-api-key.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

jest.setTimeout(120000);

describe('FL-20 Final Remediation E2E (D20-03, D20-07, D20-08, RPT-R11, RPT-R12)', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let baseUrl: string;
  let jwt: JwtService;
  let internalHeaders: Record<string, string>;
  let auditService: AuditService;

  let sysAdminId: string;
  let academicAuditorId: string;
  let scopedManagerId: string;
  let noUnitUserId: string;
  let learnerInUnitAId: string;
  let learnerInUnitBId: string;
  let loginOnlyLearnerId: string;

  let unitAId: string;
  let unitBId: string;
  let courseId: string;
  let lessonId: string;
  let assessmentId: string;
  let assignmentId: string;
  let privateOrgId: string;

  const prevEnv: Record<string, string | undefined> = {};

  async function api(
    method: string,
    path: string,
    body: unknown,
    actorId: string | null,
  ): Promise<{
    status: number;
    text: string;
    data: any;
    headers: Headers;
  }> {
    const bearer = actorId
      ? await signSessionToken(db, jwt, { sub: actorId })
      : null;
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...internalHeaders,
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = Buffer.from(await response.arrayBuffer()).toString('utf8');
    const contentType = response.headers.get('content-type') || '';
    const data =
      text && contentType.includes('application/json') ? JSON.parse(text) : null;
    return { status: response.status, text, data, headers: response.headers };
  }

  beforeAll(async () => {
    prevEnv.TRAINING_WORKER_ENABLED = process.env.TRAINING_WORKER_ENABLED;
    prevEnv.EMAIL_ENABLED = process.env.EMAIL_ENABLED;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';

    fixture = createIsolatedPostgresTestDb('fl20_final');
    db = fixture.db;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    await app.listen(0);
    baseUrl = await app.getUrl();
    auditService = moduleRef.get(AuditService);

    jwt = new JwtService({ secret: jwtConstants.secret });
    const key = resolveInternalApiKey();
    internalHeaders = key ? { [INTERNAL_API_KEY_HEADER]: key } : {};

    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: '[]',
      },
    });
    const privateOrg = await db.organization.create({
      data: { name: 'Private Tenant Final' },
    });
    privateOrgId = privateOrg.id;

    const unitA = await db.orgUnit.create({
      data: {
        code: 'FIN-A',
        nameI18n: { vi: 'Đơn vị A', 'zh-TW': '單位 A', en: 'Unit A' },
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: 'FIN-B',
        nameI18n: { vi: 'Đơn vị B', 'zh-TW': '單位 B', en: 'Unit B' },
      },
    });
    unitAId = unitA.id;
    unitBId = unitB.id;

    const sysRole = await db.role.create({
      data: {
        code: 'fin-sys-admin',
        level: 1,
        nameI18n: { en: 'System Admin' },
        isSystemAdmin: true,
        permissions: {},
      },
    });
    const auditorRole = await db.role.create({
      data: {
        code: 'fin-auditor',
        level: 2,
        nameI18n: { en: 'Academic Auditor' },
        isSystemAdmin: false,
        permissions: { audit_log: { view: true }, tag: { create: true } },
      },
    });
    const managerRole = await db.role.create({
      data: {
        code: 'fin-manager',
        level: 3,
        nameI18n: { en: 'Unit Manager' },
        isSystemAdmin: false,
        permissions: { dashboard: { view: true } },
      },
    });
    const learnerRole = await db.role.create({
      data: {
        code: 'fin-learner',
        level: 4,
        nameI18n: { en: 'Learner' },
        isSystemAdmin: false,
        permissions: {},
      },
    });

    const makeUser = async (
      email: string,
      roleId: string,
      orgUnitId: string | null,
      canAccessConsole: boolean,
    ) => {
      const user = await db.user.create({
        data: {
          email,
          username: email.split('@')[0],
          password: 'hash',
          active: true,
          canAccessConsole,
          orgUnitId,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
          userRoles: { create: { roleId } },
        },
      });
      return user.id;
    };

    sysAdminId = await makeUser('sysadmin-fin@test.local', sysRole.id, unitAId, true);
    academicAuditorId = await makeUser('auditor-fin@test.local', auditorRole.id, unitAId, true);
    scopedManagerId = await makeUser('mgr-fin@test.local', managerRole.id, unitAId, true);
    noUnitUserId = await makeUser('nounit-fin@test.local', managerRole.id, null, true);
    learnerInUnitAId = await makeUser('learner-a-fin@test.local', learnerRole.id, unitAId, false);
    learnerInUnitBId = await makeUser('learner-b-fin@test.local', learnerRole.id, unitBId, false);
    loginOnlyLearnerId = await makeUser('loginonly-fin@test.local', learnerRole.id, unitAId, false);

    await db.orgUnit.update({
      where: { id: unitAId },
      data: { managerUserId: scopedManagerId },
    });

    const course = await db.course.create({
      data: {
        title: 'Final KPI Course',
        status: 'PUBLISHED',
        isPublic: true,
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
      },
    });
    courseId = course.id;
    const lesson = await db.lesson.create({
      data: {
        courseId,
        title: 'Lesson 1',
        order: 1,
        minReadMinutes: 1,
      },
    });
    lessonId = lesson.id;
    const assessment = await db.assessment.create({
      data: {
        title: 'Final Assessment',
        status: 'PUBLISHED',
        passScore: 50,
      },
    });
    assessmentId = assessment.id;
    await db.courseAssessmentLink.create({
      data: {
        courseId,
        assessmentId,
        placement: 'POST_COURSE',
        requiredForCompletion: false,
      },
    });
    const assignment = await db.homeworkAssignment.create({
      data: {
        courseId,
        title: 'Final Homework',
        prompt: 'Upload PDF',
        status: 'PUBLISHED',
        requiredForCompletion: false,
      },
    });
    assignmentId = assignment.id;
  });

  afterAll(async () => {
    await app?.close();
    await fixture?.cleanup();
    process.env.TRAINING_WORKER_ENABLED = prevEnv.TRAINING_WORKER_ENABLED;
    process.env.EMAIL_ENABLED = prevEnv.EMAIL_ENABLED;
  });

  it('D20-07 migration compatibility: preserves historical unclassified AuditLog rows on upgrade and deploys cleanly on empty schema', async () => {
    const baseUrlObj = new URL(fixture.databaseUrl);
    const schemaName = `e2e_mig_compat_${Date.now()}`;
    const emptySchema = `e2e_mig_empty_${Date.now()}`;
    baseUrlObj.searchParams.set('schema', schemaName);
    const migUrl = baseUrlObj.toString();
    const emptyUrlObj = new URL(fixture.databaseUrl);
    emptyUrlObj.searchParams.set('schema', emptySchema);
    const emptyMigUrl = emptyUrlObj.toString();
    const backendDir = join(__dirname, '..');
    const schemaPath = join(backendDir, 'prisma', 'schema.prisma');
    const preClient = new PrismaClient({ datasources: { db: { url: migUrl } } });

    try {
      await preClient.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
      await preClient.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${emptySchema}"`);
      const fs = await import('node:fs');
      const migRoot = join(backendDir, 'prisma', 'migrations');
      const dirs = fs
        .readdirSync(migRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== '20261226100000_audit_log_scope')
        .map((d) => d.name)
        .sort();
      for (const dir of dirs) {
        const sql = fs.readFileSync(join(migRoot, dir, 'migration.sql'), 'utf8');
        execFileSync(
          'pnpm',
          ['exec', 'prisma', 'db', 'execute', '--schema', schemaPath, '--stdin'],
          {
            cwd: backendDir,
            input: sql,
            env: { ...process.env, DATABASE_URL: migUrl },
            shell: true,
            stdio: 'pipe',
          },
        );
      }
      await preClient.$executeRawUnsafe(
        `INSERT INTO "AuditLog" ("id", "action", "resourceType", "source", "status", "errorMessage")
         VALUES ('hist-row-1', 'LEGACY.PRE_MIGRATION', 'Course', 'SYSTEM', 'SUCCESS', 'legacy intact')`,
      );
      const targetSql = fs.readFileSync(
        join(migRoot, '20261226100000_audit_log_scope', 'migration.sql'),
        'utf8',
      );
      execFileSync(
        'pnpm',
        ['exec', 'prisma', 'db', 'execute', '--schema', schemaPath, '--stdin'],
        {
          cwd: backendDir,
          input: targetSql,
          env: { ...process.env, DATABASE_URL: migUrl },
          shell: true,
          stdio: 'pipe',
        },
      );

      const rows = await preClient.$queryRawUnsafe<
        Array<{ id: string; action: string; auditScope: string | null; organizationId: string | null }>
      >(`SELECT "id", "action", "auditScope"::text AS "auditScope", "organizationId" FROM "AuditLog" WHERE "id" = 'hist-row-1'`);
      expect(rows).toEqual([
        {
          id: 'hist-row-1',
          action: 'LEGACY.PRE_MIGRATION',
          auditScope: null,
          organizationId: null,
        },
      ]);

      execFileSync(
        'pnpm',
        ['exec', 'prisma', 'migrate', 'deploy', '--schema', schemaPath],
        {
          cwd: backendDir,
          env: { ...process.env, DATABASE_URL: emptyMigUrl },
          shell: true,
          stdio: 'pipe',
        },
      );
    } finally {
      await preClient.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await preClient.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${emptySchema}" CASCADE`);
      await preClient.$disconnect();
    }
  });

  it('D20-07 audit scope: enforces PLATFORM/ACADEMIC/ORG/NULL visibility across list, count, distinctActions, filter and CSV', async () => {
    await db.auditLog.create({
      data: {
        action: 'HISTORICAL.UNCLASSIFIED',
        resourceType: 'Legacy',
        source: AuditSource.SYSTEM,
        status: AuditStatus.SUCCESS,
        auditScope: null,
        organizationId: null,
      },
    });
    await auditService.record({
      action: 'PLATFORM.SETTING_SYNC',
      resourceType: 'SiteSettings',
      source: AuditSource.SYSTEM,
      status: AuditStatus.SUCCESS,
      auditScope: AuditScope.PLATFORM,
    });
    await auditService.record({
      action: 'ACADEMIC.COURSE_AUDIT',
      resourceType: 'Course',
      source: AuditSource.HTTP,
      status: AuditStatus.SUCCESS,
      auditScope: AuditScope.ACADEMIC,
      organizationId: 'default-academic',
    });
    await db.$transaction(async (tx) => {
      await auditService.recordInTransaction(tx, {
        action: 'ORG.PRIVATE_ACTION',
        resourceType: 'Course',
        source: AuditSource.HTTP,
        status: AuditStatus.SUCCESS,
        auditScope: AuditScope.ORG,
        organizationId: privateOrgId,
      });
    });

    const sysList = await api('GET', '/admin/audit-logs?pageSize=100', undefined, sysAdminId);
    expect(sysList.status).toBe(200);
    const sysActions = sysList.data.items.map((r: any) => r.action);
    expect(sysActions).toEqual(
      expect.arrayContaining([
        'HISTORICAL.UNCLASSIFIED',
        'PLATFORM.SETTING_SYNC',
        'ACADEMIC.COURSE_AUDIT',
        'ORG.PRIVATE_ACTION',
      ]),
    );
    expect(sysList.data.distinctActions).toEqual(
      expect.arrayContaining([
        'HISTORICAL.UNCLASSIFIED',
        'PLATFORM.SETTING_SYNC',
        'ACADEMIC.COURSE_AUDIT',
        'ORG.PRIVATE_ACTION',
      ]),
    );

    const audList = await api('GET', '/admin/audit-logs?pageSize=100', undefined, academicAuditorId);
    expect(audList.status).toBe(200);
    const audActions = audList.data.items.map((r: any) => r.action);
    expect(audActions).toContain('ACADEMIC.COURSE_AUDIT');
    expect(audActions).not.toContain('HISTORICAL.UNCLASSIFIED');
    expect(audActions).not.toContain('PLATFORM.SETTING_SYNC');
    expect(audActions).not.toContain('ORG.PRIVATE_ACTION');
    expect(audList.data.pagination.total).toBe(
      audList.data.items.length,
    );
    expect(audList.data.distinctActions).toContain('ACADEMIC.COURSE_AUDIT');
    expect(audList.data.distinctActions).not.toContain('HISTORICAL.UNCLASSIFIED');
    expect(audList.data.distinctActions).not.toContain('PLATFORM.SETTING_SYNC');
    expect(audList.data.distinctActions).not.toContain('ORG.PRIVATE_ACTION');

    const audFilterPlatform = await api(
      'GET',
      '/admin/audit-logs?action=PLATFORM.SETTING_SYNC',
      undefined,
      academicAuditorId,
    );
    expect(audFilterPlatform.status).toBe(200);
    expect(audFilterPlatform.data.items).toHaveLength(0);

    const audCsv = await api('GET', '/admin/audit-logs/export.csv', undefined, academicAuditorId);
    expect(audCsv.status).toBe(200);
    expect(audCsv.text).toContain('ACADEMIC.COURSE_AUDIT');
    expect(audCsv.text).not.toContain('HISTORICAL.UNCLASSIFIED');
    expect(audCsv.text).not.toContain('PLATFORM.SETTING_SYNC');
    expect(audCsv.text).not.toContain('ORG.PRIVATE_ACTION');

    expect((await api('GET', '/admin/audit-logs', undefined, scopedManagerId)).status).toBe(403);
    expect((await api('GET', '/admin/audit-logs', undefined, learnerInUnitAId)).status).toBe(403);
  });

  it('D20-08 operational telemetry: exposes viewOperationalTelemetry capability only to System Admins', async () => {
    const sysSum = await api('GET', '/admin/overview/summary?refresh=true', undefined, sysAdminId);
    expect(sysSum.status).toBe(200);
    expect(sysSum.data.capabilities).toEqual({ viewOperationalTelemetry: true });
    expect(sysSum.data.reportingTimezone).toBe('Asia/Ho_Chi_Minh');

    const mgrSum = await api('GET', '/admin/overview/summary?refresh=true', undefined, scopedManagerId);
    expect(mgrSum.status).toBe(200);
    expect(mgrSum.data.capabilities).toEqual({ viewOperationalTelemetry: false });
    expect(mgrSum.data.aiTokens.quotaPoints).toBe(0);
    expect(mgrSum.data.mediaStorage.limitBytes).toBe(0);
    expect(mgrSum.data.actionAlerts.failedLogins24h).toBe(0);

    const noUnitSum = await api('GET', '/admin/overview/summary?refresh=true', undefined, noUnitUserId);
    expect(noUnitSum.status).toBe(200);
    expect(noUnitSum.data.capabilities).toEqual({ viewOperationalTelemetry: false });
  });

  it('D20-03 Asia/Ho_Chi_Minh boundaries: midnight, next-midnight, month, year, invalid dates, reversed ranges and CSV consistency', async () => {
    const mkAudit = (action: string, iso: string) =>
      db.auditLog.create({
        data: {
          action,
          resourceType: 'TimezoneTest',
          source: AuditSource.SYSTEM,
          status: AuditStatus.SUCCESS,
          auditScope: AuditScope.ACADEMIC,
          organizationId: 'default-academic',
          createdAt: new Date(iso),
        },
      });

    await mkAudit('TZ.BEFORE_DEC16', '2026-12-15T16:59:59.999Z');
    await mkAudit('TZ.AT_DEC16', '2026-12-15T17:00:00.000Z');
    await mkAudit('TZ.BEFORE_DEC17', '2026-12-16T16:59:59.999Z');
    await mkAudit('TZ.AT_DEC17', '2026-12-16T17:00:00.000Z');
    await mkAudit('TZ.NOV_END', '2026-11-30T16:59:59.999Z');
    await mkAudit('TZ.DEC_START', '2026-11-30T17:00:00.000Z');
    await mkAudit('TZ.YEAR_2025_END', '2025-12-31T16:59:59.999Z');
    await mkAudit('TZ.YEAR_2026_START', '2025-12-31T17:00:00.000Z');

    const dec16 = await api(
      'GET',
      '/admin/audit-logs?startDate=2026-12-16&endDate=2026-12-16&resourceType=TimezoneTest',
      undefined,
      academicAuditorId,
    );
    expect(dec16.status).toBe(200);
    const dec16Actions = dec16.data.items.map((r: any) => r.action);
    expect(dec16Actions).toContain('TZ.AT_DEC16');
    expect(dec16Actions).toContain('TZ.BEFORE_DEC17');
    expect(dec16Actions).not.toContain('TZ.BEFORE_DEC16');
    expect(dec16Actions).not.toContain('TZ.AT_DEC17');

    const dec16Csv = await api(
      'GET',
      '/admin/audit-logs/export.csv?startDate=2026-12-16&endDate=2026-12-16&resourceType=TimezoneTest',
      undefined,
      academicAuditorId,
    );
    expect(dec16Csv.status).toBe(200);
    expect(dec16Csv.text).toContain('Business Time (Asia/Ho_Chi_Minh)');
    expect(dec16Csv.text).toContain('2026-12-15T17:00:00.000Z');
    expect(dec16Csv.text).toContain('2026-12-16T00:00:00+07:00');
    expect(dec16Csv.text).toContain('2026-12-16T23:59:59+07:00');
    expect(dec16Csv.text).not.toContain('TZ.BEFORE_DEC16');
    expect(dec16Csv.text).not.toContain('TZ.AT_DEC17');

    const decMonth = await api(
      'GET',
      '/admin/audit-logs?startDate=2026-12-01&endDate=2026-12-01&resourceType=TimezoneTest',
      undefined,
      academicAuditorId,
    );
    expect(decMonth.data.items.map((r: any) => r.action)).toEqual(['TZ.DEC_START']);

    const janYear = await api(
      'GET',
      '/admin/audit-logs?startDate=2026-01-01&endDate=2026-01-01&resourceType=TimezoneTest',
      undefined,
      academicAuditorId,
    );
    expect(janYear.data.items.map((r: any) => r.action)).toEqual(['TZ.YEAR_2026_START']);

    expect((await api('GET', '/admin/audit-logs?startDate=2026-02-31', undefined, sysAdminId)).status).toBe(400);
    expect((await api('GET', '/admin/audit-logs?endDate=2025-02-29', undefined, sysAdminId)).status).toBe(400);
    expect((await api('GET', '/admin/audit-logs?startDate=2026-12-16&endDate=2026-12-15', undefined, sysAdminId)).status).toBe(400);
  });

  it('RPT-R11 activeLearnersToday: counts real learning activities within scope, deduplicates multi-activity learners, and excludes login/admin activity', async () => {
    await db.auditLog.createMany({
      data: [
        {
          actorId: loginOnlyLearnerId,
          action: 'AUTH.LOGIN',
          resourceType: 'User',
          source: AuditSource.HTTP,
          status: AuditStatus.SUCCESS,
          auditScope: AuditScope.PLATFORM,
        },
        {
          actorId: sysAdminId,
          action: 'SITESETTINGS.UPDATE',
          resourceType: 'SiteSettings',
          source: AuditSource.HTTP,
          status: AuditStatus.SUCCESS,
          auditScope: AuditScope.PLATFORM,
        },
      ],
    });

    const baselineMgr = await api('GET', '/admin/overview/summary?refresh=true', undefined, scopedManagerId);
    expect(baselineMgr.data.trainingKpis.activeLearnersToday).toBe(0);

    await db.videoProgress.create({
      data: {
        userId: learnerInUnitAId,
        courseId,
        lessonId,
        watchTime: 30,
        completed: false,
      },
    });
    await db.assessmentAttempt.create({
      data: {
        assessmentId,
        userId: learnerInUnitAId,
        answersJson: {},
        score: 80,
        maxScore: 100,
        passed: true,
      },
    });
    const subA = await db.homeworkSubmission.create({
      data: { assignmentId, userId: learnerInUnitAId },
    });
    await db.homeworkSubmissionAttempt.create({
      data: {
        submissionId: subA.id,
        attemptNumber: 1,
        status: 'SUBMITTED',
        storageDriver: 'local',
        storageKey: 'k1',
        originalName: 'hw.pdf',
        mimeType: 'application/pdf',
        size: 100,
      },
    });

    await db.videoProgress.create({
      data: {
        userId: learnerInUnitBId,
        courseId,
        lessonId,
        watchTime: 45,
        completed: false,
      },
    });

    const afterMgr = await api('GET', '/admin/overview/summary?refresh=true', undefined, scopedManagerId);
    expect(afterMgr.data.trainingKpis.activeLearnersToday).toBe(1);

    const afterSys = await api('GET', '/admin/overview/summary?refresh=true', undefined, sysAdminId);
    expect(afterSys.data.trainingKpis.activeLearnersToday).toBe(2);
  });

  it('RPT-R12 AuditInterceptor lifecycle: logs success, DTO validation 400, service failure, and skips PermissionsGuard 403', async () => {
    const okRes = await api(
      'POST',
      '/admin/tags',
      { nameI18n: { vi: 'Thẻ R12', en: 'Tag R12', 'zh-TW': '標籤 R12' } },
      academicAuditorId,
    );
    expect(okRes.status).toBe(201);

    const dtoBadRes = await api(
      'POST',
      '/admin/tags',
      { unexpectedField: true },
      academicAuditorId,
    );
    expect(dtoBadRes.status).toBe(400);

    const forbiddenCountBefore = await db.auditLog.count({
      where: { actorId: scopedManagerId, path: '/admin/tags' },
    });
    const guard403 = await api(
      'POST',
      '/admin/tags',
      { nameI18n: { en: 'Blocked' } },
      scopedManagerId,
    );
    expect(guard403.status).toBe(403);
    const forbiddenCountAfter = await db.auditLog.count({
      where: { actorId: scopedManagerId, path: '/admin/tags' },
    });
    expect(forbiddenCountAfter).toBe(forbiddenCountBefore);

    const svcFail = await api(
      'DELETE',
      '/admin/assessments/00000000-0000-4000-8000-000000000099',
      undefined,
      sysAdminId,
    );
    expect(svcFail.status).toBe(404);

    let logs: Awaited<ReturnType<typeof db.auditLog.findMany>> = [];
    for (let attempt = 0; attempt < 20; attempt++) {
      logs = await db.auditLog.findMany({
        where: {
          OR: [
            { actorId: academicAuditorId, path: '/admin/tags' },
            {
              actorId: sysAdminId,
              path: '/admin/assessments/00000000-0000-4000-8000-000000000099',
            },
          ],
        },
        orderBy: { createdAt: 'asc' },
      });
      if (
        logs.some(
          (l) =>
            l.actorId === sysAdminId &&
            l.status === AuditStatus.FAILED &&
            l.path === '/admin/assessments/00000000-0000-4000-8000-000000000099',
        )
      ) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(
      logs.some(
        (l) =>
          l.actorId === academicAuditorId &&
          l.status === AuditStatus.SUCCESS &&
          l.auditScope === AuditScope.ACADEMIC &&
          l.organizationId === 'default-academic',
      ),
    ).toBe(true);
    expect(
      logs.some(
        (l) =>
          l.actorId === academicAuditorId &&
          l.status === AuditStatus.FAILED &&
          l.auditScope === AuditScope.ACADEMIC,
      ),
    ).toBe(true);
    expect(
      logs.some(
        (l) =>
          l.actorId === sysAdminId &&
          l.status === AuditStatus.FAILED &&
          l.path === '/admin/assessments/00000000-0000-4000-8000-000000000099',
      ),
    ).toBe(true);
  });
});
