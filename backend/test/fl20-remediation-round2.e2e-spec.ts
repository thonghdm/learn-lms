import 'reflect-metadata';
import {
  BadRequestException,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { ReportQueryDto } from '../src/admin/overview/overview.dto';
import {
  filterValue,
  ReportDataService,
} from '../src/admin/overview/report-data.service';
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
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

jest.setTimeout(120000);

describe('FL-20 Round 2 Remediation E2E', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: PrismaService;
  let app: INestApplication;
  let baseUrl: string;
  let jwt: JwtService;
  let internalHeaders: Record<string, string>;

  let sysAdminId: string;
  let mgrParentId: string;
  let mgrChild1Id: string;
  let mgrChild2Id: string;
  let mgrOverlapId: string;
  let noUnitUserId: string;
  let nonAcademicId: string;

  let unitPId: string;
  let unitC1Id: string;
  let unitC2Id: string;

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
      text && contentType.includes('application/json')
        ? JSON.parse(text)
        : null;
    return { status: response.status, text, data, headers: response.headers };
  }

  beforeAll(async () => {
    prevEnv.TRAINING_WORKER_ENABLED = process.env.TRAINING_WORKER_ENABLED;
    prevEnv.EMAIL_ENABLED = process.env.EMAIL_ENABLED;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';

    fixture = createIsolatedPostgresTestDb('fl20_round2');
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
      data: { name: 'Private Tenant R2' },
    });

    const unitP = await db.orgUnit.create({
      data: {
        code: 'R2-P',
        nameI18n: { vi: 'Đơn vị Cha', 'zh-TW': '父單位', en: 'Parent Unit' },
      },
    });
    const unitC1 = await db.orgUnit.create({
      data: {
        code: 'R2-C1',
        parentId: unitP.id,
        nameI18n: {
          vi: 'Đơn vị Con 1',
          'zh-TW': '子單位 1',
          en: 'Child Unit 1',
        },
      },
    });
    const unitC2 = await db.orgUnit.create({
      data: {
        code: 'R2-C2',
        parentId: unitP.id,
        nameI18n: {
          vi: 'Đơn vị Con 2',
          'zh-TW': '子單位 2',
          en: 'Child Unit 2',
        },
      },
    });
    unitPId = unitP.id;
    unitC1Id = unitC1.id;
    unitC2Id = unitC2.id;

    const sysRole = await db.role.create({
      data: {
        code: 'r2-sys-admin',
        nameI18n: { en: 'System Admin' },
        isSystemAdmin: true,
        level: 1,
        permissions: {},
      },
    });
    const mgrRole = await db.role.create({
      data: {
        code: 'r2-manager',
        nameI18n: { en: 'Manager' },
        level: 3,
        permissions: {
          dashboard: { view: true },
          course_assignment: { view: true },
          certificate: { view: true },
          audit_log: { view: true },
        },
      },
    });

    const mkUser = async (
      username: string,
      opts: {
        orgUnitId?: string;
        roleId?: string;
        canAccessConsole?: boolean;
        academic?: boolean;
        orgId?: string;
        employeeCode?: string;
      } = {},
    ) => {
      const u = await db.user.create({
        data: {
          username,
          email: `${username}@r2.invalid`,
          employeeCode: opts.employeeCode ?? username.toUpperCase(),
          password: 'h',
          canAccessConsole: opts.canAccessConsole ?? false,
          orgUnitId: opts.orgUnitId ?? null,
          ...(opts.roleId
            ? { userRoles: { create: { roleId: opts.roleId } } }
            : {}),
          memberships: {
            create: {
              organizationId: opts.orgId ?? 'default-academic',
              active: opts.academic ?? true,
            },
          },
        },
      });
      return u.id;
    };

    sysAdminId = await mkUser('r2-sysadmin', {
      roleId: sysRole.id,
      canAccessConsole: true,
    });
    mgrParentId = await mkUser('r2-mgr-p', {
      roleId: mgrRole.id,
      canAccessConsole: true,
      orgUnitId: unitPId,
    });
    mgrChild1Id = await mkUser('r2-mgr-c1', {
      roleId: mgrRole.id,
      canAccessConsole: true,
      orgUnitId: unitC1Id,
    });
    mgrChild2Id = await mkUser('r2-mgr-c2', {
      roleId: mgrRole.id,
      canAccessConsole: true,
      orgUnitId: unitC2Id,
    });
    mgrOverlapId = await mkUser('r2-mgr-overlap', {
      roleId: mgrRole.id,
      canAccessConsole: true,
    });
    noUnitUserId = await mkUser('r2-nounit', {
      roleId: mgrRole.id,
      canAccessConsole: true,
    });
    nonAcademicId = await mkUser('r2-non-acad', {
      roleId: sysRole.id,
      canAccessConsole: true,
      orgId: privateOrg.id,
    });

    await db.orgUnit.update({
      where: { id: unitPId },
      data: { managerUserId: mgrParentId },
    });
    await db.orgUnit.update({
      where: { id: unitC1Id },
      data: { managerUserId: mgrChild1Id },
    });
    await db.orgUnit.update({
      where: { id: unitC2Id },
      data: { managerUserId: mgrChild2Id },
    });

    const unitOverlapChild = await db.orgUnit.create({
      data: {
        code: 'R2-OV-C',
        parentId: unitC1Id,
        managerUserId: mgrOverlapId,
        nameI18n: { vi: 'Nhánh trùng', en: 'Overlap Child' },
      },
    });
    const unitOverlapParent = await db.orgUnit.create({
      data: {
        code: 'R2-OV-P',
        managerUserId: mgrOverlapId,
        nameI18n: { vi: 'Nhánh gốc trùng', en: 'Overlap Parent' },
      },
    });
    await db.orgUnit.update({
      where: { id: unitOverlapChild.id },
      data: { parentId: unitOverlapParent.id },
    });
  });

  afterAll(async () => {
    process.env.TRAINING_WORKER_ENABLED = prevEnv.TRAINING_WORKER_ENABLED;
    process.env.EMAIL_ENABLED = prevEnv.EMAIL_ENABLED;
    await app?.close();
    await fixture?.cleanup();
  });

  it('RPT-R01 & RPT-R02: enforces canonical completion matrix and scoped dashboard cache isolation', async () => {
    const cTwoLessons = await db.course.create({
      data: {
        title: 'R2 Two Lessons, "Special"\nLine2',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const l1 = await db.lesson.create({
      data: { courseId: cTwoLessons.id, title: 'L1', order: 1 },
    });
    const l2 = await db.lesson.create({
      data: { courseId: cTwoLessons.id, title: 'L2', order: 2 },
    });

    const cZeroLessons = await db.course.create({
      data: {
        title: 'R2 Zero Lessons',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });

    const cHwGate = await db.course.create({
      data: {
        title: 'R2 HW Gate',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
        homeworkEnabled: true,
      },
    });
    const hwLesson = await db.lesson.create({
      data: { courseId: cHwGate.id, title: 'HW L1', order: 1 },
    });
    const hwReq = await db.homeworkAssignment.create({
      data: {
        courseId: cHwGate.id,
        title: 'Req HW',
        prompt: 'p',
        status: 'PUBLISHED',
        requiredForCompletion: true,
      },
    });

    const cQuizGate = await db.course.create({
      data: {
        title: 'R2 Quiz Gate',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const quizLesson = await db.lesson.create({
      data: { courseId: cQuizGate.id, title: 'Quiz L1', order: 1 },
    });
    const reqQuiz = await db.assessment.create({
      data: {
        title: 'Req Quiz',
        status: 'PUBLISHED',
        courseLinks: {
          create: {
            courseId: cQuizGate.id,
            placement: 'POST_COURSE',
            requiredForCompletion: true,
          },
        },
      },
    });
    const optQuiz = await db.assessment.create({
      data: {
        title: 'Opt Quiz',
        status: 'PUBLISHED',
        courseLinks: {
          create: {
            courseId: cTwoLessons.id,
            placement: 'POST_COURSE',
            requiredForCompletion: false,
          },
        },
      },
    });

    const mkLearner = async (name: string, unitId: string, code: string) => {
      const u = await db.user.create({
        data: {
          username: name,
          email: `${name}@r2.invalid`,
          employeeCode: code,
          password: 'h',
          orgUnitId: unitId,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      return u.id;
    };

    const uC1A = await mkLearner('r2-c1-a', unitC1Id, 'EMP-C1-A');
    const uC1B = await mkLearner('r2-c1-b', unitC1Id, 'EMP-C1-B');
    const uC2A = await mkLearner('r2-c2-a', unitC2Id, 'EMP-C2-A');
    const uC2B = await mkLearner('r2-c2-b', unitC2Id, 'EMP-C2-B');

    await db.enrollment.createMany({
      data: [
        {
          userId: uC1A,
          courseId: cTwoLessons.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: uC1B,
          courseId: cTwoLessons.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: uC1A,
          courseId: cZeroLessons.id,
          status: 'ACTIVE',
          progress: 100,
        },
        { userId: uC1B, courseId: cHwGate.id, status: 'ACTIVE', progress: 100 },
        { userId: uC1A, courseId: cHwGate.id, status: 'ACTIVE', progress: 100 },
        {
          userId: uC2A,
          courseId: cTwoLessons.id,
          status: 'ACTIVE',
          progress: 0,
        },
        { userId: uC2B, courseId: cHwGate.id, status: 'ACTIVE', progress: 100 },
        {
          userId: uC2A,
          courseId: cQuizGate.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: uC2B,
          courseId: cQuizGate.id,
          status: 'ACTIVE',
          progress: 100,
        },
        {
          userId: uC2B,
          courseId: cTwoLessons.id,
          status: 'CANCELLED',
          progress: 100,
        },
      ],
    });

    await db.videoProgress.createMany({
      data: [
        {
          userId: uC1A,
          courseId: cTwoLessons.id,
          lessonId: l1.id,
          completed: true,
          watchTime: 30,
          viewCount: 2,
        },
        {
          userId: uC1B,
          courseId: cHwGate.id,
          lessonId: hwLesson.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2A,
          courseId: cTwoLessons.id,
          lessonId: l1.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2A,
          courseId: cTwoLessons.id,
          lessonId: l2.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2A,
          courseId: cQuizGate.id,
          lessonId: quizLesson.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2B,
          courseId: cQuizGate.id,
          lessonId: quizLesson.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2B,
          courseId: cTwoLessons.id,
          lessonId: l1.id,
          completed: true,
          watchTime: 30,
        },
        {
          userId: uC2B,
          courseId: cTwoLessons.id,
          lessonId: l2.id,
          completed: true,
          watchTime: 30,
        },
      ],
    });

    await db.homeworkSubmission.createMany({
      data: [
        { assignmentId: hwReq.id, userId: uC1B, currentStatus: 'SUBMITTED' },
        { assignmentId: hwReq.id, userId: uC1A, currentStatus: 'FAILED' },
        { assignmentId: hwReq.id, userId: uC2B, currentStatus: 'APPROVED' },
      ],
    });

    await db.assessmentAttempt.createMany({
      data: [
        {
          assessmentId: optQuiz.id,
          userId: uC2A,
          answersJson: [],
          score: 10,
          maxScore: 100,
          passed: false,
        },
        {
          assessmentId: reqQuiz.id,
          userId: uC2A,
          answersJson: [],
          score: 30,
          maxScore: 100,
          passed: false,
        },
        {
          assessmentId: reqQuiz.id,
          userId: uC2B,
          answersJson: [],
          score: 90,
          maxScore: 100,
          passed: true,
        },
      ],
    });

    await db.enrollmentRequest.createMany({
      data: [
        { userId: uC1A, courseId: cQuizGate.id, status: 'PENDING' },
        { userId: uC2A, courseId: cHwGate.id, status: 'PENDING' },
      ],
    });

    const sumC1First = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      mgrChild1Id,
    );
    const sumC2AfterC1 = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      mgrChild2Id,
    );
    const sumC1AfterC2 = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      mgrChild1Id,
    );
    const sumParent = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      mgrParentId,
    );
    const sumSys = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      sysAdminId,
    );
    const sumNoUnit = await api(
      'GET',
      '/admin/overview/summary?days=7',
      undefined,
      noUnitUserId,
    );

    expect(sumC1First.status).toBe(200);
    expect(sumC1First.data.trainingKpis.totalEnrollments).toBe(5);
    expect(sumC1First.data.trainingKpis.completedEnrollments).toBe(0);
    expect(sumC1First.data.trainingKpis.completionRate).toBe(0);
    expect(sumC1First.data.actionAlerts.pendingEnrollments).toBe(1);
    expect(sumC1First.data.aiTokens.quotaPoints).toBe(0);
    expect(sumC1First.data.mediaStorage.limitBytes).toBe(0);
    expect(sumC1First.data.security.writeEvents7d).toBe(0);

    expect(sumC2AfterC1.data.trainingKpis.totalEnrollments).toBe(4);
    expect(sumC2AfterC1.data.trainingKpis.completedEnrollments).toBe(2);
    expect(sumC2AfterC1.data.trainingKpis.completionRate).toBe(50);
    expect(sumC2AfterC1.data.actionAlerts.pendingEnrollments).toBe(1);
    expect(
      sumC2AfterC1.data.trainingKpis.topUnits.map((u: any) => u.id),
    ).toEqual([unitC2Id]);

    expect(sumC1AfterC2.data.trainingKpis.totalEnrollments).toBe(5);
    expect(sumC1AfterC2.data.trainingKpis.completedEnrollments).toBe(0);

    expect(sumParent.data.trainingKpis.totalEnrollments).toBe(9);
    expect(sumParent.data.trainingKpis.completedEnrollments).toBe(2);
    expect(sumParent.data.actionAlerts.pendingEnrollments).toBe(2);

    expect(sumSys.data.trainingKpis.totalEnrollments).toBe(9);
    expect(sumSys.data.trainingKpis.completedEnrollments).toBe(2);
    expect(sumSys.data.aiTokens.quotaPoints).toBe(10000);
    expect(sumSys.data.mediaStorage.limitBytes).toBe(5 * 1024 ** 3);

    expect(sumNoUnit.data.trainingKpis.totalEnrollments).toBe(0);
    expect(sumNoUnit.data.trainingKpis.completedEnrollments).toBe(0);
    expect(sumNoUnit.data.orgSnapshot.totals.totalUsers).toBe(0);
    expect(
      (await api('GET', '/admin/overview/summary', undefined, nonAcademicId))
        .status,
    ).toBe(403);

    const progSys = await api(
      'GET',
      '/admin/overview/reports/progress?pageSize=50',
      undefined,
      sysAdminId,
    );
    expect(progSys.status).toBe(200);
    expect(progSys.data.summary.total).toBe(9);
    expect(progSys.data.summary.completed).toBe(2);

    const unitsSys = await api(
      'GET',
      '/admin/overview/reports/units',
      undefined,
      sysAdminId,
    );
    expect(unitsSys.status).toBe(200);
    expect(unitsSys.data.summary.totalEnrollments).toBe(9);
    expect(unitsSys.data.summary.completedEnrollments).toBe(2);

    const progCsv = await api(
      'GET',
      '/admin/overview/reports/progress/export.csv',
      undefined,
      sysAdminId,
    );
    expect(progCsv.status).toBe(200);
    expect(progCsv.text.startsWith('\ufeff')).toBe(true);
    expect(progCsv.headers.get('content-disposition')).toBe(
      'attachment; filename="progress.csv"',
    );

    const unitCsv = await api(
      'GET',
      '/admin/overview/reports/units/export.csv',
      undefined,
      mgrParentId,
    );
    expect(unitCsv.status).toBe(200);
    expect(unitCsv.text.startsWith('\ufeff')).toBe(true);
    expect(unitCsv.headers.get('content-disposition')).toBe(
      'attachment; filename="units.csv"',
    );

    const overlapSum = await api(
      'GET',
      '/admin/overview/summary?days=7&refresh=true',
      undefined,
      mgrOverlapId,
    );
    expect(overlapSum.status).toBe(200);
    expect(overlapSum.data.trainingKpis.totalEnrollments).toBe(0);
  });

  it('RPT-R03 & RPT-R09: sanitizes historical audit logs on read and enforces strict Asia/Ho_Chi_Minh calendar boundaries', async () => {
    await db.auditLog.createMany({
      data: [
        {
          action: 'HISTORICAL.LEAK',
          resourceType: 'Config',
          source: AuditSource.SYSTEM,
          status: AuditStatus.FAILED,
          errorMessage:
            'Failed with Bearer rawSecretToken999 password=plainSecret',
          metadataJson: {
            password: 'oldRawPassword',
            token: 'oldRawToken',
            safe: 'visible',
          },
          createdAt: new Date('2026-12-15T16:59:59.999Z'),
        },
        {
          action: 'MIDNIGHT.BOUNDARY',
          resourceType: 'Course',
          resourceName: 'Midnight Course',
          source: AuditSource.HTTP,
          status: AuditStatus.SUCCESS,
          createdAt: new Date('2026-12-15T17:00:00.000Z'),
        },
      ],
    });

    const hist = await api(
      'GET',
      '/admin/audit-logs?action=HISTORICAL.LEAK',
      undefined,
      sysAdminId,
    );
    expect(hist.status).toBe(200);
    expect(hist.data.items.length).toBe(1);
    expect(hist.data.items[0].errorMessage).not.toContain('rawSecretToken999');
    expect(hist.data.items[0].errorMessage).not.toContain('plainSecret');
    expect(JSON.stringify(hist.data.items[0].metadataJson)).not.toContain(
      'oldRawPassword',
    );
    expect(hist.data.items[0].metadataJson.token).toBe('[REDACTED]');
    expect(hist.data.items[0].metadataJson.safe).toBe('visible');

    const histCsv = await api(
      'GET',
      '/admin/audit-logs/export.csv?action=HISTORICAL.LEAK',
      undefined,
      sysAdminId,
    );
    expect(histCsv.status).toBe(200);
    expect(histCsv.text).not.toContain('rawSecretToken999');
    expect(histCsv.text).not.toContain('plainSecret');

    const dec16 = await api(
      'GET',
      '/admin/audit-logs?startDate=2026-12-16&endDate=2026-12-16&action=MIDNIGHT.BOUNDARY',
      undefined,
      sysAdminId,
    );
    expect(dec16.status).toBe(200);
    expect(dec16.data.items.length).toBe(1);
    expect(dec16.data.items[0].createdAt).toBe('2026-12-15T17:00:00.000Z');

    const dec16Hist = await api(
      'GET',
      '/admin/audit-logs?startDate=2026-12-16&endDate=2026-12-16&action=HISTORICAL.LEAK',
      undefined,
      sysAdminId,
    );
    expect(dec16Hist.status).toBe(200);
    expect(dec16Hist.data.items.length).toBe(0);

    expect(
      (
        await api(
          'GET',
          '/admin/audit-logs?startDate=2026-02-31',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
  });

  it('RPT-R04 & RPT-R07: enforces satisfaction anonymity thresholds, >10k completeness/413, and report-specific validation', async () => {
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/progress?status=PASS',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/progress/export.csv?status=PASS',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/assessments?status=COMPLETED',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/assessments/export.csv?status=COMPLETED',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/units?status=COMPLETED',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/repeat-views?mode=chapter',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await api(
          'GET',
          '/admin/overview/reports/satisfaction?minViews=2',
          undefined,
          sysAdminId,
        )
      ).status,
    ).toBe(400);

    const emptySat = await api(
      'GET',
      '/admin/overview/reports/satisfaction',
      undefined,
      sysAdminId,
    );
    expect(emptySat.status).toBe(200);
    expect(emptySat.data.pagination.total).toBe(0);
    expect(emptySat.data.summary).toEqual({
      averageRating: 0,
      npsScore: 0,
      totalResponses: 0,
    });
    const emptySatCsv = await api(
      'GET',
      '/admin/overview/reports/satisfaction/export.csv',
      undefined,
      sysAdminId,
    );
    expect(emptySatCsv.status).toBe(200);
    expect(emptySatCsv.text.startsWith('\ufeff')).toBe(true);

    const cSat1 = await db.course.create({
      data: {
        title: 'Sat Course 1',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
      },
    });
    const cSat2 = await db.course.create({
      data: {
        title: 'Sat Course 2',
        price: 0,
        authorId: sysAdminId,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
      },
    });
    const tmpl1 = await db.surveyTemplate.create({
      data: { nameI18n: { en: 'T1' }, status: 'ACTIVE', questionsJson: [] },
    });
    const tmpl2 = await db.surveyTemplate.create({
      data: { nameI18n: { en: 'T2' }, status: 'ACTIVE', questionsJson: [] },
    });

    const satUsers = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        db.user.create({
          data: {
            username: `sat-u-${i}`,
            email: `sat-u-${i}@r2.invalid`,
            password: 'h',
            orgUnitId: unitC1Id,
            memberships: {
              create: { organizationId: 'default-academic', active: true },
            },
          },
        }),
      ),
    );

    for (let i = 0; i < 4; i++) {
      await db.courseReview.create({
        data: {
          courseId: cSat1.id,
          userId: satUsers[i].id,
          rating: 5,
          anonymous: true,
          surveyTemplateId: tmpl1.id,
        },
      });
    }
    await db.courseSurveyResponse.create({
      data: {
        courseId: cSat1.id,
        userId: satUsers[0].id,
        surveyTemplateId: tmpl1.id,
        anonymous: true,
        answersJson: [],
      },
    });

    const sup4 = await api(
      'GET',
      `/admin/overview/reports/satisfaction?courseId=${cSat1.id}`,
      undefined,
      sysAdminId,
    );
    expect(sup4.status).toBe(200);
    expect(sup4.data.privacy.anonymousSuppressed).toBe(true);
    expect(sup4.data.summary.totalResponses).toBeNull();
    expect(sup4.data.summary).toEqual({
      averageRating: null,
      npsScore: null,
      totalResponses: null,
    });
    expect(sup4.data.items.length).toBe(0);

    await db.courseReview.create({
      data: {
        courseId: cSat1.id,
        userId: satUsers[4].id,
        rating: 4,
        comment: 'Tốt, "Rất hay"\nLine 2',
        anonymous: true,
        surveyTemplateId: tmpl1.id,
      },
    });

    const vis5 = await api(
      'GET',
      `/admin/overview/reports/satisfaction?courseId=${cSat1.id}`,
      undefined,
      sysAdminId,
    );
    expect(vis5.status).toBe(200);
    expect(vis5.data.privacy.anonymousSuppressed).toBe(false);
    expect(vis5.data.summary.totalResponses).toBe(5);
    expect(vis5.data.pagination.total).toBe(0);
    expect(vis5.data.items).toEqual([]);
    expect(vis5.data.summary).toEqual({
      averageRating: 4.8,
      npsScore: 80,
      totalResponses: 5,
    });
    const privateCsv = await api(
      'GET',
      `/admin/overview/reports/satisfaction/export.csv?courseId=${cSat1.id}`,
      undefined,
      sysAdminId,
    );
    expect(privateCsv.text).toBe(emptySatCsv.text);

    const piiSearch = await api(
      'GET',
      `/admin/overview/reports/satisfaction?search=sat-u-4`,
      undefined,
      sysAdminId,
    );
    expect(piiSearch.status).toBe(200);
    expect(piiSearch.data.pagination.total).toBe(0);

    await db.courseReview.create({
      data: {
        courseId: cSat2.id,
        userId: satUsers[5].id,
        rating: 5,
        anonymous: true,
        surveyTemplateId: tmpl2.id,
      },
    });
    const multiTemplate = await api(
      'GET',
      `/admin/overview/reports/satisfaction?courseId=${cSat2.id}`,
      undefined,
      sysAdminId,
    );
    expect(multiTemplate.data.privacy.anonymousSuppressed).toBe(true);
    expect(multiTemplate.data.items.length).toBe(0);
    const combined = await api(
      'GET',
      '/admin/overview/reports/satisfaction',
      undefined,
      sysAdminId,
    );
    expect(combined.data.summary.totalResponses).toBeNull();

    const bulkCount = 10005;
    const bulkUsers = Array.from({ length: bulkCount }, (_, i) => ({
      username: `bulk-${i}`,
      email: `bulk-${i}@r2.invalid`,
      password: 'h',
      orgUnitId: unitC2Id,
    }));
    await db.user.createMany({ data: bulkUsers });
    const createdBulkUsers = await db.user.findMany({
      where: { username: { startsWith: 'bulk-' } },
      select: { id: true },
    });
    await db.membership.createMany({
      data: createdBulkUsers.map((u) => ({
        userId: u.id,
        organizationId: 'default-academic',
        active: true,
      })),
    });
    await db.courseReview.createMany({
      data: createdBulkUsers.map((u) => ({
        courseId: cSat2.id,
        userId: u.id,
        rating: 5,
        anonymous: false,
      })),
    });

    const satOver10k = await api(
      'GET',
      `/admin/overview/reports/satisfaction?courseId=${cSat1.id}`,
      undefined,
      sysAdminId,
    );
    expect(satOver10k.status).toBe(200);
    expect(satOver10k.data.summary.totalResponses).toBe(5);
    expect(satOver10k.data.pagination.total).toBe(0);

    const satTooLargeCsv = await api(
      'GET',
      `/admin/overview/reports/satisfaction/export.csv?courseId=${cSat2.id}`,
      undefined,
      sysAdminId,
    );
    expect(satTooLargeCsv.status).toBe(413);
  });

  it('distinguishes ALL from an assessment ID and preserves filter validation', () => {
    const reports = app.get(ReportDataService);
    for (const [status, active] of [
      [undefined, false],
      [null, false],
      ['', false],
      ['ALL', false],
      [' ', true],
      ['COMPLETED', true],
    ] as const) {
      expect(filterValue(status)).toBe(active);
      const validate = () =>
        reports.validateReportQuery(
          'satisfaction',
          Object.assign(new ReportQueryDto(), { status }),
          true,
        );
      if (active) expect(validate).toThrow(BadRequestException);
      else expect(validate).not.toThrow();
    }
    expect(() =>
      reports.validateReportQuery(
        'satisfaction',
        Object.assign(new ReportQueryDto(), { assessmentId: 'ALL' }),
        true,
      ),
    ).toThrow(BadRequestException);
  });

  it('keeps identified score selection, pagination and CSV aligned after a unit transfer', async () => {
    const course = await db.course.create({
      data: {
        title: 'Scores',
        authorId: sysAdminId,
        price: 0,
        organizationId: 'default-academic',
        enrollmentMode: 'PUBLIC',
      },
    });
    const template = await db.surveyTemplate.create({
      data: { nameI18n: { en: 'Scores' }, status: 'ACTIVE', questionsJson: [] },
    });
    const cases = [
      [3, [], 3, 'DETRACTOR'],
      [4, [], 4, 'PASSIVE'],
      [5, [], 5, 'PROMOTER'],
      [5, ['bad', 0, 9], 0, 'DETRACTOR'],
      [null, [6], 6, 'DETRACTOR'],
      [null, [' 7 '], 7, 'PASSIVE'],
      [null, [8], 8, 'PASSIVE'],
      [null, [9], 9, 'PROMOTER'],
      [null, ['7.5', '+9'], null, null],
    ] as const;
    const expected = [];
    for (const [
      i,
      [rating, values, npsScore, npsCategory],
    ] of cases.entries()) {
      const username = `score-user-${i}`;
      const user = await db.user.create({
        data: {
          username,
          email: username + '@r2.invalid',
          password: 'h',
          orgUnitId: unitC1Id,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const data = {
        courseId: course.id,
        userId: user.id,
        anonymous: false,
        surveyTemplateId: template.id,
        updatedAt: new Date(Date.UTC(2026, 11, 10 - i)),
      };
      if (rating !== null) {
        await db.courseReview.create({
          data: {
            ...data,
            rating,
            answersJson: values.length ? [{ type: 'SCALE', value: 10 }] : [],
          },
        });
      }
      if (values.length) {
        await db.courseSurveyResponse.create({
          data: {
            ...data,
            answersJson: values.map((value) => ({ type: 'SCALE', value })),
          },
        });
      }
      expected.push({ username, rating, npsScore, npsCategory });
    }
    const path = '/admin/overview/reports/satisfaction';
    const query = `?courseId=${course.id}&orgUnitId=${unitC1Id}&status=ALL&enrollmentType=PUBLIC&search=score-user`;
    const read = (suffix: string, actor = sysAdminId) =>
      api('GET', path + suffix, undefined, actor);
    const list = await read(query);
    expect(list.status).toBe(200);
    expect(list.data.items).toMatchObject(expected);
    expect(list.data.summary).toEqual({
      averageRating: 4.25,
      npsScore: -12,
      totalResponses: 9,
    });
    expect((await read(query + '&pageSize=2&page=2')).data.items).toMatchObject(
      expected.slice(2, 4),
    );
    const csv = await read('/export.csv' + query);
    expect(csv.status).toBe(200);
    const [header, ...rows] = csv.text.split('\r\n');
    expect(header).toBe(
      '\ufeff"id","userId","username","email","employeeCode","orgUnitName","anonymous","courseId","courseTitle","rating","comment","npsScore","npsCategory","submittedAt","submittedAtBusiness"',
    );
    expect(rows).toHaveLength(cases.length);
    expected.forEach(({ username, rating, npsScore, npsCategory }, index) => {
      expect(rows[index]).toContain(`"${username}"`);
      expect(rows[index]).toContain(
        `"${rating ?? ''}","","${npsScore ?? ''}","${npsCategory ?? ''}"`,
      );
    });
    await db.user.update({
      where: { username: 'score-user-0' },
      data: { orgUnitId: unitC2Id },
    });
    for (const prefix of ['', '/export.csv']) {
      expect((await read(prefix + query, mgrChild2Id)).status).toBe(403);
      const scoped = await read(prefix + query, mgrChild1Id);
      expect(scoped.status).toBe(200);
      expect(scoped.text).toContain('score-user-1');
      expect(scoped.text).not.toContain('score-user-0');
    }
  });
});
