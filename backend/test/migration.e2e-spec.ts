import { randomBytes } from 'crypto';
import { createServer, connect as netConnect } from 'net';
import { PrismaService } from '../src/prisma/prisma.service';
import { runAutoMigrations } from '../src/prisma/auto-migrate';
import {
  buildSchemaDatabaseUrl,
  createIsolatedPostgresTestDb,
  deployMigrations,
  resolveBaseDatabaseUrl,
} from './postgres-test-db';

const EXPECTED_TABLES = [
  'DailyLearningActivity',
  'AiUsageLog',
  'Announcement',
  'Assessment',
  'AssessmentAssignment',
  'AssessmentAttempt',
  'AssessmentAttemptGrant',
  'AssessmentQuestion',
  'AssessmentTimer',
  'AssessmentVersion',
  'AssessmentVersionQuestion',
  'AssignmentChangePreview',
  'AssignmentChangePreviewItem',
  'AssignmentOperation',
  'AssignmentOperationItem',
  'AssignmentPreviewSlot',
  'AssignmentReconciliationRequest',
  'AuditLog',
  'AuthSession',
  'Certificate',
  'CertificateSnapshot',
  'CertificateSnapshotAsset',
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
  'EnrollmentSource',
  'FrozenAsset',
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
  'OperationIdempotency',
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

  it('serializes concurrent runAutoMigrations contenders on the same disposable schema', async () => {
    const schemaName = `e2e_concurrent_${randomBytes(6).toString('hex')}`;
    const databaseUrl = buildSchemaDatabaseUrl(resolveBaseDatabaseUrl(), schemaName);
    const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
    try {
      await db.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
      const [first, second] = await Promise.all([
        runAutoMigrations({ enabled: true, databaseUrl, retries: 2, retryDelayMs: 100 }),
        runAutoMigrations({ enabled: true, databaseUrl, retries: 2, retryDelayMs: 100 }),
      ]);
      expect(first.ran).toBe(true);
      expect(second.ran).toBe(true);
      const migrations = await db.$queryRaw<Array<{ migration_name: string; finished_at: Date | null }>>`
        SELECT migration_name, finished_at FROM "_prisma_migrations"
      `;
      expect(migrations.length).toBeGreaterThan(0);
      expect(migrations.every((m) => m.finished_at !== null)).toBe(true);
      expect(
        await db.organization.count({ where: { id: 'default-academic' } }),
      ).toBe(1);
    } finally {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await db.$disconnect();
    }
  }, 45000);

  it('fails observably and redacts credentials on insufficient DB privileges', async () => {
    const testDb = createIsolatedPostgresTestDb('low_priv');
    const roleName = `lowpriv_${randomBytes(4).toString('hex')}`;
    const rolePassword = `SecretPass_${randomBytes(6).toString('hex')}`;
    const parsed = new URL(testDb.databaseUrl);
    parsed.username = roleName;
    parsed.password = rolePassword;
    const lowPrivUrl = parsed.toString();
    try {
      await testDb.db.$executeRawUnsafe(`CREATE ROLE "${roleName}" LOGIN PASSWORD '${rolePassword}'`);
      await testDb.db.$executeRawUnsafe(`REVOKE ALL ON SCHEMA "${testDb.schemaName}" FROM PUBLIC`);
      await testDb.db.$executeRawUnsafe(`GRANT USAGE ON SCHEMA "${testDb.schemaName}" TO "${roleName}"`);
      await testDb.db.$executeRaw`DROP TABLE "AuthSession"`;

      let caught: Error | undefined;
      try {
        await runAutoMigrations({
          enabled: true,
          databaseUrl: lowPrivUrl,
          retries: 1,
          retryDelayMs: 50,
        });
      } catch (err) {
        caught = err as Error;
      }
      expect(caught).toBeDefined();
      expect(caught!.message).not.toContain(rolePassword);
    } finally {
      await testDb.db.$executeRawUnsafe(`DROP ROLE IF EXISTS "${roleName}"`).catch(() => undefined);
      await testDb.cleanup();
    }
  }, 30000);

  it('exhausts bounded retries on unreachable DB and redacts credentials', async () => {
    const unreachableUrl = 'postgresql://postgres:secret_pw_999@127.0.0.1:59999/lets_learn?schema=public';
    const start = Date.now();
    let caught: Error | undefined;
    try {
      await runAutoMigrations({
        enabled: true,
        databaseUrl: unreachableUrl,
        retries: 2,
        retryDelayMs: 50,
      });
    } catch (err) {
      caught = err as Error;
    }
    const elapsed = Date.now() - start;
    expect(caught).toBeDefined();
    expect(caught!.message).not.toContain('secret_pw_999');
    expect(elapsed).toBeGreaterThanOrEqual(80);
  }, 30000);

  it('recovers when an unavailable database becomes reachable within the retry window', async () => {
    const schemaName = `e2e_recover_${randomBytes(6).toString('hex')}`;
    const baseUrl = resolveBaseDatabaseUrl();
    const pgTarget = new URL(baseUrl);
    const pgHost = pgTarget.hostname;
    const pgPort = Number(pgTarget.port || 5432);

    const probe = createServer();
    await new Promise<void>((resolveProbe) => probe.listen(0, '127.0.0.1', resolveProbe));
    const proxyPort = (probe.address() as { port: number }).port;
    await new Promise<void>((resolveClose) => probe.close(() => resolveClose()));

    const proxyUrl = new URL(buildSchemaDatabaseUrl(baseUrl, schemaName));
    proxyUrl.hostname = '127.0.0.1';
    proxyUrl.port = String(proxyPort);

    const sockets = new Set<import('net').Socket>();
    let rejectedFirst = false;
    const server = createServer((client) => {
      if (!rejectedFirst) {
        rejectedFirst = true;
        client.destroy();
        return;
      }
      sockets.add(client);
      const upstream = netConnect(pgPort, pgHost);
      sockets.add(upstream);
      client.pipe(upstream);
      upstream.pipe(client);
      const cleanup = () => {
        sockets.delete(client);
        sockets.delete(upstream);
        client.destroy();
        upstream.destroy();
      };
      client.on('error', cleanup);
      upstream.on('error', cleanup);
      client.on('close', cleanup);
      upstream.on('close', cleanup);
    });
    await new Promise<void>((resolveListen) =>
      server.listen(proxyPort, '127.0.0.1', resolveListen),
    );

    const cleanupDb = new PrismaService({
      datasources: { db: { url: buildSchemaDatabaseUrl(baseUrl, schemaName) } },
    });
    try {
      const result = await runAutoMigrations({
        enabled: true,
        databaseUrl: proxyUrl.toString(),
        retries: 5,
        retryDelayMs: 500,
      });
      expect(result.ran).toBe(true);
      expect(result.attempts).toBeGreaterThanOrEqual(2);
      expect(
        await cleanupDb.organization.count({ where: { id: 'default-academic' } }),
      ).toBe(1);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise<void>((res) => server.close(() => res()));
      await cleanupDb
        .$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`)
        .catch(() => undefined);
      await cleanupDb.$disconnect();
    }
  }, 30000);

  it('retries and recovers when a blocked migration releases Prisma advisory lock', async () => {
    const testDb = createIsolatedPostgresTestDb('lock_timeout');
    const lockDb = new PrismaService({
      datasources: { db: { url: testDb.databaseUrl } },
    });
    try {
      await lockDb.$connect();
      let lockReady!: () => void;
      const lockAcquired = new Promise<void>((res) => {
        lockReady = res;
      });
      const lockHolder = lockDb.$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe('SELECT pg_advisory_lock(72707369)');
          lockReady();
          await new Promise((res) => setTimeout(res, 13_000));
          await tx.$executeRawUnsafe('SELECT pg_advisory_unlock(72707369)');
        },
        { timeout: 20_000 },
      );
      await lockAcquired;
      const result = await runAutoMigrations({
        enabled: true,
        databaseUrl: testDb.databaseUrl,
        retries: 2,
        retryDelayMs: 2000,
      });
      await lockHolder;
      expect(result.ran).toBe(true);
      expect(result.attempts).toBeGreaterThanOrEqual(2);
    } finally {
      await lockDb.$disconnect();
      await testDb.cleanup();
    }
  }, 45000);

  it('produces an observable safe outcome when two contenders race on a nonexistent schema', async () => {
    const schemaName = `e2e_cold_race_${randomBytes(6).toString('hex')}`;
    const databaseUrl = buildSchemaDatabaseUrl(resolveBaseDatabaseUrl(), schemaName);
    const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
    try {
      const outcomes = await Promise.allSettled([
        runAutoMigrations({ enabled: true, databaseUrl, retries: 1, retryDelayMs: 200 }),
        runAutoMigrations({ enabled: true, databaseUrl, retries: 1, retryDelayMs: 200 }),
      ]);
      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled');
      const rejected = outcomes.filter(
        (o): o is PromiseRejectedResult => o.status === 'rejected',
      );
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);
      for (const failure of rejected) {
        const msg = String(failure.reason?.message ?? failure.reason);
        expect(msg).not.toContain(new URL(databaseUrl).password);
      }
      const migrations = await db.$queryRaw<Array<{ migration_name: string; finished_at: Date | null }>>`
        SELECT migration_name, finished_at FROM "_prisma_migrations"
      `;
      expect(migrations.length).toBeGreaterThan(0);
      expect(migrations.every((m) => m.finished_at !== null)).toBe(true);
      expect(
        await db.organization.count({ where: { id: 'default-academic' } }),
      ).toBe(1);
    } finally {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await db.$disconnect();
    }
  }, 45000);
});
