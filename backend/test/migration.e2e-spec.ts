import {
  createIsolatedPostgresTestDb,
  deployMigrations,
} from './postgres-test-db';

const EXPECTED_TABLES = [
  'SiteSettings',
  'NotificationSettings',
  'CertificateTemplate',
  'SurveyTemplate',
  'Announcement',
  'Question',
  'QuestionTag',
  'Assessment',
  'AssessmentQuestion',
  'CourseAssessmentLink',
  'AssessmentAssignment',
  'AssessmentAttempt',
  'LearningProgram',
  'LearningProgramCourse',
  'CourseAssignmentRule',
  'EnrollmentRequest',
  'AiUsageLog',
  'AuditLog',
  'Certificate',
  'Course',
  'CourseTag',
  'Department',
  'Enrollment',
  'Invitation',
  'Lesson',
  'Membership',
  'MediaFolder',
  'MediaAsset',
  'Notification',
  'Organization',
  'OrgUnit',
  'QuizAttempt',
  'Role',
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
