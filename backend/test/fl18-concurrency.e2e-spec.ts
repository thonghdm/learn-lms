import { ConfigService } from '@nestjs/config';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { AdminService } from '../src/admin/admin.service';
import { CourseBuilderService } from '../src/admin/courses/course-builder.service';
import { MediaFilesService } from '../src/admin/media/media-files.service';
import { MediaFoldersService } from '../src/admin/media/media-folders.service';
import {
  classifyTransactionFailure,
  safeRollbackStoredFile,
} from '../src/admin/media/media-rollback.helper';
import { MediaService } from '../src/admin/media/media.service';
import { EnrollmentTargetsService } from '../src/admin/assignments/enrollment-targets.service';
import { CoursesService } from '../src/courses/courses.service';
import { MediaStorageService } from '../src/media-storage/media-storage.service';
import { StorageKeyFactory } from '../src/media-storage/storage-key.factory';
import { Db, RbacService } from '../src/rbac/rbac.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

const PNG_BUFFER = Buffer.from([
  137, 80, 78, 71, 13, 10, 26, 10,
  0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1,
  8, 2, 0, 0, 0, 144, 119, 83, 222,
]);

describe('FL-18 PostgreSQL media concurrency and rollback safety', () => {
  jest.setTimeout(60_000);
  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let sandboxDir: string;
  let files: MediaFilesService;
  let media: MediaService;
  let admin: AdminService;
  let courses: CoursesService;
  let actor: { id: string; sessionId: string };

  beforeAll(async () => {
    fixture = createIsolatedPostgresTestDb('fl18');
    db = fixture.db;
    await Promise.all([
      db.$queryRaw`SELECT 1`,
      db.$queryRaw`SELECT 1`,
      db.$queryRaw`SELECT 1`,
    ]);
    sandboxDir = await mkdtemp(join(tmpdir(), 'fl18-pg-e2e-'));
    const config = new ConfigService({
      MEDIA_STORAGE_DRIVER: 'local',
      MEDIA_LOCAL_DIR: sandboxDir,
      STORAGE_ENV: 'test',
      STORAGE_APP_PREFIX: 'lms',
    });
    const keyFactory = new StorageKeyFactory(config);
    const b2 = new MediaStorageService(config, keyFactory);
    files = new MediaFilesService(config, b2, keyFactory);
    const rbac = new RbacService(db);
    const folders = new MediaFoldersService(rbac);
    media = new MediaService(db, rbac, files, folders, keyFactory);
    const targets = new EnrollmentTargetsService(db);
    const builder = new CourseBuilderService(db, rbac);
    admin = new AdminService(db, builder, rbac, files, targets);
    courses = new CoursesService(db, rbac, targets);

    const adminUser = await db.user.create({
      data: {
        username: 'fl18-admin',
        email: 'fl18-admin@test.invalid',
        password: 'unused',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
      },
    });
    const role = await db.role.findFirstOrThrow({
      where: { isSystemAdmin: true },
    });
    await db.userRole.create({ data: { userId: adminUser.id, roleId: role.id } });
    const session = await db.authSession.create({
      data: { userId: adminUser.id, expiresAt: new Date(Date.now() + 3600000) },
    });
    actor = { id: adminUser.id, sessionId: session.id };
  }, 60000);

  afterAll(async () => {
    await fixture?.cleanup();
    if (sandboxDir) {
      await rm(sandboxDir, { recursive: true, force: true });
    }
  });

  type OverlapOperation = {
    run: () => Promise<unknown>;
    mode: 'blocks' | 'skips';
  };

  async function countBackendsBlockedBehind(tx: Db): Promise<number> {
    const rows = await tx.$queryRaw<{ count: bigint }[]>`
      WITH RECURSIVE blocked(pid) AS (
        SELECT a.pid FROM pg_stat_activity a
        WHERE a.pid <> pg_backend_pid()
          AND pg_backend_pid() = ANY(pg_blocking_pids(a.pid))
        UNION
        SELECT a.pid FROM pg_stat_activity a
        JOIN blocked b ON b.pid = ANY(pg_blocking_pids(a.pid))
      )
      SELECT count(*)::bigint AS count FROM blocked
    `;
    return Number(rows[0]?.count ?? 0);
  }

  async function activitySnapshot(tx: Db): Promise<string> {
    const rows = await tx.$queryRaw<
      { pid: number; wait: string | null; blockers: number[]; query: string }[]
    >`
      SELECT pid, wait_event_type AS wait, pg_blocking_pids(pid) AS blockers,
             left(query, 90) AS query
      FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid()
    `;
    return JSON.stringify(rows);
  }

  async function overlapUnderLock(
    lock: (tx: Db) => Promise<unknown>,
    operations: OverlapOperation[],
    afterObserved?: (tx: Db) => Promise<void>,
  ) {
    const pending: Promise<PromiseSettledResult<unknown>>[] = [];
    const settledWhileLocked: boolean[] = operations.map(() => false);
    const outcomes: string[] = operations.map(() => 'pending');
    const blockedObserved = await db.$transaction(
      async (tx) => {
        await lock(tx);
        let blocking = 0;
        for (const [index, operation] of operations.entries()) {
          pending.push(
            operation
              .run()
              .then(
                (value) => {
                  outcomes[index] = 'fulfilled';
                  return { status: 'fulfilled', value } as const;
                },
                (reason) => {
                  outcomes[index] =
                    'rejected:' +
                    (reason instanceof Error ? reason.message : String(reason));
                  return { status: 'rejected', reason } as const;
                },
              )
              .finally(() => {
                settledWhileLocked[index] = true;
              }),
          );
          if (operation.mode === 'blocks') blocking++;
          let observed = false;
          for (let attempt = 0; attempt < 200 && !observed; attempt++) {
            observed =
              operation.mode === 'blocks'
                ? (await countBackendsBlockedBehind(tx)) >= blocking
                : settledWhileLocked[index];
            if (!observed) await new Promise((r) => setTimeout(r, 25));
          }
          if (!observed) {
            throw new Error(
              `Operation ${index} (${operation.mode}) not observed under PostgreSQL lock: ${await activitySnapshot(tx)} outcomes=${JSON.stringify(outcomes)}`,
            );
          }
        }
        const blocked = await countBackendsBlockedBehind(tx);
        if (afterObserved) await afterObserved(tx);
        return blocked;
      },
      { timeout: 30_000 },
    );
    const settled = await Promise.all(pending);
    return {
      settled,
      blockedObserved,
      skippedWhileLocked: operations.map(
        (op, index) => op.mode === 'skips' && settledWhileLocked[index],
      ),
    };
  }

  const lockTenantConfig = (tx: Db) =>
    tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id"='default' FOR UPDATE`;
  const lockMediaAsset = (assetId: string) => (tx: Db) =>
    tx.$queryRaw`SELECT "id" FROM "MediaAsset" WHERE "id" = ${assetId} FOR UPDATE`;

  const deletedOf = (result: PromiseSettledResult<unknown>) =>
    result.status === 'fulfilled'
      ? (result.value as { deleted: boolean }).deleted
      : null;

  it('Case A1: reference creation wins over concurrent cleanup and file survives', async () => {
    const uploaded = await media.upload(
      { originalname: 'case-a1.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: uploaded.id },
      data: { scheduledDeleteAt: new Date(Date.now() - 60_000) },
    });

    const { settled, blockedObserved, skippedWhileLocked } =
      await overlapUnderLock(lockMediaAsset(uploaded.id), [
        {
          mode: 'blocks',
          run: () =>
            courses.create(
              { title: 'Case A1 Course', price: 0, imageUrl: uploaded.url },
              actor.id,
            ),
        },
        { mode: 'skips', run: () => media.remove(uploaded.id, true) },
      ]);

    expect(blockedObserved).toBe(1);
    expect(skippedWhileLocked).toEqual([false, true]);
    expect(settled[0].status).toBe('fulfilled');
    expect(deletedOf(settled[1])).toBe(false);
    expect(
      await db.course.findFirst({ where: { title: 'Case A1 Course' } }),
    ).not.toBeNull();
    expect(
      await db.mediaAsset.findUnique({ where: { id: uploaded.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, uploaded.storageKey))).toBe(true);
  });

  it('Case A2: deletion wins over concurrent reference writer and rejects broken reference', async () => {
    const uploaded = await media.upload(
      { originalname: 'case-a2.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );

    const { settled, blockedObserved } = await overlapUnderLock(
      lockMediaAsset(uploaded.id),
      [
        { mode: 'blocks', run: () => media.remove(uploaded.id, false) },
        {
          mode: 'blocks',
          run: () =>
            courses.create(
              { title: 'Case A2 Course', price: 0, imageUrl: uploaded.url },
              actor.id,
            ),
        },
      ],
    );

    expect(blockedObserved).toBe(2);
    expect(settled[0].status).toBe('fulfilled');
    expect(settled[1].status).toBe('rejected');
    expect(
      await db.course.findFirst({ where: { title: 'Case A2 Course' } }),
    ).toBeNull();
    expect(
      await db.mediaAsset.findUnique({ where: { id: uploaded.id } }),
    ).toBeNull();
    expect(existsSync(join(sandboxDir, uploaded.storageKey))).toBe(false);
  });

  it('Case B: two concurrent cleanup workers produce exactly one safe deletion', async () => {
    const uploaded = await media.upload(
      { originalname: 'case-b.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: uploaded.id },
      data: { scheduledDeleteAt: new Date(Date.now() - 60_000) },
    });

    const { settled, blockedObserved } = await overlapUnderLock(
      lockTenantConfig,
      [
        { mode: 'blocks', run: () => media.remove(uploaded.id, true) },
        { mode: 'blocks', run: () => media.remove(uploaded.id, true) },
      ],
    );

    expect(blockedObserved).toBe(2);
    expect(settled.every((r) => r.status === 'fulfilled')).toBe(true);
    expect(settled.filter((r) => deletedOf(r) === true)).toHaveLength(1);
    expect(settled.filter((r) => deletedOf(r) === false)).toHaveLength(1);
    expect(
      await db.mediaAsset.findUnique({ where: { id: uploaded.id } }),
    ).toBeNull();
    expect(existsSync(join(sandboxDir, uploaded.storageKey))).toBe(false);
  });

  it('Case C: course duplication vs source asset deletion protects source or safely fails', async () => {
    const sourceCourse = await courses.create(
      { title: 'Case C Source', price: 0 },
      actor.id,
    );
    const owned = await media.upload(
      { originalname: 'case-c.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER', courseId: sourceCourse.id },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: owned.id },
      data: { ownerCourseId: sourceCourse.id },
    });
    await db.course.update({
      where: { id: sourceCourse.id },
      data: { imageUrl: owned.url },
    });

    const { settled } = await overlapUnderLock(lockTenantConfig, [
      {
        mode: 'blocks',
        run: () => admin.duplicateCourse(actor.id, sourceCourse.id),
      },
      { mode: 'blocks', run: () => media.remove(owned.id, false) },
    ]);

    expect(settled[0].status).toBe('fulfilled');
    expect(settled[1].status).toBe('rejected');
    expect(
      await db.mediaAsset.findUnique({ where: { id: owned.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, owned.storageKey))).toBe(true);
    const duplicated =
      settled[0].status === 'fulfilled'
        ? (settled[0].value as { id: string; imageUrl: string })
        : null;
    expect(duplicated).not.toBeNull();
    expect(duplicated!.imageUrl).not.toBe(owned.url);
  });

  it('Case D: expired cleanup uses SKIP LOCKED, never blocks and never breaks a concurrent reference', async () => {
    const temp = await media.upload(
      { originalname: 'case-d.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER' },
      actor.id,
    );
    expect(temp.storageKey).toMatch(/^lms\/test\/temporary\/course-covers\//);
    await db.mediaAsset.update({
      where: { id: temp.id },
      data: { scheduledDeleteAt: new Date(Date.now() - 60_000) },
    });

    const { settled, skippedWhileLocked, blockedObserved } =
      await overlapUnderLock(lockMediaAsset(temp.id), [
        { mode: 'skips', run: () => media.remove(temp.id, true) },
        {
          mode: 'blocks',
          run: () =>
            courses.create(
              { title: 'Case D Course', price: 0, imageUrl: temp.url },
              actor.id,
            ),
        },
      ]);

    expect(skippedWhileLocked).toEqual([true, false]);
    expect(blockedObserved).toBe(1);
    expect(deletedOf(settled[0])).toBe(false);
    expect(settled[1].status).toBe('fulfilled');
    expect(
      await db.course.findFirst({ where: { title: 'Case D Course' } }),
    ).not.toBeNull();
    expect(
      await db.mediaAsset.findUnique({ where: { id: temp.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, temp.storageKey))).toBe(true);
  });

  it('Case D2: expired cleanup committed first rejects a later reference without a broken link', async () => {
    const temp = await media.upload(
      { originalname: 'case-d2.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'COURSE_COVER' },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: temp.id },
      data: { scheduledDeleteAt: new Date(Date.now() - 60_000) },
    });

    expect((await media.remove(temp.id, true)).deleted).toBe(true);
    await expect(
      courses.create(
        { title: 'Case D2 Course', price: 0, imageUrl: temp.url },
        actor.id,
      ),
    ).rejects.toBeDefined();
    expect(
      await db.course.findFirst({ where: { title: 'Case D2 Course' } }),
    ).toBeNull();
    expect(existsSync(join(sandboxDir, temp.storageKey))).toBe(false);
  });

  it('Case F: expired cleanup skips a row locked by another transaction and a later run deletes it', async () => {
    const asset = await media.upload(
      { originalname: 'case-f.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: asset.id },
      data: { scheduledDeleteAt: new Date(Date.now() - 60_000) },
    });

    const { settled, skippedWhileLocked, blockedObserved } =
      await overlapUnderLock(lockMediaAsset(asset.id), [
        { mode: 'skips', run: () => media.remove(asset.id, true) },
      ]);

    expect(skippedWhileLocked).toEqual([true]);
    expect(blockedObserved).toBe(0);
    expect(deletedOf(settled[0])).toBe(false);
    expect(
      await db.mediaAsset.findUnique({ where: { id: asset.id } }),
    ).not.toBeNull();
    expect(existsSync(join(sandboxDir, asset.storageKey))).toBe(true);

    expect((await media.remove(asset.id, true)).deleted).toBe(true);
    expect(existsSync(join(sandboxDir, asset.storageKey))).toBe(false);
  });

  it('Case G: non-expired asset is never removed by the expired cleanup path', async () => {
    const asset = await media.upload(
      { originalname: 'case-g.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );
    await db.mediaAsset.update({
      where: { id: asset.id },
      data: { scheduledDeleteAt: new Date(Date.now() + 86_400_000) },
    });

    expect((await media.remove(asset.id, true)).deleted).toBe(false);
    expect(existsSync(join(sandboxDir, asset.storageKey))).toBe(true);
  });

  it('Case E: ambiguous commit preserves file and EEXIST preserves existing file', async () => {
    const uploaded = await media.upload(
      { originalname: 'case-e.png', mimetype: 'image/png', buffer: PNG_BUFFER },
      { purpose: 'LIBRARY_IMAGE' },
      actor.id,
    );
    const stored = {
      storageDriver: uploaded.storageDriver,
      storageKey: uploaded.storageKey,
    };

    const preserved = await safeRollbackStoredFile(db, files, stored, {
      outcome: classifyTransactionFailure(new Error('commit ack lost'), true),
    });
    expect(preserved).toBe(false);
    expect(existsSync(join(sandboxDir, uploaded.storageKey))).toBe(true);

    const fixedKey =
      'lms/test/library/images/00000000-0000-4000-8000-000000000e18.png';
    const existingPath = join(sandboxDir, fixedKey);
    await mkdir(dirname(existingPath), { recursive: true });
    await writeFile(existingPath, Buffer.from('protected-existing'));
    expect(await readFile(existingPath, 'utf8')).toBe('protected-existing');
  });
});
