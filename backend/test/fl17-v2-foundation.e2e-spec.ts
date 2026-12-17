import { randomBytes } from 'crypto';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AssignmentsService } from '../src/admin/assignments/assignments.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { EnrollmentsService } from '../src/enrollments/enrollments.service';
import { EnrollmentRequestsService } from '../src/admin/assignments/enrollment-requests.service';
import { ProgramsService } from '../src/admin/programs/programs.service';
import { CoursesService } from '../src/courses/courses.service';
import { LearnerCatalogService } from '../src/learner/learner-catalog.service';
import { UnitTreeReportService } from '../src/admin/overview/unit-tree-report.service';
import { OfflineSessionsService } from '../src/attendance/offline-sessions.service';
import { mandatoryDeadlines } from '../src/enrollments/mandatory-course';
import {
  buildSchemaDatabaseUrl,
  createIsolatedPostgresTestDb,
  deployMigrations,
  IsolatedPostgresTestDb,
  resolveBaseDatabaseUrl,
} from './postgres-test-db';

describe('FL-17 V2 Release 1 foundation, migration, provenance and metadata editing', () => {
  jest.setTimeout(120_000);

  describe('Migration and conservative backfill (M01-M08)', () => {
    it('backfills pre-V2 enrollments conservatively, preserves history, and is idempotent on repeat deploy', async () => {
      const schemaName = `e2e_fl17v2_mig_${randomBytes(6).toString('hex')}`;
      const databaseUrl = buildSchemaDatabaseUrl(
        resolveBaseDatabaseUrl(),
        schemaName,
      );
      const db = new PrismaService({
        datasources: { db: { url: databaseUrl } },
      });

      try {
        deployMigrations(databaseUrl);

        await db.$executeRawUnsafe(
          `DROP TABLE IF EXISTS "EnrollmentSource" CASCADE`,
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "Enrollment" DROP COLUMN IF EXISTS "independentDueAt", DROP COLUMN IF EXISTS "cancellationReason", DROP COLUMN IF EXISTS "cancelledAt", DROP COLUMN IF EXISTS "cancelledById"`,
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "CourseAssignmentRule" DROP COLUMN IF EXISTS "revision", DROP COLUMN IF EXISTS "updatedAt"`,
        );
        await db.$executeRawUnsafe(
          `DROP TYPE IF EXISTS "EnrollmentSourceType", "EnrollmentSourceStatus", "EnrollmentCancellationReason"`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM "_prisma_migrations" WHERE "migration_name" IN ('20261227100000_fl17_v2_enrollment_foundation', '20261228100000_fl17_v2_harden_legacy_provenance', '20261229100000_fl17_independent_deadline')`,
        );

        const author = await db.user.create({
          data: {
            username: 'mig_author',
            email: 'mig_author@test.invalid',
            password: 'x',
          },
        });
        const learner1 = await db.user.create({
          data: {
            username: 'mig_u1',
            email: 'mig_u1@test.invalid',
            password: 'x',
          },
        });
        const learner2 = await db.user.create({
          data: {
            username: 'mig_u2',
            email: 'mig_u2@test.invalid',
            password: 'x',
          },
        });
        const learner3 = await db.user.create({
          data: {
            username: 'mig_u3',
            email: 'mig_u3@test.invalid',
            password: 'x',
          },
        });
        const c1 = await db.course.create({
          data: {
            title: 'Mig Course 1',
            price: 0,
            authorId: author.id,
            status: 'PUBLISHED',
            isPublic: true,
          },
        });
        const lesson = await db.lesson.create({
          data: { title: 'L1', order: 1, courseId: c1.id },
        });
        const ruleId = randomBytes(16).toString('hex');
        await db.$executeRawUnsafe(
          `INSERT INTO "CourseAssignmentRule" ("id","courseId","targetType","userIds","policy") VALUES ($1,$2,'INDIVIDUAL','[]'::jsonb,'AUTO_ENROLL')`,
          ruleId,
          c1.id,
        );
        const e1Id = randomBytes(16).toString('hex');
        const e2Id = randomBytes(16).toString('hex');
        const e3Id = randomBytes(16).toString('hex');
        await db.$executeRawUnsafe(
          `INSERT INTO "Enrollment" ("id","userId","courseId","status","progress","assignmentRuleId","updatedAt") VALUES ($1,$2,$3,'ACTIVE',75,$4,NOW())`,
          e1Id,
          learner1.id,
          c1.id,
          ruleId,
        );
        await db.$executeRawUnsafe(
          `INSERT INTO "Enrollment" ("id","userId","courseId","status","progress","assignmentRuleId","updatedAt") VALUES ($1,$2,$3,'ACTIVE',50,NULL,NOW())`,
          e2Id,
          learner2.id,
          c1.id,
        );
        await db.$executeRawUnsafe(
          `INSERT INTO "Enrollment" ("id","userId","courseId","status","progress","assignmentRuleId","updatedAt") VALUES ($1,$2,$3,'CANCELLED',25,NULL,NOW())`,
          e3Id,
          learner3.id,
          c1.id,
        );
        await db.$executeRaw`UPDATE "Enrollment" SET "dueAt" = '2027-03-01' WHERE id = ${e2Id}`;
        await db.videoProgress.create({
          data: {
            userId: learner1.id,
            lessonId: lesson.id,
            courseId: c1.id,
            completed: true,
            watchTime: 120,
          },
        });
        await db.certificate.create({
          data: {
            organizationId: 'default-academic',
            userId: learner1.id,
            courseId: c1.id,
            courseTitle: c1.title,
          },
        });

        deployMigrations(databaseUrl);
        deployMigrations(databaseUrl);

        const enrollments = await db.enrollment.findMany({
          where: { id: { in: [e1Id, e2Id, e3Id] } },
          include: { sources: true },
        });
        const byId = new Map(enrollments.map((e) => [e.id, e]));

        expect(byId.get(e1Id)?.status).toBe('ACTIVE');
        expect(byId.get(e2Id)?.independentDueAt).toEqual(
          new Date('2027-03-01'),
        );
        expect(byId.get(e1Id)?.progress).toBe(75);
        const e1Types = (byId.get(e1Id)?.sources ?? [])
          .map((s) => s.sourceType)
          .sort();
        expect(e1Types).toEqual(['COURSE_ASSIGNMENT', 'LEGACY_UNKNOWN']);
        expect(
          byId
            .get(e1Id)
            ?.sources.find((s) => s.sourceType === 'COURSE_ASSIGNMENT')
            ?.sourceKey,
        ).toBe(`COURSE_ASSIGNMENT:${ruleId}`);

        expect(byId.get(e2Id)?.status).toBe('ACTIVE');
        expect(byId.get(e2Id)?.sources).toHaveLength(1);
        expect(byId.get(e2Id)?.sources[0].sourceType).toBe('LEGACY_UNKNOWN');

        expect(byId.get(e3Id)?.status).toBe('CANCELLED');
        expect(byId.get(e3Id)?.cancellationReason).toBe('LEGACY_UNKNOWN');
        expect(byId.get(e3Id)?.sources).toHaveLength(0);

        expect(
          await db.videoProgress.count({ where: { courseId: c1.id } }),
        ).toBe(1);
        expect(await db.certificate.count({ where: { courseId: c1.id } })).toBe(
          1,
        );
      } finally {
        await db.$executeRawUnsafe(
          `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`,
        );
        await db.$disconnect();
      }
    });
  });

  describe('Provenance, cancellation protection, RBAC and metadata editing', () => {
    let fixture: IsolatedPostgresTestDb;
    let db: IsolatedPostgresTestDb['db'];
    let app: any;
    let assignments: AssignmentsService;
    let targets: EnrollmentTargetsService;
    let enrollments: EnrollmentsService;
    let requests: EnrollmentRequestsService;
    let programs: ProgramsService;
    let coursesService: CoursesService;
    let catalog: LearnerCatalogService;
    let unitReport: UnitTreeReportService;
    let offlineSessions: OfflineSessionsService;
    let adminActor: { id: string; sessionId: string };
    let adminToken: string;
    let viewerToken: string;
    let learnerId: string;
    let courseId: string;
    let approvalCourseId: string;

    const makeToken = async (userId: string) => {
      const session = await db.authSession.create({
        data: { userId, expiresAt: new Date(Date.now() + 3600_000) },
      });
      const jwt = app.get(JwtService);
      return {
        sessionId: session.id,
        token: jwt.sign({ sub: userId, jti: session.id }),
      };
    };

    beforeAll(async () => {
      process.env.JWT_SECRET =
        process.env.JWT_SECRET ||
        'test-secret-for-fl17-v2-foundation-e2e-at-least-32-chars';
      process.env.INTERNAL_API_KEY =
        process.env.INTERNAL_API_KEY || 'test-internal-api-key-fl17-v2';

      fixture = createIsolatedPostgresTestDb('fl17v2');
      db = fixture.db;

      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PrismaService)
        .useValue(db)
        .compile();

      app = moduleRef.createNestApplication();
      app.useGlobalPipes(
        new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }),
      );
      await app.init();

      assignments = app.get(AssignmentsService);
      targets = app.get(EnrollmentTargetsService);
      enrollments = app.get(EnrollmentsService);
      requests = app.get(EnrollmentRequestsService);
      programs = app.get(ProgramsService);
      coursesService = app.get(CoursesService);
      catalog = app.get(LearnerCatalogService);
      unitReport = app.get(UnitTreeReportService);
      offlineSessions = app.get(OfflineSessionsService);

      const admin = await db.user.create({
        data: {
          username: 'v2_admin',
          email: 'v2_admin@test.invalid',
          password: 'x',
          canAccessConsole: true,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const sysRole = await db.role.findFirstOrThrow({
        where: { isSystemAdmin: true },
      });
      await db.userRole.create({
        data: { userId: admin.id, roleId: sysRole.id },
      });
      const adminAuth = await makeToken(admin.id);
      adminActor = { id: admin.id, sessionId: adminAuth.sessionId };
      adminToken = adminAuth.token;

      const viewRole = await db.role.create({
        data: {
          code: 'ASSIGNMENT_VIEW_ONLY',
          nameI18n: { en: 'View Only' },
          level: 50,
          permissions: { course_assignment: { view: true } },
        },
      });
      const viewer = await db.user.create({
        data: {
          username: 'v2_viewer',
          email: 'v2_viewer@test.invalid',
          password: 'x',
          canAccessConsole: true,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
          userRoles: { create: { roleId: viewRole.id } },
        },
      });
      viewerToken = (await makeToken(viewer.id)).token;

      const learner = await db.user.create({
        data: {
          username: 'v2_learner',
          email: 'v2_learner@test.invalid',
          password: 'x',
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      learnerId = learner.id;

      const c1 = await db.course.create({
        data: {
          title: 'V2 Public Course',
          price: 0,
          authorId: admin.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      courseId = c1.id;

      const c2 = await db.course.create({
        data: {
          title: 'V2 Approval Course',
          price: 0,
          authorId: admin.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'APPROVAL_REQUIRED',
        },
      });
      approvalCourseId = c2.id;
    });

    afterAll(async () => {
      if (app) await app.close();
      await fixture.cleanup();
    });

    const apiReq = (token: string) => ({
      patch: (url: string, body: Record<string, unknown>) =>
        request(app.getHttpServer())
          .patch(url)
          .set('Authorization', `Bearer ${token}`)
          .set('X-Internal-API-Key', process.env.INTERNAL_API_KEY!)
          .send(body),
      post: (url: string, body: Record<string, unknown>) =>
        request(app.getHttpServer())
          .post(url)
          .set('Authorization', `Bearer ${token}`)
          .set('X-Internal-API-Key', process.env.INTERNAL_API_KEY!)
          .send(body),
    });

    it('tracks multiple independent EnrollmentSources without duplicating canonical Enrollment or sources on sync/HR', async () => {
      await enrollments.enroll(learnerId, courseId);

      const created = await assignments.create(adminActor, {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-06-01T00:00:00.000Z',
        note: 'Rule 1',
      });
      const rule1Id = created.rule!.id;

      await assignments.sync(adminActor, rule1Id);
      await targets.reconcileAutoEnrollForUser(learnerId);

      const enrollment = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: learnerId, courseId } },
        include: { sources: true },
      });
      expect(enrollment.sources.map((s) => s.sourceKey).sort()).toEqual([
        `COURSE_ASSIGNMENT:${rule1Id}`,
        'SELF_ENROLLMENT',
      ]);

      await assignments.remove(adminActor, rule1Id);
      const afterDelete = await db.enrollmentSource.findMany({
        where: { enrollmentId: enrollment.id },
      });
      expect(afterDelete).toHaveLength(2);
      const deletedRuleSource = afterDelete.find(
        (s) => s.sourceKey === `COURSE_ASSIGNMENT:${rule1Id}`,
      );
      expect(deletedRuleSource?.assignmentRuleId).toBeNull();
    });

    it('records APPROVAL_REQUEST source when approving an enrollment request', async () => {
      await enrollments.enroll(learnerId, approvalCourseId);
      const reqRow = await db.enrollmentRequest.findFirstOrThrow({
        where: {
          userId: learnerId,
          courseId: approvalCourseId,
          status: 'PENDING',
        },
      });
      await requests.review(adminActor, reqRow.id, true, {
        reviewNote: 'Approved',
      });

      const enrollment = await db.enrollment.findUniqueOrThrow({
        where: {
          userId_courseId: { userId: learnerId, courseId: approvalCourseId },
        },
        include: { sources: true },
      });
      expect(enrollment.sources).toHaveLength(1);
      expect(enrollment.sources[0].sourceType).toBe('APPROVAL_REQUEST');
      expect(enrollment.sources[0].enrollmentRequestId).toBe(reqRow.id);
    });

    it('protects ADMIN_MANUAL cancelled enrollments from automatic reactivation across sync, HR and new rules', async () => {
      const protectedUser = await db.user.create({
        data: {
          username: 'v2_admin_cancelled',
          email: 'v2_admin_cancelled@test.invalid',
          password: 'x',
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      await db.enrollment.create({
        data: {
          userId: protectedUser.id,
          courseId,
          status: 'CANCELLED',
          cancellationReason: 'ADMIN_MANUAL',
          cancelledAt: new Date(),
          cancelledById: adminActor.id,
        },
      });

      const created = await assignments.create(adminActor, {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [protectedUser.id],
        policy: 'AUTO_ENROLL',
        note: 'Should not auto-reactivate',
      });
      await assignments.sync(adminActor, created.rule!.id);
      await targets.reconcileAutoEnrollForUser(protectedUser.id);

      const current = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: protectedUser.id, courseId } },
        include: { sources: true },
      });
      expect(current.status).toBe('CANCELLED');
      expect(current.cancellationReason).toBe('ADMIN_MANUAL');
      expect(current.sources).toHaveLength(0);
    });

    it('enforces RBAC, forbidden fields, optimistic concurrency 409, deadline reconciliation, and AuditLog on PATCH', async () => {
      const r1 = await assignments.create(adminActor, {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-02-01T00:00:00.000Z',
        note: 'First rule',
      });
      const r2 = await assignments.create(adminActor, {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-05-01T00:00:00.000Z',
        note: 'Second rule',
      });

      const forbiddenRes = await apiReq(adminToken).patch(
        `/admin/course-assignments/${r1.rule!.id}`,
        { expectedRevision: 1, policy: 'SELF_ENROLL' },
      );
      expect(forbiddenRes.status).toBe(400);

      const viewerRes = await apiReq(viewerToken).patch(
        `/admin/course-assignments/${r1.rule!.id}`,
        { expectedRevision: 1, note: 'Unauthorized' },
      );
      expect(viewerRes.status).toBe(403);

      const okRes = await apiReq(adminToken).patch(
        `/admin/course-assignments/${r1.rule!.id}`,
        {
          expectedRevision: 1,
          dueAt: '2027-08-01T00:00:00.000Z',
          note: 'Extended deadline',
        },
      );
      expect(okRes.status).toBe(200);
      expect(okRes.body.revision).toBe(2);
      expect(okRes.body.note).toBe('Extended deadline');

      const enrollmentAfterExtend = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: learnerId, courseId } },
      });
      expect(enrollmentAfterExtend.dueAt?.toISOString()).toBe(
        '2027-05-01T00:00:00.000Z',
      );

      const staleRes = await apiReq(adminToken).patch(
        `/admin/course-assignments/${r1.rule!.id}`,
        { expectedRevision: 1, note: 'Stale overwrite' },
      );
      expect(staleRes.status).toBe(409);
      expect(staleRes.body.code).toBe('ASSIGNMENT_REVISION_CONFLICT');

      await apiReq(adminToken).patch(
        `/admin/course-assignments/${r2.rule!.id}`,
        { expectedRevision: 1, dueAt: null },
      );
      const stillHasR1Due = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: learnerId, courseId } },
      });
      expect(stillHasR1Due.dueAt?.toISOString()).toBe(
        '2027-08-01T00:00:00.000Z',
      );

      const audit = await db.auditLog.findFirst({
        where: {
          resourceType: 'CourseAssignmentRule',
          resourceId: r1.rule!.id,
          action: 'COURSE_ASSIGNMENT.UPDATE',
        },
      });
      expect(audit).toBeTruthy();
      expect(audit?.auditScope).toBe('ACADEMIC');
    });

    it('R1-02: blocks silent reactivation of ADMIN_MANUAL across all enrollment, program, request, sync, HR, and publication paths', async () => {
      const u = await db.user.create({
        data: {
          username: 'v2_r102_user',
          email: 'v2_r102_user@test.invalid',
          password: 'x',
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const cPub = await db.course.create({
        data: {
          title: 'R1-02 Public Course',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
          lessons: {
            create: {
              title: 'R1-02 Lesson',
              order: 1,
              content: 'Lesson body',
            },
          },
        },
      });
      const cApp = await db.course.create({
        data: {
          title: 'R1-02 Approval Course',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'APPROVAL_REQUIRED',
        },
      });
      await db.enrollment.createMany({
        data: [
          {
            userId: u.id,
            courseId: cPub.id,
            status: 'CANCELLED',
            cancellationReason: 'ADMIN_MANUAL',
            cancelledAt: new Date(),
            cancelledById: adminActor.id,
          },
          {
            userId: u.id,
            courseId: cApp.id,
            status: 'CANCELLED',
            cancellationReason: 'ADMIN_MANUAL',
            cancelledAt: new Date(),
            cancelledById: adminActor.id,
          },
        ],
      });

      await expect(enrollments.enroll(u.id, cPub.id)).rejects.toThrow();

      const prog = await programs.save(adminActor, {
        title: 'R1-02 Program',
        status: 'PUBLISHED',
        enrollmentMode: 'PUBLIC',
        courses: [{ courseId: cPub.id }],
      });
      await catalog.enrollInProgram(u.id, prog.id);

      const reqRow = await db.enrollmentRequest.create({
        data: { userId: u.id, courseId: cApp.id, status: 'PENDING' },
      });
      await expect(
        requests.review(adminActor, reqRow.id, true, {}),
      ).rejects.toThrow();
      const reqAfter = await db.enrollmentRequest.findUniqueOrThrow({
        where: { id: reqRow.id },
      });
      expect(reqAfter.status).toBe('PENDING');

      const directRule = await assignments.create(adminActor, {
        courseId: cPub.id,
        targetType: 'INDIVIDUAL',
        userIds: [u.id],
        policy: 'AUTO_ENROLL',
      });
      const progRule = await assignments.create(adminActor, {
        programId: prog.id,
        targetType: 'INDIVIDUAL',
        userIds: [u.id],
        policy: 'AUTO_ENROLL',
      });
      await assignments.sync(adminActor, directRule.rule!.id);
      await assignments.sync(adminActor, progRule.rule!.id);
      await targets.reconcileAutoEnrollForUser(u.id);

      await coursesService.update(cPub.id, { status: 'DRAFT' }, adminActor);
      await coursesService.update(
        cPub.id,
        { status: 'PUBLISHED', isPublic: true },
        adminActor,
      );
      await programs.save(adminActor, { status: 'ARCHIVED' }, prog.id);
      await programs.save(adminActor, { status: 'PUBLISHED' }, prog.id);

      for (const cid of [cPub.id, cApp.id]) {
        const enr = await db.enrollment.findUniqueOrThrow({
          where: { userId_courseId: { userId: u.id, courseId: cid } },
          include: { sources: true },
        });
        expect(enr.status).toBe('CANCELLED');
        expect(enr.cancellationReason).toBe('ADMIN_MANUAL');
        expect(enr.sources).toHaveLength(0);
      }
    });

    it('R1-03: preserves enrollment access across rule delete (SetNull), transfer, role/membership change, program removal, unenroll, and revoked source re-grant', async () => {
      const unitA = await db.orgUnit.create({
        data: { code: 'R103_A', nameI18n: { en: 'Unit A' }, active: true },
      });
      const unitB = await db.orgUnit.create({
        data: { code: 'R103_B', nameI18n: { en: 'Unit B' }, active: true },
      });
      const u = await db.user.create({
        data: {
          username: 'v2_r103_user',
          email: 'v2_r103_user@test.invalid',
          password: 'x',
          orgUnitId: unitA.id,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const c = await db.course.create({
        data: {
          title: 'R1-03 Course',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      const c2 = await db.course.create({
        data: {
          title: 'R1-03 Course 2',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: false,
          enrollmentMode: 'ASSIGNED_ONLY',
        },
      });
      const prog = await programs.save(adminActor, {
        title: 'R1-03 Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        courses: [{ courseId: c.id }, { courseId: c2.id }],
      });

      const groupRule = await assignments.create(adminActor, {
        courseId: c.id,
        targetType: 'GROUP',
        orgUnitIds: [unitA.id],
        policy: 'AUTO_ENROLL',
      });
      const progRule = await assignments.create(adminActor, {
        programId: prog.id,
        targetType: 'INDIVIDUAL',
        userIds: [u.id],
        policy: 'AUTO_ENROLL',
      });

      await db.user.update({
        where: { id: u.id },
        data: { orgUnitId: unitB.id },
      });
      await targets.reconcileAutoEnrollForUser(u.id);

      await programs.save(
        adminActor,
        { courses: [{ courseId: c2.id }] },
        prog.id,
      );

      await assignments.remove(adminActor, groupRule.rule!.id);

      const enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
        include: { sources: true },
      });
      expect(enr.status).toBe('ACTIVE');
      const deletedRuleSrc = enr.sources.find(
        (s) => s.sourceKey === `COURSE_ASSIGNMENT:${groupRule.rule!.id}`,
      );
      expect(deletedRuleSrc).toBeTruthy();
      expect(deletedRuleSrc?.assignmentRuleId).toBeNull();
      expect(deletedRuleSrc?.status).toBe('REVOKED');

      await db.enrollmentSource.update({
        where: { id: deletedRuleSrc!.id },
        data: {
          status: 'REVOKED',
          revokedAt: new Date(),
          revokeReason: 'TEST_REVOKED',
        },
      });
      await assignments.sync(adminActor, progRule.rule!.id);
      const progSrc = await db.enrollmentSource.findUniqueOrThrow({
        where: {
          enrollmentId_sourceKey: {
            enrollmentId: enr.id,
            sourceKey: `PROGRAM_ASSIGNMENT:${progRule.rule!.id}`,
          },
        },
      });
      expect(progSrc.status).toBe('ACTIVE');

      await enrollments.enroll(u.id, c.id).catch(() => undefined);
      await assignments.remove(adminActor, progRule.rule!.id);
      await enrollments.unenroll(u.id, c.id);
      const cancelled = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(cancelled.status).toBe('CANCELLED');
      expect(cancelled.cancellationReason).toBe('LEARNER_SELF');
    });

    it('R1-04: keeps direct, multi-program, approval request, and program assignment sources distinct without manufacturing restricted grants', async () => {
      const u = await db.user.create({
        data: {
          username: 'v2_r104_user',
          email: 'v2_r104_user@test.invalid',
          password: 'x',
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const cPub = await db.course.create({
        data: {
          title: 'R1-04 Public',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      const cApp = await db.course.create({
        data: {
          title: 'R1-04 Approval',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'APPROVAL_REQUIRED',
        },
      });
      const cAssn = await db.course.create({
        data: {
          title: 'R1-04 Assigned Only',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'ASSIGNED_ONLY',
        },
      });

      const p1 = await programs.save(adminActor, {
        title: 'R1-04 Program 1',
        status: 'PUBLISHED',
        enrollmentMode: 'PUBLIC',
        courses: [
          { courseId: cPub.id },
          { courseId: cApp.id },
          { courseId: cAssn.id },
        ],
      });
      const p2 = await programs.save(adminActor, {
        title: 'R1-04 Program 2',
        status: 'PUBLISHED',
        enrollmentMode: 'APPROVAL_REQUIRED',
        courses: [{ courseId: cPub.id }, { courseId: cAssn.id }],
      });

      await enrollments.enroll(u.id, cPub.id);
      const directGrant = await db.enrollmentSource.findFirstOrThrow({
        where: {
          enrollment: { userId: u.id, courseId: cPub.id },
          sourceKey: 'SELF_ENROLLMENT',
        },
      });
      await catalog.enrollInProgram(u.id, p1.id);
      expect(
        await db.enrollmentSource.findMany({
          where: { enrollmentId: directGrant.enrollmentId },
          select: { id: true, sourceKey: true },
        }),
      ).toEqual([{ id: directGrant.id, sourceKey: 'SELF_ENROLLMENT' }]);
      await db.courseAssignmentRule.create({
        data: {
          courseId: cApp.id,
          targetType: 'INDIVIDUAL',
          userIds: [u.id],
          policy: 'APPROVAL_REQUIRED',
          dueAt: new Date('2027-02-01'),
        },
      });

      const p2Req = await db.enrollmentRequest.create({
        data: { userId: u.id, programId: p2.id, status: 'PENDING' },
      });
      await requests.review(adminActor, p2Req.id, true, {});

      const cAppReq = await db.enrollmentRequest.findFirstOrThrow({
        where: { userId: u.id, courseId: cApp.id, status: 'PENDING' },
      });
      await requests.review(adminActor, cAppReq.id, true, {});

      const approved = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: cApp.id } },
      });
      expect(approved.dueAt).toEqual(new Date('2027-02-01'));
      expect(approved.independentDueAt).toEqual(approved.dueAt);
      const p1Rule = await assignments.create(adminActor, {
        programId: p1.id,
        targetType: 'INDIVIDUAL',
        userIds: [u.id],
        policy: 'AUTO_ENROLL',
      });

      await assignments.updateMetadata(adminActor, p1Rule.rule!.id, {
        expectedRevision: 1,
        dueAt: '2027-01-01T00:00:00.000Z',
      });
      expect(
        (await db.enrollment.findUniqueOrThrow({ where: { id: approved.id } }))
          .dueAt,
      ).toEqual(new Date('2027-01-01'));
      await assignments.updateMetadata(adminActor, p1Rule.rule!.id, {
        expectedRevision: 2,
        dueAt: null,
      });
      expect(
        (await db.enrollment.findUniqueOrThrow({ where: { id: approved.id } }))
          .dueAt,
      ).toEqual(approved.dueAt);
      const pubEnr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: cPub.id } },
        include: { sources: true },
      });
      expect(pubEnr.sources.map((s) => s.sourceKey).sort()).toEqual([
        `APPROVAL_REQUEST:${p2Req.id}`,
        `PROGRAM_ASSIGNMENT:${p1Rule.rule!.id}`,
        'SELF_ENROLLMENT',
      ]);

      const appEnr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: cApp.id } },
        include: { sources: true },
      });
      expect(appEnr.sources.map((s) => s.sourceKey).sort()).toEqual([
        `APPROVAL_REQUEST:${cAppReq.id}`,
        `PROGRAM_ASSIGNMENT:${p1Rule.rule!.id}`,
      ]);

      const assnEnr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: cAssn.id } },
        include: { sources: true },
      });
      expect(assnEnr.sources.map((s) => s.sourceKey)).toEqual([
        `PROGRAM_ASSIGNMENT:${p1Rule.rule!.id}`,
      ]);
    });

    it('R1-05: maintains deadline consistency across rule edits, deletions, org transfers, program changes, non-assignment sources, completed enrollments, and reporting', async () => {
      const unit1 = await db.orgUnit.create({
        data: { code: 'R105_U1', nameI18n: { en: 'U1' }, active: true },
      });
      const unit2 = await db.orgUnit.create({
        data: { code: 'R105_U2', nameI18n: { en: 'U2' }, active: true },
      });
      const u = await db.user.create({
        data: {
          username: 'v2_r105_user',
          email: 'v2_r105_user@test.invalid',
          password: 'x',
          orgUnitId: unit1.id,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const c = await db.course.create({
        data: {
          title: 'R1-05 Course',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      await db.lesson.create({
        data: { title: 'L1', order: 1, courseId: c.id },
      });
      const cNonAssign = await db.course.create({
        data: {
          title: 'R1-05 Non-Assignment',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      const customDue = new Date('2027-09-09T00:00:00.000Z');
      await db.enrollment.create({
        data: {
          userId: u.id,
          courseId: cNonAssign.id,
          status: 'ACTIVE',
          dueAt: customDue,
        },
      });

      const ruleUnit = await assignments.create(adminActor, {
        courseId: c.id,
        targetType: 'GROUP',
        orgUnitIds: [unit1.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-03-01T00:00:00.000Z',
      });
      const prog = await programs.save(adminActor, {
        title: 'R1-05 Program',
        status: 'PUBLISHED',
        enrollmentMode: 'ASSIGNED_ONLY',
        courses: [{ courseId: c.id }],
      });
      const ruleProg = await assignments.create(adminActor, {
        programId: prog.id,
        targetType: 'INDIVIDUAL',
        userIds: [u.id],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-04-01T00:00:00.000Z',
      });

      await apiReq(adminToken).patch(
        `/admin/course-assignments/${ruleUnit.rule!.id}`,
        { expectedRevision: 1, dueAt: '2027-02-01T00:00:00.000Z' },
      );
      let enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(enr.dueAt?.toISOString()).toBe('2027-02-01T00:00:00.000Z');

      await db.user.update({
        where: { id: u.id },
        data: { orgUnitId: unit2.id },
      });
      await targets.reconcileAutoEnrollForUser(u.id);
      enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(enr.dueAt?.toISOString()).toBe('2027-04-01T00:00:00.000Z');

      await programs.save(adminActor, { status: 'ARCHIVED' }, prog.id);
      enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(enr.dueAt).toBeNull();

      await programs.save(adminActor, { status: 'PUBLISHED' }, prog.id);
      enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(enr.dueAt?.toISOString()).toBe('2027-04-01T00:00:00.000Z');

      await assignments.remove(adminActor, ruleProg.rule!.id);
      enr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: c.id } },
      });
      expect(enr.dueAt).toBeNull();

      const liveDeadlines = await mandatoryDeadlines(db, u.id, [c.id]);
      expect(liveDeadlines.get(c.id) ?? null).toBeNull();

      const nonAssignEnr = await db.enrollment.findUniqueOrThrow({
        where: { userId_courseId: { userId: u.id, courseId: cNonAssign.id } },
      });
      expect(nonAssignEnr.dueAt?.toISOString()).toBe(customDue.toISOString());

      await db.enrollment.update({
        where: { id: enr.id },
        data: { progress: 100, dueAt: new Date('2020-01-01T00:00:00.000Z') },
      });
      const lesson = await db.lesson.findFirstOrThrow({
        where: { courseId: c.id },
      });
      await db.videoProgress.create({
        data: {
          userId: u.id,
          lessonId: lesson.id,
          courseId: c.id,
          completed: true,
          watchTime: 60,
        },
      });
      const treeResult = await unitReport.buildUnitReport({
        courseId: c.id,
      });
      const nodeU2 = treeResult.tree.find((n) => n.id === unit2.id);
      expect(nodeU2?.overdueEnrollments ?? 0).toBe(0);
    });

    it('observes a failed post-commit HR reconcile and recovers the missing grant via sync', async () => {
      const unit = await db.orgUnit.create({
        data: { code: 'HR_RETRY', nameI18n: { en: 'Retry' } },
      });
      const user = await db.user.create({
        data: {
          username: 'hr_retry',
          email: 'hr_retry@test.invalid',
          password: 'x',
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
        },
      });
      const { rule } = await assignments.create(adminActor, {
        courseId,
        targetType: 'GROUP',
        orgUnitIds: [unit.id],
        policy: 'AUTO_ENROLL',
      });
      await db.user.update({
        where: { id: user.id },
        data: { orgUnitId: unit.id },
      });
      const log = jest
        .spyOn(targets['logger'], 'error')
        .mockImplementation(() => undefined);
      try {
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM "TenantConfig" WHERE id='default' FOR UPDATE`;
            expect(
              await targets.reconcileAutoEnrollForUsers([user.id]),
            ).toEqual({ reconciled: 0, failedUserIds: [user.id] });
          },
          { timeout: 30000 },
        );
        expect(log).toHaveBeenCalledWith(
          expect.stringContaining(user.id),
          expect.anything(),
        );
      } finally {
        log.mockRestore();
      }
      const where = { userId: user.id, courseId };
      expect(await db.enrollment.count({ where })).toBe(0);
      expect((await assignments.sync(adminActor, rule!.id)).success).toBe(1);
      expect((await assignments.sync(adminActor, rule!.id)).success).toBe(0);
      expect(await db.enrollment.count({ where })).toBe(1);
    });

    it('exercises competing edits, grant paths and approval decisions', async () => {
      const course = await db.course.create({
        data: {
          title: 'Race',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          enrollmentMode: 'PUBLIC',
        },
      });
      const role = await db.role.findFirstOrThrow({
        where: { isSystemAdmin: true },
      });
      const secondAdmin = await db.user.create({
        data: {
          username: 'v2_second_admin',
          email: 'v2_second_admin@test.invalid',
          password: 'x',
          canAccessConsole: true,
          memberships: {
            create: { organizationId: 'default-academic', active: true },
          },
          userRoles: { create: { roleId: role.id } },
        },
      });
      const secondToken = (await makeToken(secondAdmin.id)).token;
      const learnerToken = (await makeToken(learnerId)).token;
      const [created, self] = await Promise.all([
        apiReq(adminToken).post('/admin/course-assignments', {
          courseId: course.id,
          targetType: 'INDIVIDUAL',
          userIds: [learnerId],
          policy: 'AUTO_ENROLL',
        }),
        apiReq(learnerToken).post('/enrollments', { courseId: course.id }),
      ]);
      expect(created.status).toBe(201);
      const id = created.body.rule.id as string;
      const responses = await Promise.all(
        [adminToken, secondToken].map((token, index) =>
          apiReq(token).patch('/admin/course-assignments/' + id, {
            expectedRevision: 1,
            note: String(index),
          }),
        ),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(responses.find((r) => r.status === 409)?.body.code).toBe(
        'ASSIGNMENT_REVISION_CONFLICT',
      );
      await Promise.all([
        apiReq(adminToken)
          .post('/admin/course-assignments/' + id + '/sync', {})
          .expect(200),
        targets.reconcileAutoEnrollForUser(learnerId),
      ]);
      const rows = await db.enrollment.findMany({
        where: { userId: learnerId, courseId: course.id },
        include: { sources: true },
      });
      expect(rows).toHaveLength(1);
      expect([201, 409]).toContain(self.status);
      expect(rows[0].sources.map((s) => s.sourceKey).sort()).toEqual([
        'COURSE_ASSIGNMENT:' + id,
        ...(self.status === 201 ? ['SELF_ENROLLMENT'] : []),
      ]);
      const { id: viewerId } = await db.user.findUniqueOrThrow({
        where: { username: 'v2_viewer' },
      });
      const pending = await db.enrollmentRequest.create({
        data: { courseId: approvalCourseId, userId: viewerId },
      });
      const results = await Promise.allSettled(
        [true, false].map((approve) =>
          requests.review(adminActor, pending.id, approve, {}),
        ),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected')).toMatchObject({
        reason: { status: 409 },
      });
    });

    it('R1-06: handles overlapping metadata/sync/approval/enrollment operations, FL-24 seats, cross-org 404, and inactive membership 403', async () => {
      const otherOrg = await db.organization.create({
        data: { name: 'Private Org' },
      });
      const privateCourse = await db.course.create({
        data: {
          title: 'Private Course',
          price: 0,
          authorId: adminActor.id,
          organizationId: otherOrg.id,
          status: 'PUBLISHED',
        },
      });
      const privateRule = await db.courseAssignmentRule.create({
        data: {
          courseId: privateCourse.id,
          targetType: 'INDIVIDUAL',
          userIds: [],
          policy: 'AUTO_ENROLL',
        },
      });
      const crossOrgRes = await apiReq(adminToken).patch(
        `/admin/course-assignments/${privateRule.id}`,
        { expectedRevision: 1, note: 'Cross-org probe' },
      );
      expect(crossOrgRes.status).toBe(404);

      const inactiveAdmin = await db.user.create({
        data: {
          username: 'v2_inactive_mem',
          email: 'v2_inactive_mem@test.invalid',
          password: 'x',
          canAccessConsole: true,
          memberships: {
            create: { organizationId: 'default-academic', active: false },
          },
        },
      });
      const sysRole = await db.role.findFirstOrThrow({
        where: { isSystemAdmin: true },
      });
      await db.userRole.create({
        data: { userId: inactiveAdmin.id, roleId: sysRole.id },
      });
      const inactiveAuth = await makeToken(inactiveAdmin.id);
      const inactiveRes = await apiReq(inactiveAuth.token).patch(
        `/admin/course-assignments/${privateRule.id}`,
        { expectedRevision: 1, note: 'Inactive probe' },
      );
      expect(inactiveRes.status).toBe(403);

      const overlapRule = await assignments.create(adminActor, {
        courseId,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        note: 'Overlap base',
      });
      const [patchRes, syncRes] = await Promise.all([
        apiReq(adminToken).patch(
          `/admin/course-assignments/${overlapRule.rule!.id}`,
          { expectedRevision: 1, note: 'Overlap edited' },
        ),
        apiReq(adminToken).post(
          `/admin/course-assignments/${overlapRule.rule!.id}/sync`,
          {},
        ),
      ]);
      expect([patchRes.status, syncRes.status]).toEqual([200, 200]);

      const offlineCourse = await db.course.create({
        data: {
          title: 'R1-06 Offline Course',
          price: 0,
          authorId: adminActor.id,
          status: 'PUBLISHED',
          isPublic: true,
          deliveryMode: 'OFFLINE',
          enrollmentMode: 'PUBLIC',
        },
      });
      const offRule = await assignments.create(adminActor, {
        courseId: offlineCourse.id,
        targetType: 'INDIVIDUAL',
        userIds: [learnerId],
        policy: 'AUTO_ENROLL',
        dueAt: '2027-06-01T00:00:00.000Z',
      });
      const session = await offlineSessions.create(
        offlineCourse.id,
        adminActor.id,
        {
          title: 'Session 1',
          startsAt: '2027-01-15T09:00:00+07:00',
          endsAt: '2027-01-15T11:00:00+07:00',
          capacity: 10,
          proctorUserId: adminActor.id,
        },
      );
      await db.offlineAttendance.create({
        data: {
          sessionId: session.id,
          userId: learnerId,
          status: 'REGISTERED',
        },
      });
      await apiReq(adminToken).patch(
        `/admin/course-assignments/${offRule.rule!.id}`,
        { expectedRevision: 1, dueAt: '2027-07-01T00:00:00.000Z' },
      );
      const seat = await db.offlineAttendance.findUniqueOrThrow({
        where: {
          sessionId_userId: { sessionId: session.id, userId: learnerId },
        },
      });
      expect(seat.status).toBe('REGISTERED');
    });
  });
});
