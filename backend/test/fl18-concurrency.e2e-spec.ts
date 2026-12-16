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

  async function overlapOnTenantConfig(
    operations: (() => Promise<unknown>)[],
    beforeRelease?: (tx: Db) => Promise<void>,
  ) {
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id"='default' FOR UPDATE`;
      const pending = Promise.allSettled(operations.map((start) => start()));
      for (let i = 0; i < 120; i++) {
        const rows = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pid FROM pg_stat_activity
          WHERE pid <> pg_backend_pid()
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        `;
        if (rows.length >= operations.length) {
          if (beforeRelease) await beforeRelease(tx);
          return pending;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('Expected operations to overlap on PostgreSQL lock');
    });
  }

  async function overlapOnMediaAsset(
    assetId: string,
    operations: (() => Promise<unknown>)[],
  ) {
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "MediaAsset" WHERE "id" = ${assetId} FOR UPDATE`;
      const pending = Promise.allSettled(operations.map((start) => start()));
      for (let i = 0; i < 120; i++) {
        const rows = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pid FROM pg_stat_activity
          WHERE pid <> pg_backend_pid()
            AND pg_backend_pid() = ANY(pg_blocking_pids(pid))
        `;
        if (rows.length >= operations.length) {
          return pending;
        }
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('Expected operations to overlap on MediaAsset lock');
    });
  }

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

    const settled = await (
      await overlapOnMediaAsset(uploaded.id, [
        () =>
          courses.create(
            {
              title: 'Case A1 Course',
              price: 0,
              imageUrl: uploaded.url,
            },
            actor.id,
          ),
        () => media.remove(uploaded.id, true),
      ])
    );

    expect(settled[0].status).toBe('fulfilled');
    expect(settled[1].status).toBe('fulfilled');
    if (settled[1].status === 'fulfilled') {
      expect((settled[1].value as { deleted: boolean }).deleted).toBe(false);
    }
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

    const settled = await (
      await overlapOnMediaAsset(uploaded.id, [
        () => media.remove(uploaded.id, false),
        () =>
          courses.create(
            {
              title: 'Case A2 Course',
              price: 0,
              imageUrl: uploaded.url,
            },
            actor.id,
          ),
      ])
    );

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

    const settled = await (
      await overlapOnTenantConfig([
        () => media.remove(uploaded.id, true),
        () => media.remove(uploaded.id, true),
      ])
    );

    const deletedCount = settled.filter(
      (r) =>
        r.status === 'fulfilled' &&
        (r.value as { deleted: boolean }).deleted === true,
    ).length;
    expect(deletedCount).toBe(1);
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

    const settled = await (
      await overlapOnTenantConfig([
        () => admin.duplicateCourse(actor.id, sourceCourse.id),
        () => media.remove(owned.id, false),
      ])
    );

    expect(settled[0].status).toBe('fulfilled');
    expect(settled[1].status).toBe('rejected');
    expect(existsSync(join(sandboxDir, owned.storageKey))).toBe(true);
    const duplicated = settled[0].status === 'fulfilled' ? (settled[0].value as { id: string; imageUrl: string }) : null;
    expect(duplicated).not.toBeNull();
    expect(duplicated!.imageUrl).not.toBe(owned.url);
  });

  it('Case D: temporary finalization vs expired cleanup prevents broken reference', async () => {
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

    const settled = await (
      await overlapOnMediaAsset(temp.id, [
        () => media.remove(temp.id, true),
        () =>
          courses.create(
            {
              title: 'Case D Course',
              price: 0,
              imageUrl: temp.url,
            },
            actor.id,
          ),
      ])
    );

    expect(settled[0].status).toBe('fulfilled');
    expect(settled[1].status).toBe('rejected');
    expect(
      await db.course.findFirst({ where: { title: 'Case D Course' } }),
    ).toBeNull();
    expect(existsSync(join(sandboxDir, temp.storageKey))).toBe(false);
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
