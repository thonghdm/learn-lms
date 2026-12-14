import {
  createIsolatedPostgresTestDb,
  deployMigrations,
} from './postgres-test-db';

const EXPECTED_TABLES = [
  'AiUsageLog',
  'Announcement',
  'Assessment',
  'AssessmentAssignment',
  'AssessmentAttempt',
  'AssessmentAttemptGrant',
  'AssessmentQuestion',
  'AssessmentTimer',
  'AuditLog',
  'AuthSession',
  'Certificate',
  'CertificateTemplate',
  'Course',
  'CourseAssessmentLink',
  'CourseAssignmentRule',
  'CourseReview',
  'CourseSurveyResponse',
  'CourseTag',
  'Department',
  'Enrollment',
  'EnrollmentRequest',
  'HomeworkAssignment',
  'HomeworkAssignmentAttachment',
  'HomeworkFileDeletion',
  'HomeworkSubmission',
  'HomeworkSubmissionAttempt',
  'Invitation',
  'LearningProgram',
  'LearningProgramCourse',
  'Lesson',
  'MediaAsset',
  'MediaFolder',
  'Membership',
  'Notification',
  'NotificationSettings',
  'OfflineAttendance',
  'OfflineSession',
  'OrgUnit',
  'OrgUnitTransfer',
  'Organization',
  'PersonalityAnswer',
  'PersonalityAssessment',
  'PersonalityAttempt',
  'PersonalityItem',
  'PersonalityPreference',
  'PersonalityQuestion',
  'PersonalityResult',
  'PersonalitySettings',
  'PersonalityVersion',
  'Question',
  'QuestionTag',
  'QuizAttempt',
  'Role',
  'SiteSettings',
  'SurveyTemplate',
  'Tag',
  'Team',
  'TeamMember',
  'TenantConfig',
  'TrainingAssignment',
  'TrainingCycle',
  'User',
  'UserRole',
  'VideoProgress',
];

describe('postgresql migrations', () => {
  it('adds AuthSession table to a populated schema without changing existing users', async () => {
    const testDb = createIsolatedPostgresTestDb('auth_session_upgrade');
    try {
      const db = testDb.db;
      await db.$executeRaw`DROP TABLE "AuthSession"`;
      const user = await db.user.create({
        data: {
          username: 'existing-session-user',
          email: 'existing-session-user@example.test',
          password: 'fixture',
        },
      });
      const sql = require('node:fs').readFileSync(
        require('node:path').resolve(
          __dirname,
          '../prisma/migrations/20261225100000_auth_sessions/migration.sql',
        ),
        'utf8',
      );
      for (const statement of sql
        .split(';')
        .map((value: string) => value.trim())
        .filter(Boolean)) {
        await db.$executeRawUnsafe(statement);
      }
      expect(await db.user.findUnique({ where: { id: user.id } })).toEqual(
        user,
      );
      expect(await db.authSession.count()).toBe(0);
    } finally {
      await testDb.cleanup();
    }
  }, 30000);

  it('adds assessment timers to a populated schema without changing attempt history', async () => {
    const testDb = createIsolatedPostgresTestDb('assessment_timer_upgrade');
    try {
      const db = testDb.db;
      await db.$executeRaw`DROP TABLE "AssessmentTimer"`;
      const user = await db.user.create({
        data: { username: 'timed-upgrade', email: 'timed-upgrade@example.test', password: 'fixture' },
      });
      const assessment = await db.assessment.create({ data: { title: 'Existing timed assessment' } });
      const attempt = await db.assessmentAttempt.create({
        data: { assessmentId: assessment.id, userId: user.id, score: 10, maxScore: 10, passed: true, answersJson: {} },
      });
      const sql = require('node:fs').readFileSync(
        require('node:path').resolve(__dirname, '../prisma/migrations/20261223100000_assessment_timers/migration.sql'),
        'utf8',
      );
      for (const statement of sql.split(';').map((value: string) => value.trim()).filter(Boolean)) {
        await db.$executeRawUnsafe(statement);
      }
      expect(await db.assessmentAttempt.findUnique({ where: { id: attempt.id } })).toEqual(attempt);
      expect(await db.assessmentTimer.count()).toBe(0);
    } finally {
      await testDb.cleanup();
    }
  }, 30000);

  it('idempotently backfills legacy admins and employees into HQ and enterprise roles', async () => {
    const testDb = createIsolatedPostgresTestDb('enterprise_backfill');
    try {
      const admin = await testDb.db.user.create({
        data: {
          username: 'legacy-admin',
          email: 'legacy-admin@test.invalid',
          password: 'test-hash',
          role: 'admin',
        },
      });
      const employee = await testDb.db.user.create({
        data: {
          username: 'legacy-user',
          email: 'legacy-user@test.invalid',
          password: 'test-hash',
        },
      });
      const sql = require('node:fs').readFileSync(
        require('node:path').resolve(
          __dirname,
          '../prisma/migrations/20261207130000_enterprise_org_rbac_users/migration.sql',
        ),
        'utf8',
      );
      const seeds = sql
        .slice(sql.indexOf('INSERT INTO "TenantConfig"'))
        .split('CREATE UNIQUE INDEX "Role_single_default"')[0];
      for (let attempt = 0; attempt < 2; attempt++) {
        for (const statement of seeds
          .split(';')
          .map((value) => value.trim())
          .filter(Boolean))
          await testDb.db.$executeRawUnsafe(statement);
      }
      const hq = await testDb.db.orgUnit.findUniqueOrThrow({
        where: { code: 'HQ' },
      });
      const get = (id: string) =>
        testDb.db.user.findUniqueOrThrow({
          where: { id },
          include: { userRoles: { include: { role: true } } },
        });
      const backfilledAdmin = await get(admin.id),
        backfilledEmployee = await get(employee.id);
      expect(backfilledAdmin.canAccessConsole).toBe(true);
      expect(backfilledAdmin.orgUnitId).toBe(hq.id);
      expect(backfilledAdmin.userRoles.map((link) => link.role.code)).toEqual([
        'system_admin',
      ]);
      expect(backfilledEmployee.orgUnitId).toBe(hq.id);
      expect(
        backfilledEmployee.userRoles.map((link) => link.role.code),
      ).toEqual(['employee']);
      expect(await testDb.db.role.count()).toBe(6);
    } finally {
      await testDb.cleanup();
    }
  }, 30000);
  it('deploys all tables cleanly, bootstraps default-academic, and is idempotent', async () => {
    const testDb = createIsolatedPostgresTestDb('migration');
    try {
      await testDb.db.$connect();

      const tables = await testDb.db.$queryRaw<Array<{ table_name: string }>>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = ${testDb.schemaName}
          AND table_type = 'BASE TABLE'
          AND table_name <> '_prisma_migrations'
        ORDER BY table_name ASC
      `;
      expect(tables.map((t) => t.table_name).sort()).toEqual(
        [...EXPECTED_TABLES].sort(),
      );

      const defaultOrg = await testDb.db.organization.findUnique({
        where: { id: 'default-academic' },
      });
      expect(defaultOrg).toMatchObject({
        id: 'default-academic',
        name: 'Academic Learning',
        mode: 'academic',
        modules: '["certifications"]',
      });

      // Re-running deploy must succeed cleanly without duplicating bootstrap data.
      expect(() => deployMigrations(testDb.databaseUrl)).not.toThrow();
      expect(
        await testDb.db.organization.count({
          where: { id: 'default-academic' },
        }),
      ).toBe(1);
    } finally {
      await testDb.cleanup();
    }
  }, 30000);
});
