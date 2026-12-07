import { createIsolatedPostgresTestDb, deployMigrations } from './postgres-test-db';

const EXPECTED_TABLES = [
  'Certificate',
  'Course',
  'Department',
  'Enrollment',
  'Invitation',
  'Lesson',
  'Membership',
  'Notification',
  'Organization',
  'QuizAttempt',
  'Team',
  'TeamMember',
  'TrainingAssignment',
  'TrainingCycle',
  'User',
  'VideoProgress',
];

describe('postgresql migrations', () => {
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
      expect(tables.map(t => t.table_name)).toEqual(EXPECTED_TABLES);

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
      expect(await testDb.db.organization.count({ where: { id: 'default-academic' } })).toBe(1);
    } finally {
      await testDb.cleanup();
    }
  }, 30000);
});
