import { execFileSync } from 'child_process';
import { randomBytes } from 'crypto';
import { resolve } from 'path';
import { Test } from '@nestjs/testing';
import { ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AssignmentsService } from '../src/admin/assignments/assignments.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { EnrollmentsService } from '../src/enrollments/enrollments.service';
import { EnrollmentRequestsService } from '../src/admin/assignments/enrollment-requests.service';
import { CourseCompletionService } from '../src/progress/course-completion.service';
import { RbacService } from '../src/rbac/rbac.service';
import {
  buildSchemaDatabaseUrl,
  createIsolatedPostgresTestDb,
  deployMigrations,
  IsolatedPostgresTestDb,
  resolveBaseDatabaseUrl,
} from './postgres-test-db';

const BACKEND_ROOT = resolve(__dirname, '..');

describe('FL-17 V2 Release 1 foundation, migration, provenance and metadata editing', () => {
  jest.setTimeout(120_000);

  describe('Migration and conservative backfill (M01-M08)', () => {
    it('backfills pre-V2 enrollments conservatively, preserves history, and is idempotent on repeat deploy', async () => {
      const schemaName = `e2e_fl17v2_mig_${randomBytes(6).toString('hex')}`;
      const databaseUrl = buildSchemaDatabaseUrl(
        resolveBaseDatabaseUrl(),
        schemaName,
      );
      const prismaCli = require.resolve('prisma/build/index.js');
      const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });

      try {
        deployMigrations(databaseUrl);

        await db.$executeRawUnsafe(
          `DROP TABLE IF EXISTS "EnrollmentSource" CASCADE`,
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "Enrollment" DROP COLUMN IF EXISTS "cancellationReason", DROP COLUMN IF EXISTS "cancelledAt", DROP COLUMN IF EXISTS "cancelledById"`,
        );
        await db.$executeRawUnsafe(
          `ALTER TABLE "CourseAssignmentRule" DROP COLUMN IF EXISTS "revision", DROP COLUMN IF EXISTS "updatedAt"`,
        );
        await db.$executeRawUnsafe(
          `DROP TYPE IF EXISTS "EnrollmentSourceType", "EnrollmentSourceStatus", "EnrollmentCancellationReason"`,
        );
        await db.$executeRawUnsafe(
          `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261227100000_fl17_v2_enrollment_foundation'`,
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
        expect(byId.get(e1Id)?.progress).toBe(75);
        expect(byId.get(e1Id)?.sources).toHaveLength(1);
        expect(byId.get(e1Id)?.sources[0].sourceType).toBe('COURSE_ASSIGNMENT');
        expect(byId.get(e1Id)?.sources[0].sourceKey).toBe(
          `COURSE_ASSIGNMENT:${ruleId}`,
        );

        expect(byId.get(e2Id)?.status).toBe('ACTIVE');
        expect(byId.get(e2Id)?.sources).toHaveLength(1);
        expect(byId.get(e2Id)?.sources[0].sourceType).toBe('LEGACY_UNKNOWN');

        expect(byId.get(e3Id)?.status).toBe('CANCELLED');
        expect(byId.get(e3Id)?.cancellationReason).toBe('LEGACY_UNKNOWN');
        expect(byId.get(e3Id)?.sources).toHaveLength(0);

        expect(await db.videoProgress.count({ where: { courseId: c1.id } })).toBe(
          1,
        );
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
      const jwt = await app.get(require('@nestjs/jwt').JwtService);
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
        where: { userId: learnerId, courseId: approvalCourseId, status: 'PENDING' },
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
  });
});
