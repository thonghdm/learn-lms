import 'reflect-metadata';
import { ActivityRetentionService } from '../src/activity-retention.service';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AuditSource, AuditStatus } from '@prisma/client';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} from '../src/auth/internal-api-key.guard';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuditService } from '../src/audit/audit.service';
import { csvCell } from '../src/organizations/training-policy';
import { AdminOverviewController } from '../src/admin/overview/admin-overview.controller';
import { ReportDataService, reportCsv } from '../src/admin/overview/report-data.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

jest.setTimeout(60000);

describe('FL-20 Administrative Reports, Audit Logs & CSV Export E2E', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let baseUrl: string;
  let jwt: JwtService;
  let auditService: AuditService;
  let internalHeaders: Record<string, string>;

  let sysAdminId: string;
  let managerAId: string;
  let managerBId: string;
  let noUnitUserId: string;
  let studentId: string;
  let inactiveMemberId: string;

  let unitAId: string;
  let unitBId: string;
  let learnerAId: string;
  let learnerBId: string;

  let courseNormalId: string;
  let courseEmptyId: string;
  let courseHwGateId: string;
  let hwAssignmentId: string;
  let assessmentId: string;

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

    fixture = createIsolatedPostgresTestDb('fl20_reports_audit');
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

    jwt = new JwtService({ secret: jwtConstants.secret });
    auditService = app.get(AuditService);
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
      data: { name: 'Private Tenant' },
    });

    const unitA = await db.orgUnit.create({
      data: {
        code: 'UNIT-A',
        nameI18n: { vi: 'Đơn vị A', 'zh-TW': '單位 A', en: 'Unit A' },
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: 'UNIT-B',
        nameI18n: { vi: 'Đơn vị B', 'zh-TW': '單位 B', en: 'Unit B' },
      },
    });
    unitAId = unitA.id;
    unitBId = unitB.id;

    const sysRole = await db.role.create({
      data: {
        code: 'fl20-sys-admin',
        nameI18n: { en: 'System Admin' },
        isSystemAdmin: true,
        level: 1,
        permissions: {},
      },
    });
    const scopedReportRole = await db.role.create({
      data: {
        code: 'fl20-scoped-manager',
        nameI18n: { en: 'Scoped Manager' },
        level: 3,
        permissions: {
          dashboard: { view: true },
          course_assignment: { view: true },
          certificate: { view: true },
          audit_log: { view: true },
        },
      },
    });

    const sysAdmin = await db.user.create({
      data: {
        username: 'fl20-sysadmin',
        email: 'fl20-sysadmin@test.invalid',
        password: 'h',
        canAccessConsole: true,
        userRoles: { create: { roleId: sysRole.id } },
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    sysAdminId = sysAdmin.id;

    const managerA = await db.user.create({
      data: {
        username: 'fl20-mgr-a',
        email: 'fl20-mgr-a@test.invalid',
        password: 'h',
        canAccessConsole: true,
        orgUnitId: unitA.id,
        userRoles: { create: { roleId: scopedReportRole.id } },
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    managerAId = managerA.id;

    const managerB = await db.user.create({
      data: {
        username: 'fl20-mgr-b',
        email: 'fl20-mgr-b@test.invalid',
        password: 'h',
        canAccessConsole: true,
        orgUnitId: unitB.id,
        userRoles: { create: { roleId: scopedReportRole.id } },
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    managerBId = managerB.id;

    await db.orgUnit.update({
      where: { id: unitA.id },
      data: { managerUserId: managerA.id },
    });
    await db.orgUnit.update({
      where: { id: unitB.id },
      data: { managerUserId: managerB.id },
    });

    const noUnitUser = await db.user.create({
      data: {
        username: 'fl20-no-unit',
        email: 'fl20-no-unit@test.invalid',
        password: 'h',
        canAccessConsole: true,
        userRoles: { create: { roleId: scopedReportRole.id } },
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    noUnitUserId = noUnitUser.id;

    const student = await db.user.create({
      data: {
        username: 'fl20-student',
        email: 'fl20-student@test.invalid',
        password: 'h',
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    studentId = student.id;

    const inactiveMember = await db.user.create({
      data: {
        username: 'fl20-inactive-mem',
        email: 'fl20-inactive-mem@test.invalid',
        password: 'h',
        canAccessConsole: true,
        userRoles: { create: { roleId: sysRole.id } },
        memberships: {
          create: { organizationId: privateOrg.id, active: true },
        },
      },
    });
    inactiveMemberId = inactiveMember.id;

    const learnerA = await db.user.create({
      data: {
        username: '=1+1',
        email: 'learner-a@test.invalid',
        employeeCode: 'EMP-A-01',
        firstName: 'Nguyễn Văn',
        lastName: 'An',
        password: 'h',
        orgUnitId: unitA.id,
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    learnerAId = learnerA.id;

    const learnerB = await db.user.create({
      data: {
        username: '  +SUM(1,2)',
        email: 'learner-b@test.invalid',
        employeeCode: 'EMP-B-01',
        firstName: '測試',
        lastName: '學員',
        password: 'h',
        orgUnitId: unitB.id,
        memberships: {
          create: { organizationId: 'default-academic', active: true },
        },
      },
    });
    learnerBId = learnerB.id;

    const courseNormal = await db.course.create({
      data: {
        title: 'Khóa học chuẩn, "Nâng cao"\nDòng 2',
        price: 0,
        authorId: sysAdmin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    courseNormalId = courseNormal.id;
    const lesson1 = await db.lesson.create({
      data: { courseId: courseNormal.id, title: 'Bài 1', order: 1 },
    });

    const courseEmpty = await db.course.create({
      data: {
        title: 'FL-06 Empty Course',
        price: 0,
        authorId: sysAdmin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    courseEmptyId = courseEmpty.id;

    const courseHwGate = await db.course.create({
      data: {
        title: 'Homework Gate Course',
        price: 0,
        authorId: sysAdmin.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        homeworkEnabled: true,
      },
    });
    courseHwGateId = courseHwGate.id;
    const hwLesson = await db.lesson.create({
      data: { courseId: courseHwGate.id, title: 'Bài HW', order: 1 },
    });
    const hw = await db.homeworkAssignment.create({
      data: {
        courseId: courseHwGate.id,
        title: 'Required HW',
        prompt: 'Submit work',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });
    hwAssignmentId = hw.id;

    await db.enrollment.createMany({
      data: [
        {
          userId: learnerA.id,
          courseId: courseNormal.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: learnerA.id,
          courseId: courseEmpty.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: learnerB.id,
          courseId: courseHwGate.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: learnerB.id,
          courseId: courseNormal.id,
          status: 'CANCELLED',
          progress: 100,
        },
      ],
    });

    await db.homeworkSubmission.create({
      data: {
        assignmentId: hw.id,
        userId: learnerB.id,
        currentStatus: 'SUBMITTED',
      },
    });

    await db.videoProgress.createMany({
      data: [
        {
          userId: learnerA.id,
          courseId: courseNormal.id,
          lessonId: lesson1.id,
          completed: true,
          watchTime: 180,
          viewCount: 3,
        },
        {
          userId: learnerB.id,
          courseId: courseHwGate.id,
          lessonId: hwLesson.id,
          completed: true,
          watchTime: 60,
          viewCount: 1,
        },
      ],
    });

    const assessment = await db.assessment.create({
      data: {
        title: '@SUM(1,2)',
        status: 'PUBLISHED',
        courseLinks: {
          create: { courseId: courseNormal.id, placement: 'POST_COURSE' },
        },
      },
    });
    assessmentId = assessment.id;
    await db.assessmentAttempt.createMany({
      data: [
        {
          assessmentId: assessment.id,
          userId: learnerA.id,
          answersJson: [],
          score: 90,
          maxScore: 100,
          passed: true,
        },
        {
          assessmentId: assessment.id,
          userId: learnerB.id,
          answersJson: [],
          score: 40,
          maxScore: 100,
          passed: false,
        },
      ],
    });

    await db.enrollmentRequest.createMany({
      data: [
        { userId: learnerA.id, courseId: courseHwGate.id, status: 'PENDING' },
        { userId: learnerB.id, courseId: courseNormal.id, status: 'PENDING' },
        { userId: learnerB.id, courseId: courseEmpty.id, status: 'PENDING' },
      ],
    });

    await db.certificate.createMany({
      data: [
        {
          organizationId: 'default-academic',
          userId: learnerA.id,
          courseId: courseNormal.id,
          courseTitle: courseNormal.title,
          approvalStatus: 'PENDING',
        },
        {
          organizationId: 'default-academic',
          userId: learnerB.id,
          courseId: courseHwGate.id,
          courseTitle: courseHwGate.title,
          approvalStatus: 'PENDING',
        },
        {
          organizationId: 'default-academic',
          userId: learnerB.id,
          courseId: courseEmpty.id,
          courseTitle: courseEmpty.title,
          approvalStatus: 'PENDING',
        },
      ],
    });
  });

  it('records positive video changes across local midnight, ignoring heartbeats', async () => {
    const video = await db.videoProgress.findFirstOrThrow({ where: { userId: learnerAId } });
    const before = new Date('2026-06-01T16:59:59Z');
    await db.$transaction(async tx => {
      for (const [seconds, increment] of [[0,1],[1,1],[2,1],[86401,0]]) {
        if (seconds === 1) await tx.user.update({ where: { id: learnerAId }, data: { orgUnitId: unitBId } });
        await tx.videoProgress.update({
          where: { id: video.id },
          data: { watchTime: { increment }, updatedAt: new Date(+before + seconds * 1000) },
        });
      }
      const rows = await tx.$queryRaw<{ day: string; unit: string }[]>`
        SELECT "businessDay"::text AS day, "orgUnitId" AS unit FROM "DailyLearningActivity"
        WHERE "userId" = ${video.userId} AND category = 'VideoProgress'
        AND "businessDay" BETWEEN '2026-06-01' AND '2026-06-03' ORDER BY 1`;
      expect(rows.map(row => row.day)).toEqual(['2026-06-01','2026-06-02']);
      expect(rows.map(row => row.unit)).toEqual([unitAId, unitBId]);
      throw new Error('rollback fixture');
    }).catch(error => { if (error.message !== 'rollback fixture') throw error; });
  });

  it('rolls back the source and daily record together and preserves source history during retention', async () => {
    const submittedAt = new Date('2025-05-05T06:00:00Z');
    const attempt = { assessmentId, userId: learnerAId, submittedAt, answersJson: [], score: 1, maxScore: 1, passed: true };
    const where = { userId: learnerAId, category: 'AssessmentAttempt', occurredAt: submittedAt };
    await expect(db.$transaction(async tx => {
      await tx.assessmentAttempt.createMany({ data: [attempt, attempt] });
      expect(await tx.dailyLearningActivity.count({ where })).toBe(1);
      throw new Error('cancel test write');
    })).rejects.toThrow('cancel test write');
    expect(await db.dailyLearningActivity.count({ where })).toBe(0);
    expect(await db.assessmentAttempt.count({ where: { submittedAt } })).toBe(0);
    const [{ cutoff }] = await db.$queryRaw<{ cutoff: Date }[]>`
      SELECT ((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '24 months')::date AS cutoff`;
    const sources = await db.assessmentAttempt.count();
    const ids = ['retention-old', 'retention-boundary'];
    try {
      await db.dailyLearningActivity.createMany({
        data: ids.map((id, index) => ({
          id, userId: learnerAId, organizationId: 'default-academic', category: 'legacy',
          businessDay: new Date(+cutoff - (1 - index) * 86400000), occurredAt: cutoff,
        })),
      });
      await app.get(ActivityRetentionService).purge();
      const rows = await db.dailyLearningActivity.findMany({ where: { id: { in: ids } } });
      expect(rows.map(row => row.id)).toEqual(['retention-boundary']);
      expect(await db.assessmentAttempt.count()).toBe(sources);
    } finally {
      await db.dailyLearningActivity.deleteMany({ where: { id: { in: ids } } });
    }
  });

  it('serves internal readiness', async () => {
    const res = await fetch(baseUrl + '/ready', { headers: internalHeaders });
    expect(res.status).toBe(200);
  });

  it('rejects a finished export if the manager lost scope while it was prepared', async () => {
    const reports = app.get(ReportDataService);
    const original = reports.report.bind(reports);
    const spy = jest.spyOn(reports, 'report').mockImplementationOnce(async (...args) => {
      const csv = await original(...args);
      await db.orgUnit.update({ where: { id: unitAId }, data: { managerUserId: null } });
      return csv;
    });
    try {
      await expect(app.get(AdminOverviewController).progressCsv(
        { user: { id: managerAId } }, { page: 1, pageSize: 10 },
      )).rejects.toMatchObject({ status: 403 });
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
      await db.orgUnit.update({ where: { id: unitAId }, data: { managerUserId: managerAId } });
    }
  });

  it('counts historical unit activity once and excludes unknown units and inactive accounts from manager totals', async () => {
    const count = async (actor: string) => {
      const response = await api('GET', '/admin/overview/summary?days=7&refresh=true', undefined, actor);
      expect(response.status).toBe(200);
      expect(response.data.activityCoverage.legacy).toBe('PARTIAL_UNKNOWN_UNIT');
      return response.data.activeUsersChart.day.at(-1).count;
    };
    const initial = await count(managerAId);
    const global = await count(sysAdminId);
    expect(initial).toBe(1);
    try {
      await db.user.update({ where: { id: learnerAId }, data: { orgUnitId: unitBId } });
      expect(await count(managerAId)).toBe(initial);
      await db.user.update({ where: { id: learnerAId }, data: { active: false } });
      expect(await count(managerAId)).toBe(0);
      await db.dailyLearningActivity.create({ data: {
        id: 'unknown-unit', category: 'legacy', userId: managerAId,
        businessDay: new Date(), occurredAt: new Date(), organizationId: 'default-academic',
      } });
      expect(await count(managerAId)).toBe(0);
      expect(await count(sysAdminId)).toBe(global);
    } finally {
      await db.dailyLearningActivity.deleteMany({ where: { id: 'unknown-unit' } });
      await db.user.update({ where: { id: learnerAId }, data: { active: true, orgUnitId: unitAId } });
      await count(managerAId);
      await count(sysAdminId);
    }
  });

  it('keeps repeat-view CSV on the snapshot taken before a concurrent update', async () => {
    const video = await db.videoProgress.findFirstOrThrow({ where: { userId: learnerAId } });
    const snapshot = db.$extends({ query: { videoProgress: {
      async count({ args, query }) {
        const count = await query(args);
        await db.videoProgress.update({ where: { id: video.id }, data: { viewCount: 1 } });
        return count;
      },
    } } });
    const reports = Object.create(app.get(ReportDataService));
    reports.db = snapshot;
    try {
      const csv = await reports.report('repeat-views', { page: 1, pageSize: 10, minViews: 2 }, true);
      expect((await db.videoProgress.findUniqueOrThrow({ where: { id: video.id } })).viewCount).toBe(1);
      expect(csv).toContain(video.id);
    } finally {
      await db.videoProgress.update({ where: { id: video.id }, data: { viewCount: video.viewCount } });
    }
  });

  afterAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = prevEnv.TRAINING_WORKER_ENABLED;
    process.env.EMAIL_ENABLED = prevEnv.EMAIL_ENABLED;
    await app?.close();
    await fixture?.cleanup();
  });

  it('enforces auth, AcademicAccess, and non-empty OrgUnit scope on all reports and CSVs', async () => {
    const endpoints = [
      '/admin/overview/summary',
      '/admin/overview/reports/progress',
      '/admin/overview/reports/progress/export.csv',
      '/admin/overview/reports/assessments',
      '/admin/overview/reports/assessments/export.csv',
      '/admin/overview/reports/units',
      '/admin/overview/reports/units/export.csv',
      '/admin/overview/reports/repeat-views',
      '/admin/overview/reports/repeat-views/export.csv',
      '/admin/overview/reports/satisfaction',
      '/admin/overview/reports/satisfaction/export.csv',
      '/admin/audit-logs',
      '/admin/audit-logs/export.csv',
    ];

    for (const path of endpoints) {
      expect((await api('GET', path, undefined, null)).status).toBe(401);
      expect((await api('GET', path, undefined, studentId)).status).toBe(403);
      expect((await api('GET', path, undefined, inactiveMemberId)).status).toBe(
        403,
      );
    }

    for (const path of endpoints.filter((p) => p.includes('/reports/'))) {
      expect((await api('GET', path, undefined, noUnitUserId)).status).toBe(
        403,
      );
    }
  });

  it('isolates cross-OrgUnit data across all 5 reports and CSV exports', async () => {
    const progressA = await api(
      'GET',
      '/admin/overview/reports/progress',
      undefined,
      managerAId,
    );
    expect(progressA.status).toBe(200);
    expect(
      progressA.data.items.every((r: any) => r.userId === learnerAId),
    ).toBe(true);

    expect(
      (
        await api(
          'GET',
          `/admin/overview/reports/progress?orgUnitId=${unitBId}`,
          undefined,
          managerAId,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await api(
          'GET',
          `/admin/overview/reports/progress/export.csv?orgUnitId=${unitBId}`,
          undefined,
          managerAId,
        )
      ).status,
    ).toBe(403);

    const progressCsvA = await api(
      'GET',
      '/admin/overview/reports/progress/export.csv',
      undefined,
      managerAId,
    );
    expect(progressCsvA.status).toBe(200);
    expect(progressCsvA.headers.get('cache-control')).toBe('private, no-store');
    expect(progressCsvA.text).toContain('EMP-A-01');
    expect(progressCsvA.text).not.toContain('EMP-B-01');

    const unitsA = await api(
      'GET',
      '/admin/overview/reports/units',
      undefined,
      managerAId,
    );
    expect(unitsA.status).toBe(200);
    expect(unitsA.data.items.map((i: any) => i.unitId)).toEqual([unitAId]);

    const repeatA = await api(
      'GET',
      '/admin/overview/reports/repeat-views',
      undefined,
      managerAId,
    );
    expect(repeatA.status).toBe(200);
    expect(repeatA.data.items.length).toBe(1);
    expect(repeatA.data.items[0].userId).toBe(learnerAId);

    const assessB = await api(
      'GET',
      '/admin/overview/reports/assessments',
      undefined,
      managerBId,
    );
    expect(assessB.status).toBe(200);
    expect(assessB.data.items.length).toBe(1);
    expect(assessB.data.items[0].userId).toBe(learnerBId);
  });

  it('prevents shared-cache leakage across OrgUnit scopes on /admin/overview/summary (FL-03)', async () => {
    const sumA1 = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      managerAId,
    );
    expect(sumA1.status).toBe(200);
    expect(sumA1.headers.get('cache-control')).toBe('private, no-store');
    expect(sumA1.data.actionAlerts.pendingEnrollments).toBe(1);
    expect(sumA1.data.actionAlerts.pendingCertificates).toBe(1);
    expect(sumA1.data.trainingKpis.totalAttempts).toBe(1);

    const sumB1 = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      managerBId,
    );
    expect(sumB1.status).toBe(200);
    expect(sumB1.data.actionAlerts.pendingEnrollments).toBe(2);
    expect(sumB1.data.actionAlerts.pendingCertificates).toBe(2);
    expect(sumB1.data.trainingKpis.totalAttempts).toBe(1);
    expect(sumB1.data.trainingKpis.passedAttempts).toBe(0);

    const sumNoUnit = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      noUnitUserId,
    );
    expect(sumNoUnit.status).toBe(200);
    expect(sumNoUnit.data.actionAlerts.pendingEnrollments).toBe(0);
    expect(sumNoUnit.data.actionAlerts.pendingCertificates).toBe(0);
    expect(sumNoUnit.data.trainingKpis.totalAttempts).toBe(0);

    const sumB2 = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      managerBId,
    );
    expect(sumB2.data.actionAlerts.pendingEnrollments).toBe(2);
    expect(sumB2.data.actionAlerts.pendingCertificates).toBe(2);
    const sumA2 = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      managerAId,
    );
    expect(sumA2.data.actionAlerts.pendingEnrollments).toBe(1);
    expect(sumA2.data.actionAlerts.pendingCertificates).toBe(1);
  });

  it('excludes 0-lesson courses and incomplete homework gates from KPIs & progress reports (FL-06)', async () => {
    const sumBefore = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      sysAdminId,
    );
    expect(sumBefore.status).toBe(200);
    expect(sumBefore.data.trainingKpis.totalEnrollments).toBe(3);
    expect(sumBefore.data.trainingKpis.completedEnrollments).toBe(1);
    expect(sumBefore.data.trainingKpis.completionRate).toBe(33.3);

    const progressBefore = await api(
      'GET',
      '/admin/overview/reports/progress',
      undefined,
      sysAdminId,
    );
    expect(progressBefore.status).toBe(200);
    expect(progressBefore.data.summary.total).toBe(3);
    expect(progressBefore.data.summary.completed).toBe(1);

    const emptyCourseRow = progressBefore.data.items.find(
      (r: any) => r.courseId === courseEmptyId,
    );
    expect(emptyCourseRow.status).toBe('IN_PROGRESS');

    const hwGateRow = progressBefore.data.items.find(
      (r: any) => r.courseId === courseHwGateId,
    );
    expect(hwGateRow.status).toBe('IN_PROGRESS');

    await db.homeworkSubmission.updateMany({
      where: { assignmentId: hwAssignmentId, userId: learnerBId },
      data: { currentStatus: 'APPROVED' },
    });

    const sumAfter = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      sysAdminId,
    );
    expect(sumAfter.data.trainingKpis.completedEnrollments).toBe(2);
    expect(sumAfter.data.trainingKpis.completionRate).toBe(66.7);
  });

  it('sanitizes CSV formula injection while preserving numbers, quotes, newlines and multilingual text', () => {
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('+1+1')).toBe('"\'+1+1"');
    expect(csvCell('-1+1')).toBe('"\'-1+1"');
    expect(csvCell('@SUM(1,2)')).toBe('"\'@SUM(1,2)"');
    expect(csvCell('  =1+1')).toBe('"\'  =1+1"');
    expect(csvCell('\t=1+1')).toBe('"\'\t=1+1"');
    expect(csvCell('\u0000=1+1')).toBe('"\'\u0000=1+1"');
    expect(csvCell(-25)).toBe('"-25"');
    expect(csvCell('Tiếng Việt, "繁體中文"\nDòng 2')).toBe(
      '"Tiếng Việt, ""繁體中文""\nDòng 2"',
    );
    expect(csvCell(null)).toBe('""');

    const emptyCsv = reportCsv([], ['colA', 'colB']);
    expect(emptyCsv).toBe('\ufeff"colA","colB"');
  });

  it('maps SITESETTINGS.RESET_DEFAULTS, sanitizes audit metadata/errors, enforces deterministic pagination and validates queries', async () => {
    const settingsRes = await api(
      'GET',
      '/admin/settings',
      undefined,
      sysAdminId,
    );
    expect(settingsRes.status).toBe(200);
    const resetRes = await api(
      'POST',
      '/admin/settings/reset-defaults',
      { expectedUpdatedAt: settingsRes.data.updatedAt },
      sysAdminId,
    );
    expect(resetRes.status).toBe(201);

    await auditService.record({
      actorId: sysAdminId,
      actorEmail: 'fl20-sysadmin@test.invalid',
      action: 'SECURITY.TEST',
      resourceType: 'Config',
      status: AuditStatus.FAILED,
      errorMessage: 'Auth failed Bearer secretToken123 password=mySecretPass',
      metadataJson: {
        password: 'rawPassword',
        nested: {
          smtpPass: 'smtp-secret',
          tokens: ['tok-2'],
          items: [{ accessToken: 'tok-1', safe: 'ok' }],
        },
      },
    });

    const tiedAt = new Date('2026-12-16T00:00:00.000Z');
    await db.auditLog.createMany({
      data: [
        {
          id: '00000000-0000-0000-0000-000000000001',
          action: 'TIE.TEST',
          resourceType: 'Test',
          source: AuditSource.SYSTEM,
          createdAt: tiedAt,
        },
        {
          id: '00000000-0000-0000-0000-000000000002',
          action: 'TIE.TEST',
          resourceType: 'Test',
          source: AuditSource.SYSTEM,
          createdAt: tiedAt,
        },
      ],
    });

    await new Promise((resolve) => setTimeout(resolve, 150));

    const listRes = await api(
      'GET',
      '/admin/audit-logs?page=1&pageSize=20',
      undefined,
      sysAdminId,
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get('cache-control')).toBe('private, no-store');

    const resetLog = listRes.data.items.find(
      (r: any) => r.action === 'SITESETTINGS.RESET_DEFAULTS',
    );
    expect(resetLog).toBeTruthy();
    expect(resetLog.status).toBe('SUCCESS');

    const secLog = listRes.data.items.find(
      (r: any) => r.action === 'SECURITY.TEST',
    );
    expect(secLog.errorMessage).not.toContain('secretToken123');
    expect(secLog.errorMessage).not.toContain('mySecretPass');
    const secDb = await db.auditLog.findFirstOrThrow({
      where: { action: 'SECURITY.TEST' },
    });
    const meta = secDb.metadataJson as any;
    expect(meta.password).toBe('[REDACTED]');
    expect(meta.nested.smtpPass).toBe('[REDACTED]');
    expect(meta.nested.tokens).toBe('[REDACTED]');
    expect(meta.nested.items[0].accessToken).toBe('[REDACTED]');
    expect(meta.nested.items[0].safe).toBe('ok');

    const tieP1 = await api(
      'GET',
      '/admin/audit-logs?action=TIE.TEST&page=1&pageSize=1',
      undefined,
      sysAdminId,
    );
    const tieP2 = await api(
      'GET',
      '/admin/audit-logs?action=TIE.TEST&page=2&pageSize=1',
      undefined,
      sysAdminId,
    );
    expect(tieP1.data.items[0].id).toBe(
      '00000000-0000-0000-0000-000000000002',
    );
    expect(tieP2.data.items[0].id).toBe(
      '00000000-0000-0000-0000-000000000001',
    );

    const auditCsv = await api(
      'GET',
      '/admin/audit-logs/export.csv?action=TIE.TEST',
      undefined,
      sysAdminId,
    );
    expect(auditCsv.status).toBe(200);
    expect(auditCsv.text.startsWith('\ufeff')).toBe(true);
    expect(auditCsv.text).toContain('\r\n');

    expect(
      (
        await api(
          'GET',
          '/admin/audit-logs?startDate=2026-12-16&endDate=2026-12-10',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/audit-logs?page=0',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/audit-logs?pageSize=5000',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          `/admin/audit-logs?search=${'a'.repeat(201)}`,
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/assessments?status=BOGUS',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          `/admin/overview/reports/assessments?assessmentId=${assessmentId}`,
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(200);
  });
});
