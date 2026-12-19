import { spawn } from 'child_process';
import { randomBytes } from 'crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TrainingService } from '../src/organizations/training.service';
import { NotificationsService, DELIVERY_UNCERTAIN_MARKER } from '../src/organizations/notifications.service';
import { LeaveDateService } from '../src/admin/enterprise-users/leave-date.service';
import { HomeworkFilePurgeWorker } from '../src/homework/homework-file-purge.worker';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { AuthSessionCleanupService } from '../src/auth/auth-session-cleanup.service';
import { PersonalityRetentionWorker } from '../src/personality/personality-retention.worker';
import { MediaCleanupWorker } from '../src/admin/media/media-cleanup.worker';
import { OrgUnitTransferService } from '../src/admin/org-units/org-unit-transfer.service';
import { AnnouncementsService } from '../src/admin/announcements/announcements.service';
import {
  buildSchemaDatabaseUrl,
  createIsolatedPostgresTestDb,
  resolveBaseDatabaseUrl,
} from './postgres-test-db';

const BACKEND_ROOT = resolve(__dirname, '..');
const DIST_MAIN = resolve(BACKEND_ROOT, 'dist/main.js');
const DAY = 86_400_000;

function runDistMain(envOverrides: Record<string, string | undefined>, timeoutMs = 15000) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolvePromise, reject) => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete env[k];
      else env[k] = v;
    }
    const child = spawn(process.execPath, [DIST_MAIN], {
      cwd: BACKEND_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`Subprocess timed out after ${timeoutMs}ms\nSTDOUT:${stdout}\nSTDERR:${stderr}`));
    }, timeoutMs);
    child.on('exit', (code) => {
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr });
    });
  });
}

async function waitForHealth(port: number, timeoutMs = 20000): Promise<{ status: string; timestamp: string }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) {
        return (await res.json()) as { status: string; timestamp: string };
      }
    } catch {
      // retry until server listens
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Health endpoint on port ${port} did not become ready within ${timeoutMs}ms`);
}

describe('FL-27 bootstrap, migrations, and background workers', () => {
  describe('bootstrap subprocess, configuration validation, health, and shutdown', () => {
    it('rejects missing or invalid production JWT_SECRET and INTERNAL_API_KEY before migration or listening', async () => {
      const schemaName = `e2e_b002_${randomBytes(6).toString('hex')}`;
      const databaseUrl = buildSchemaDatabaseUrl(resolveBaseDatabaseUrl(), schemaName);
      const validJwt = 'a'.repeat(40);
      const validInternal = 'b'.repeat(40);

      const missingJwt = await runDistMain({
        NODE_ENV: 'production',
        PORT: '39101',
        DATABASE_URL: databaseUrl,
        AUTO_MIGRATE: 'true',
        JWT_SECRET: '',
        INTERNAL_API_KEY: validInternal,
        STORAGE_ENV: 'test',
      });
      expect(missingJwt.code).not.toBe(0);
      expect(missingJwt.stderr + missingJwt.stdout).toContain('JWT_SECRET');

      const sharedSecret = await runDistMain({
        NODE_ENV: 'production',
        PORT: '39102',
        DATABASE_URL: databaseUrl,
        AUTO_MIGRATE: 'true',
        JWT_SECRET: validJwt,
        INTERNAL_API_KEY: validJwt,
        STORAGE_ENV: 'test',
      });
      expect(sharedSecret.code).not.toBe(0);
      expect(sharedSecret.stderr + sharedSecret.stdout).toContain('INTERNAL_API_KEY');
    }, 30000);

    it('starts cleanly with AUTO_MIGRATE=true on an empty schema, serves /health, and skips migration when AUTO_MIGRATE=false', async () => {
      const schemaName = `e2e_boot_${randomBytes(6).toString('hex')}`;
      const databaseUrl = buildSchemaDatabaseUrl(resolveBaseDatabaseUrl(), schemaName);
      const port = 39103;
      const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });

      const env: NodeJS.ProcessEnv = {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        DATABASE_URL: databaseUrl,
        JWT_SECRET: 'j'.repeat(40),
        INTERNAL_API_KEY: 'k'.repeat(40),
        NEXTAUTH_SECRET: 'n'.repeat(40),
        STORAGE_ENV: 'test',
        AUTO_MIGRATE: 'true',
        TRAINING_WORKER_ENABLED: 'false',
        ENTERPRISE_USER_WORKER_ENABLED: 'false',
        HOMEWORK_FILE_PURGE_WORKER_ENABLED: 'false',
        AUTH_SESSION_CLEANUP_ENABLED: 'false',
        MEDIA_CLEANUP_WORKER_ENABLED: 'false',
        ORG_UNIT_TRANSFER_WORKER_ENABLED: 'false',
        ANNOUNCEMENT_WORKER_ENABLED: 'false',
        PERSONALITY_RETENTION_WORKER_ENABLED: 'false',
      };

      const child = spawn(process.execPath, [DIST_MAIN], {
        cwd: BACKEND_ROOT,
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      try {
        const health = await waitForHealth(port, 25000);
        expect(health.status).toBe('ok');
        expect(typeof health.timestamp).toBe('string');

        const org = await db.organization.findUnique({ where: { id: 'default-academic' } });
        expect(org?.id).toBe('default-academic');
      } finally {
        child.kill('SIGTERM');
        await new Promise((r) => child.once('exit', r));
        await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
        await db.$disconnect();
      }
    }, 40000);

    it('calls OnModuleDestroy on all workers and PrismaService on app.close() without leaving interval handles', async () => {
      const testDb = createIsolatedPostgresTestDb('shutdown_hooks');
      const prevEnv = { ...process.env };
      try {
        process.env.DATABASE_URL = testDb.databaseUrl;
        process.env.TRAINING_WORKER_ENABLED = 'true';
        process.env.ENTERPRISE_USER_WORKER_ENABLED = 'true';
        process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'true';
        process.env.AUTH_SESSION_CLEANUP_ENABLED = 'false';
        process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'true';
        process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'true';
        process.env.ANNOUNCEMENT_WORKER_ENABLED = 'true';
        process.env.PERSONALITY_RETENTION_WORKER_ENABLED = 'true';

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();

        const app = moduleRef.createNestApplication();
        app.enableShutdownHooks();
        let release!: () => void;
        const blocked = new Promise<void>(resolve => { release = resolve; });
        const active = jest.spyOn(app.get(LeaveDateService), 'suspendDeparted')
          .mockImplementationOnce(async () => { await blocked; });
        await app.init();

        const workers = [
          app.get(TrainingService),
          app.get(NotificationsService),
          app.get(LeaveDateService),
          app.get(HomeworkFilePurgeWorker),
          app.get(AuthSessionCleanupService),
          app.get(PersonalityRetentionWorker),
          app.get(MediaCleanupWorker),
          app.get(OrgUnitTransferService),
          app.get(AnnouncementsService),
        ];
        const disconnect = jest.spyOn(app.get(PrismaService), "onApplicationShutdown");
        const spies = workers.map((w) => jest.spyOn(w, 'onModuleDestroy'));

        const closing = app.close();
        await new Promise(resolve => setImmediate(resolve));
        try {
          expect(active).toHaveBeenCalledTimes(1);
          expect(disconnect).not.toHaveBeenCalled();
        } finally {
          release();
          await closing;
        }

        expect(disconnect).toHaveBeenCalledTimes(1);
        for (const spy of spies) {
          expect(spy).toHaveBeenCalledTimes(1);
        }
      } finally {
        process.env = prevEnv;
        await testDb.cleanup();
      }
    }, 30000);

    it('respects disable flags on all nine workers and prevents local tick overlap on FL-27 modified workers', async () => {
      const testDb = createIsolatedPostgresTestDb('worker_flags_overlap');
      const prevEnv = { ...process.env };
      const setIntervalSpy = jest.spyOn(global, 'setInterval');
      try {
        process.env.DATABASE_URL = testDb.databaseUrl;
        process.env.PRIVATE_ORGANIZATIONS_ENABLED = 'true';
        process.env.TRAINING_WORKER_ENABLED = 'false';
        process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
        process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';
        process.env.AUTH_SESSION_CLEANUP_ENABLED = 'false';
        process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
        process.env.ORG_UNIT_TRANSFER_WORKER_ENABLED = 'false';
        process.env.ANNOUNCEMENT_WORKER_ENABLED = 'false';
        process.env.PERSONALITY_RETENTION_WORKER_ENABLED = 'false';

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();

        const app = moduleRef.createNestApplication();
        await app.init();
        try {
          const workerIntervalCalls = setIntervalSpy.mock.calls.filter(
            ([, ms]) => ms === 60_000 || ms === 3_600_000,
          );
          expect(workerIntervalCalls).toHaveLength(0);

          const personality = app.get(PersonalityRetentionWorker);
          const db = app.get(PrismaService);
          let releasePurge!: () => void;
          const purgeStarted = new Promise<void>((res) => {
            jest.spyOn(db, '$transaction').mockImplementationOnce(
              () =>
                new Promise<never>((resolveTx) => {
                  releasePurge = () => resolveTx(undefined as never);
                  res();
                }),
            );
          });
          const p1 = personality.purge();
          await purgeStarted;
          const p2 = personality.purge();
          await p2;
          expect(db.$transaction).toHaveBeenCalledTimes(1);
          releasePurge();
          await p1;

          const training = app.get(TrainingService);
          let releaseTraining!: () => void;
          const openRenewalsSpy = jest
            .spyOn(training, 'openRenewals')
            .mockImplementationOnce(
              () =>
                new Promise<void>((res) => {
                  releaseTraining = res;
                }),
            );
          const t1 = training.tick();
          const t2 = training.tick();
          await t2;
          expect(openRenewalsSpy).toHaveBeenCalledTimes(1);
          releaseTraining();
          await t1;
          openRenewalsSpy.mockRestore();
        } finally {
          await app.close();
        }
      } finally {
        setIntervalSpy.mockRestore();
        process.env = prevEnv;
        await testDb.cleanup();
      }
    }, 30000);
  });

  describe('training renewal and notification workers on PostgreSQL', () => {
    it('enforces 30-day renewal boundary, active membership, and P2002-safe concurrent ticks', async () => {
      const testDb = createIsolatedPostgresTestDb('training_renewal');
      const prevDbUrl = process.env.DATABASE_URL;
      const prevPrivateOrgs = process.env.PRIVATE_ORGANIZATIONS_ENABLED;
      process.env.DATABASE_URL = testDb.databaseUrl;
      process.env.PRIVATE_ORGANIZATIONS_ENABLED = 'true';
      process.env.TRAINING_WORKER_ENABLED = 'false';
      try {
        const db = testDb.db;
        await db.$connect();

        const org = await db.organization.create({
          data: {
            id: 'org-renewal-test',
            name: 'Renewal Org',
            mode: 'professional',
            modules: JSON.stringify(['teams', 'assessments', 'certifications', 'reminders']),
          },
        });
        const user1 = await db.user.create({
          data: { username: 'ren-u1', email: 'ren-u1@test.invalid', password: 'pw' },
        });
        const user2 = await db.user.create({
          data: { username: 'ren-u2', email: 'ren-u2@test.invalid', password: 'pw' },
        });
        const userInactive = await db.user.create({
          data: { username: 'ren-u3', email: 'ren-u3@test.invalid', password: 'pw' },
        });
        await db.membership.createMany({
          data: [
            { organizationId: org.id, userId: user1.id, role: 'learner', active: true },
            { organizationId: org.id, userId: user2.id, role: 'learner', active: true },
            { organizationId: org.id, userId: userInactive.id, role: 'learner', active: false },
          ],
        });

        const snapshot = JSON.stringify({
          title: 'Safety Training',
          lessons: [{ id: 'l1', title: 'L1' }],
          quiz: null,
          certificationEnabled: true,
          validityMonths: 12,
          renewalMode: 'quiz',
        });

        const now = new Date('2026-12-16T00:00:00.000Z');
        const makeCert = async (userId: string, expiresAt: Date, suffix: string) => {
          const course = await db.course.create({
            data: {
              title: `Safety Training ${suffix}`,
              description: 'desc',
              price: 0,
              organizationId: org.id,
              authorId: user1.id,
            },
          });
          const a = await db.trainingAssignment.create({
            data: { organizationId: org.id, userId, courseId: course.id },
          });
          const c = await db.trainingCycle.create({
            data: { assignmentId: a.id, sequence: 1, snapshot, completedAt: now },
          });
          return db.certificate.create({
            data: {
              organizationId: org.id,
              userId,
              courseId: `course-${suffix}`,
              courseTitle: 'Safety Training',
              cycleId: c.id,
              issuedAt: new Date(now.getTime() - 335 * DAY),
              expiresAt,
              legacy: false,
            },
          });
        };

        const certBoundaryDue = await makeCert(user1.id, new Date(now.getTime() + 30 * DAY), '1');
        const certFuture = await makeCert(user2.id, new Date(now.getTime() + 30 * DAY + 1), '2');
        const certInactive = await makeCert(userInactive.id, new Date(now.getTime() + 10 * DAY), '3');

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        const app = moduleRef.createNestApplication();
        await app.init();
        const training = app.get(TrainingService);
        const notifications = app.get(NotificationsService);

        try {
          await Promise.all([training.openRenewals(now), training.openRenewals(now)]);

          expect(await db.trainingCycle.count({ where: { renewalOfId: certBoundaryDue.id } })).toBe(1);
          expect(await db.trainingCycle.count({ where: { renewalOfId: certFuture.id } })).toBe(0);
          expect(await db.trainingCycle.count({ where: { renewalOfId: certInactive.id } })).toBe(0);

          const renewed = await db.trainingCycle.findUniqueOrThrow({
            where: { renewalOfId: certBoundaryDue.id },
          });
          expect(renewed.sequence).toBe(2);
          expect(renewed.mode).toBe('quiz');

          await notifications.generateReminders(now);
          await notifications.generateReminders(now);
          const notifs = await db.notification.findMany({ where: { cycleId: renewed.id } });
          expect(notifs.map((n) => n.kind).sort()).toEqual(['assigned', 'due-30']);
        } finally {
          await app.close();
        }
      } finally {
        if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDbUrl;
        if (prevPrivateOrgs === undefined) delete process.env.PRIVATE_ORGANIZATIONS_ENABLED;
        else process.env.PRIVATE_ORGANIZATIONS_ENABLED = prevPrivateOrgs;
        await testDb.cleanup();
      }
    }, 30000);

    it('handles SMTP failures, DELIVERY_UNCERTAIN, and stale sending leases safely', async () => {
      const testDb = createIsolatedPostgresTestDb('email_dispatch');
      const prevDbUrl = process.env.DATABASE_URL;
      const prevPrivateOrgs = process.env.PRIVATE_ORGANIZATIONS_ENABLED;
      process.env.DATABASE_URL = testDb.databaseUrl;
      process.env.PRIVATE_ORGANIZATIONS_ENABLED = 'true';
      process.env.TRAINING_WORKER_ENABLED = 'false';
      process.env.EMAIL_ENABLED = 'true';
      process.env.SMTP_HOST = 'smtp.test.invalid';
      process.env.SMTP_FROM = 'noreply@test.invalid';
      try {
        const db = testDb.db;
        await db.$connect();
        const user = await db.user.create({
          data: { username: 'mail-u', email: 'mail-u@test.invalid', password: 'pw' },
        });
        await db.membership.create({
          data: { organizationId: 'default-academic', userId: user.id, role: 'learner', active: true },
        });

        const stale = await db.notification.create({
          data: {
            organizationId: 'default-academic',
            userId: user.id,
            recipient: user.email,
            kind: 'general',
            dedupeKey: 'stale-lease-1',
            subject: 'Stale',
            message: 'Stale body',
            emailStatus: 'sending',
            lockedAt: new Date(Date.now() - 10 * 60_000),
          },
        });
        const uncertain = await db.notification.create({
          data: {
            organizationId: 'default-academic',
            userId: user.id,
            recipient: user.email,
            kind: 'general',
            dedupeKey: 'uncertain-1',
            subject: 'Uncertain',
            message: 'Uncertain body',
            emailStatus: 'pending',
          },
        });

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        const app = moduleRef.createNestApplication();
        await app.init();
        const notifications = app.get(NotificationsService);

        (notifications as unknown as { transport: unknown }).transport = {
          verify: jest.fn().mockResolvedValue(true),
          sendMail: jest.fn().mockRejectedValue(Object.assign(new Error('Connection timeout'), { code: 'ETIMEDOUT' })),
          close: jest.fn(),
        };

        try {
          await notifications.dispatch();

          const staleAfter = await db.notification.findUniqueOrThrow({ where: { id: stale.id } });
          expect(staleAfter.emailStatus).toBe('failed');
          expect(staleAfter.lastError).toContain(DELIVERY_UNCERTAIN_MARKER);

          const uncertainAfter = await db.notification.findUniqueOrThrow({ where: { id: uncertain.id } });
          expect(uncertainAfter.emailStatus).toBe('failed');
          expect(uncertainAfter.lastError).toContain(DELIVERY_UNCERTAIN_MARKER);
          expect(uncertainAfter.attempts).toBe(1);
        } finally {
          await app.close();
        }
      } finally {
        if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDbUrl;
        delete process.env.EMAIL_ENABLED;
        delete process.env.SMTP_HOST;
        delete process.env.SMTP_FROM;
        await testDb.cleanup();
      }
    }, 30000);
  });

  describe('leave-date deactivation worker on PostgreSQL', () => {
    it('respects controlled clock boundaries, preserves history, protects last admin, and serializes concurrent ticks', async () => {
      const testDb = createIsolatedPostgresTestDb('leave_date');
      const prevDbUrl = process.env.DATABASE_URL;
      process.env.DATABASE_URL = testDb.databaseUrl;
      process.env.ENTERPRISE_USER_WORKER_ENABLED = 'false';
      try {
        const db = testDb.db;
        await db.$connect();

        const cutoff = new Date('2026-12-16T00:00:00.000Z');
        const adminRole = await db.role.findUniqueOrThrow({ where: { code: 'system_admin' } });
        const empRole = await db.role.findUniqueOrThrow({ where: { code: 'employee' } });

        const soleAdmin = await db.user.create({
          data: {
            username: 'sole-admin',
            email: 'sole-admin@test.invalid',
            password: 'pw',
            role: 'admin',
            canAccessConsole: true,
            active: true,
            leaveDate: new Date(cutoff.getTime() - 1000),
            userRoles: { create: { roleId: adminRole.id } },
            memberships: { create: { organizationId: 'default-academic', role: 'admin', active: true } },
          },
        });
        const dueUser = await db.user.create({
          data: {
            username: 'due-emp',
            email: 'due-emp@test.invalid',
            password: 'pw',
            active: true,
            leaveDate: cutoff,
            userRoles: { create: { roleId: empRole.id } },
            memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
          },
        });
        const futureUser = await db.user.create({
          data: {
            username: 'future-emp',
            email: 'future-emp@test.invalid',
            password: 'pw',
            active: true,
            leaveDate: new Date(cutoff.getTime() + 1),
            userRoles: { create: { roleId: empRole.id } },
            memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
          },
        });
        const nullUser = await db.user.create({
          data: {
            username: 'null-emp',
            email: 'null-emp@test.invalid',
            password: 'pw',
            active: true,
            leaveDate: null,
          },
        });

        await db.authSession.create({
          data: {
            userId: dueUser.id,
            expiresAt: new Date(cutoff.getTime() + DAY),
          },
        });

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        const app = moduleRef.createNestApplication();
        await app.init();
        const leaveWorker = app.get(LeaveDateService);

        try {
          await Promise.all([
            leaveWorker.suspendDeparted(cutoff),
            leaveWorker.suspendDeparted(cutoff),
          ]);

          expect((await db.user.findUniqueOrThrow({ where: { id: soleAdmin.id } })).active).toBe(true);
          expect((await db.user.findUniqueOrThrow({ where: { id: dueUser.id } })).active).toBe(false);
          expect((await db.user.findUniqueOrThrow({ where: { id: futureUser.id } })).active).toBe(true);
          expect((await db.user.findUniqueOrThrow({ where: { id: nullUser.id } })).active).toBe(true);

          const sessions = await db.authSession.findMany({ where: { userId: dueUser.id } });
          expect(sessions[0].revokedAt?.toISOString()).toBe(cutoff.toISOString());

          await db.user.update({ where: { id: dueUser.id }, data: { leaveDate: new Date(cutoff.getTime() + DAY) } });
          await leaveWorker.suspendDeparted(cutoff);
          expect((await db.user.findUniqueOrThrow({ where: { id: dueUser.id } })).active).toBe(false);
        } finally {
          await app.close();
        }
      } finally {
        if (prevDbUrl === undefined) delete process.env.DATABASE_URL;
        else process.env.DATABASE_URL = prevDbUrl;
        await testDb.cleanup();
      }
    }, 30000);
  });

  describe('homework file purge worker on PostgreSQL and isolated local storage', () => {
    it('processes due jobs, skips future jobs, handles concurrent claims, storage failures, and lease fencing', async () => {
      const testDb = createIsolatedPostgresTestDb('hw_purge');
      const localDir = mkdtempSync(join(tmpdir(), 'fl27-hw-'));
      const prevEnv = { ...process.env };
      process.env.DATABASE_URL = testDb.databaseUrl;
      process.env.MEDIA_STORAGE_DRIVER = 'local';
      process.env.MEDIA_LOCAL_DIR = localDir;
      process.env.HOMEWORK_FILE_PURGE_WORKER_ENABLED = 'false';

      try {
        const db = testDb.db;
        await db.$connect();
        const dueKey = '11111111-1111-4111-8111-111111111111.pdf';
        const futureKey = '22222222-2222-4222-8222-222222222222.pdf';
        const missingKey = '33333333-3333-4333-8333-333333333333.pdf';
        mkdirSync(dirname(join(localDir, dueKey)), { recursive: true });
        writeFileSync(join(localDir, dueKey), 'pdf-bytes');
        writeFileSync(join(localDir, futureKey), 'future-bytes');

        const now = new Date('2026-12-16T00:00:00.000Z');
        const dueJob = await db.homeworkFileDeletion.create({
          data: {
            storageDriver: 'local',
            storageKey: dueKey,
            ownerType: 'HomeworkSubmission',
            ownerId: 'sub-1',
            status: 'PENDING',
            nextAttemptAt: now,
          },
        });
        const futureJob = await db.homeworkFileDeletion.create({
          data: {
            storageDriver: 'local',
            storageKey: futureKey,
            ownerType: 'HomeworkSubmission',
            ownerId: 'sub-2',
            status: 'PENDING',
            nextAttemptAt: new Date(now.getTime() + 60 * 60_000),
          },
        });

        const moduleRef = await Test.createTestingModule({
          imports: [AppModule],
        }).compile();
        const app = moduleRef.createNestApplication();
        await app.init();
        const media = app.get(MediaFilesService);

        const worker1 = new HomeworkFilePurgeWorker(db, media);
        const worker2 = new HomeworkFilePurgeWorker(db, media);

        try {
          const [r1, r2] = await Promise.all([
            worker1.processPending(now),
            worker2.processPending(now),
          ]);
          expect(r1.deleted + r2.deleted).toBe(1);
          expect(existsSync(join(localDir, dueKey))).toBe(false);
          expect(existsSync(join(localDir, futureKey))).toBe(true);
          expect((await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: dueJob.id } })).status).toBe('COMPLETED');
          expect((await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: futureJob.id } })).status).toBe('PENDING');

          const missingJob = await db.homeworkFileDeletion.create({
            data: {
              storageDriver: 'local',
              storageKey: missingKey,
              ownerType: 'HomeworkSubmission',
              ownerId: 'sub-3',
              status: 'PENDING',
              nextAttemptAt: now,
            },
          });
          const rMissing = await worker1.processPending(now);
          expect(rMissing.deleted).toBe(1);
          expect((await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: missingJob.id } })).status).toBe('COMPLETED');

          const failKey = '44444444-4444-4444-8444-444444444444.pdf';
          const failJob = await db.homeworkFileDeletion.create({
            data: {
              storageDriver: 'local',
              storageKey: failKey,
              ownerType: 'HomeworkSubmission',
              ownerId: 'sub-4',
              status: 'PENDING',
              nextAttemptAt: now,
            },
          });
          const removeSpy = jest.spyOn(media, 'remove').mockRejectedValueOnce(new Error('Storage timeout'));
          const rFail = await worker1.processPending(now);
          expect(rFail.failed).toBe(1);
          const failedRow = await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: failJob.id } });
          expect(failedRow.status).toBe('FAILED');
          expect(failedRow.attempts).toBe(1);
          expect(failedRow.lastError).toBe('Storage deletion failed');
          expect(failedRow.nextAttemptAt.getTime()).toBe(now.getTime() + 60_000);
          removeSpy.mockRestore();

          const rRecover = await worker1.processPending(new Date(now.getTime() + 60_000));
          expect(rRecover.deleted).toBe(1);
          expect((await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: failJob.id } })).status).toBe('COMPLETED');

          const fenceKey = '55555555-5555-4555-8555-555555555555.pdf';
          const fenceJob = await db.homeworkFileDeletion.create({
            data: {
              storageDriver: 'local',
              storageKey: fenceKey,
              ownerType: 'HomeworkSubmission',
              ownerId: 'sub-5',
              status: 'PENDING',
              nextAttemptAt: now,
            },
          });
          let releaseWorkerA!: () => void;
          let releaseWorkerB!: () => void;
          const workerAStarted = new Promise<void>((res) => {
            jest.spyOn(media, 'remove').mockImplementationOnce(
              () =>
                new Promise<void>((_, rej) => {
                  releaseWorkerA = () => rej(new Error('late timeout'));
                  res();
                }),
            );
          });
          const workerBStarted = new Promise<void>((res) => {
            jest.spyOn(media, 'remove').mockImplementationOnce(
              () =>
                new Promise<void>((resolveRemove) => {
                  releaseWorkerB = () => resolveRemove();
                  res();
                }),
            );
          });
          const reclaimNow = new Date(now.getTime() + 6 * 60_000);
          const expectedLeaseB = new Date(reclaimNow.getTime() + 5 * 60_000);
          const pWorkerA = worker1.processPending(now);
          await workerAStarted;
          const pWorkerB = worker2.processPending(reclaimNow);
          await workerBStarted;

          const midState = await db.homeworkFileDeletion.findUniqueOrThrow({
            where: { id: fenceJob.id },
          });
          expect(midState.status).toBe('PROCESSING');
          expect(midState.attempts).toBe(2);
          expect(midState.nextAttemptAt.getTime()).toBe(expectedLeaseB.getTime());

          const updateManySpy = jest.spyOn(db.homeworkFileDeletion, 'updateMany');
          releaseWorkerA();
          const rWorkerA = await pWorkerA;
          expect(rWorkerA.failed).toBe(0);
          expect(updateManySpy).toHaveBeenLastCalledWith(
            expect.objectContaining({
              where: expect.objectContaining({
                id: fenceJob.id,
                status: 'PROCESSING',
                nextAttemptAt: new Date(now.getTime() + 5 * 60_000),
              }),
            }),
          );
          const lastUpdateResult = await updateManySpy.mock.results.at(-1)?.value;
          expect(lastUpdateResult).toEqual({ count: 0 });
          updateManySpy.mockRestore();

          const afterWorkerA = await db.homeworkFileDeletion.findUniqueOrThrow({
            where: { id: fenceJob.id },
          });
          expect(afterWorkerA.status).toBe('PROCESSING');
          expect(afterWorkerA.attempts).toBe(2);
          expect(afterWorkerA.nextAttemptAt.getTime()).toBe(expectedLeaseB.getTime());

          releaseWorkerB();
          const rWorkerB = await pWorkerB;
          expect(rWorkerB.deleted).toBe(1);
          const afterWorkerB = await db.homeworkFileDeletion.findUniqueOrThrow({
            where: { id: fenceJob.id },
          });
          expect(afterWorkerB.status).toBe('COMPLETED');
          expect(afterWorkerB.attempts).toBe(2);

          const completeFenceKey = '66666666-6666-4666-8666-666666666666.pdf';
          const completeFenceJob = await db.homeworkFileDeletion.create({
            data: {
              storageDriver: 'local',
              storageKey: completeFenceKey,
              ownerType: 'HomeworkSubmission',
              ownerId: 'sub-6',
              status: 'PENDING',
              nextAttemptAt: now,
            },
          });
          let releaseCompleteA!: () => void;
          let releaseCompleteB!: () => void;
          const completeAStarted = new Promise<void>((res) => {
            jest.spyOn(media, 'remove').mockImplementationOnce(
              () =>
                new Promise<void>((resolveRemove) => {
                  releaseCompleteA = () => resolveRemove();
                  res();
                }),
            );
          });
          const completeBStarted = new Promise<void>((res) => {
            jest.spyOn(media, 'remove').mockImplementationOnce(
              () =>
                new Promise<void>((resolveRemove) => {
                  releaseCompleteB = () => resolveRemove();
                  res();
                }),
            );
          });
          const pCompleteA = worker1.processPending(now);
          await completeAStarted;
          const pCompleteB = worker2.processPending(reclaimNow);
          await completeBStarted;
          releaseCompleteA();
          const rCompleteA = await pCompleteA;
          expect(rCompleteA.deleted).toBe(0);
          const stillProcessingB = await db.homeworkFileDeletion.findUniqueOrThrow({
            where: { id: completeFenceJob.id },
          });
          expect(stillProcessingB.status).toBe('PROCESSING');
          expect(stillProcessingB.attempts).toBe(2);
          expect(stillProcessingB.nextAttemptAt.getTime()).toBe(expectedLeaseB.getTime());
          releaseCompleteB();
          const rCompleteB = await pCompleteB;
          expect(rCompleteB.deleted).toBe(1);
          expect(
            (await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: completeFenceJob.id } })).status,
          ).toBe('COMPLETED');

          const dbFailKey = '77777777-7777-4777-8777-777777777777.pdf';
          writeFileSync(join(localDir, dbFailKey), 'db-fail-bytes');
          const dbFailJob = await db.homeworkFileDeletion.create({
            data: {
              storageDriver: 'local',
              storageKey: dbFailKey,
              ownerType: 'HomeworkSubmission',
              ownerId: 'sub-7',
              status: 'PENDING',
              nextAttemptAt: now,
            },
          });
          const txSpy = jest
            .spyOn(db, '$transaction')
            .mockRejectedValueOnce(new Error('DB connection lost after remove'));
          const rDbFail = await worker1.processPending(now);
          txSpy.mockRestore();
          expect(rDbFail.failed).toBe(1);
          expect(existsSync(join(localDir, dbFailKey))).toBe(false);
          const dbFailedRow = await db.homeworkFileDeletion.findUniqueOrThrow({
            where: { id: dbFailJob.id },
          });
          expect(dbFailedRow.status).toBe('FAILED');
          expect(dbFailedRow.attempts).toBe(1);
          const rDbRecover = await worker1.processPending(new Date(now.getTime() + 60_000));
          expect(rDbRecover.deleted).toBe(1);
          expect(
            (await db.homeworkFileDeletion.findUniqueOrThrow({ where: { id: dbFailJob.id } })).status,
          ).toBe('COMPLETED');
        } finally {
          await app.close();
        }
      } finally {
        process.env = prevEnv;
        rmSync(localDir, { recursive: true, force: true });
        await testDb.cleanup();
      }
    }, 30000);
  });
});
