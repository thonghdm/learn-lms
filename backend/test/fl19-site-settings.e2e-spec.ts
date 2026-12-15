import 'reflect-metadata';
import {
  ForbiddenException,
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { MediaCategory } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import {
  INTERNAL_API_KEY_HEADER,
  resolveInternalApiKey,
} from '../src/auth/internal-api-key.guard';
import { MediaService } from '../src/admin/media/media.service';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

const { createLocalMediaSandbox } = require('./local-media-sandbox.cjs');

jest.setTimeout(60000);

describe('FL-19 Site Settings & B-027 PostgreSQL E2E', () => {
  let fixture: IsolatedPostgresTestDb;
  let db: IsolatedPostgresTestDb['db'];
  let app: INestApplication;
  let baseUrl: string;
  let jwt: JwtService;
  let internalHeaders: Record<string, string>;
  let mediaService: MediaService;
  let sandbox: { directory: string; cleanup: () => Promise<void> };

  let adminUserId: string;
  let otherAdminId: string;
  let viewOnlyUserId: string;
  let nonAcademicUpdaterId: string;

  const prevEnv: Record<string, string | undefined> = {};

  async function api(
    method: string,
    path: string,
    body: unknown,
    actorId: string | null,
  ): Promise<{ status: number; data: any; headers: Headers }> {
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
    const text = await response.text();
    return {
      status: response.status,
      data: text ? JSON.parse(text) : null,
      headers: response.headers,
    };
  }

  beforeAll(async () => {
    const envOverrides: Record<string, string> = {
      TRAINING_WORKER_ENABLED: 'false',
      ENTERPRISE_USER_WORKER_ENABLED: 'false',
      ORG_UNIT_TRANSFER_WORKER_ENABLED: 'false',
      MEDIA_CLEANUP_WORKER_ENABLED: 'false',
      EMAIL_ENABLED: 'false',
      MEDIA_STORAGE_DRIVER: 'local',
    };
    for (const key of Object.keys(envOverrides)) {
      prevEnv[key] = process.env[key];
      process.env[key] = envOverrides[key];
    }
    prevEnv.DATABASE_URL = process.env.DATABASE_URL;
    prevEnv.MEDIA_LOCAL_DIR = process.env.MEDIA_LOCAL_DIR;

    sandbox = await createLocalMediaSandbox();
    process.env.MEDIA_LOCAL_DIR = sandbox.directory;

    fixture = createIsolatedPostgresTestDb('fl19_e2e');
    db = fixture.db;
    process.env.DATABASE_URL = fixture.databaseUrl;

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    jwt = new JwtService({ secret: jwtConstants.secret });
    const internalKey = resolveInternalApiKey();
    internalHeaders = internalKey
      ? { [INTERNAL_API_KEY_HEADER]: internalKey }
      : {};
    mediaService = app.get(MediaService);

    const sysRole =
      (await db.role.findFirst({ where: { isSystemAdmin: true } })) ??
      (await db.role.create({
        data: {
          code: 'fl19-sys-admin',
          nameI18n: { en: 'FL19 Sys Admin' },
          isSystemAdmin: true,
          level: 1,
          permissions: {},
        },
      }));

    const viewOnlyRole = await db.role.create({
      data: {
        code: 'fl19-view-only',
        nameI18n: { en: 'FL19 View Only' },
        isSystemAdmin: false,
        level: 20,
        permissions: {
          site_settings: { view: true },
        },
      },
    });

    const updaterRole = await db.role.create({
      data: {
        code: 'fl19-updater',
        nameI18n: { en: 'FL19 Updater' },
        isSystemAdmin: false,
        level: 20,
        permissions: {
          site_settings: { view: true, update: true },
        },
      },
    });

    const admin = await db.user.create({
      data: {
        username: 'fl19-admin-1',
        email: 'fl19-admin-1@test.invalid',
        password: 'unused',
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
        userRoles: { create: { roleId: sysRole.id } },
      },
    });
    adminUserId = admin.id;

    const otherAdmin = await db.user.create({
      data: {
        username: 'fl19-admin-2',
        email: 'fl19-admin-2@test.invalid',
        password: 'unused',
        role: 'admin',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'admin',
            active: true,
          },
        },
        userRoles: { create: { roleId: sysRole.id } },
      },
    });
    otherAdminId = otherAdmin.id;

    const viewOnly = await db.user.create({
      data: {
        username: 'fl19-viewer',
        email: 'fl19-viewer@test.invalid',
        password: 'unused',
        role: 'student',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: 'student',
            active: true,
          },
        },
        userRoles: { create: { roleId: viewOnlyRole.id } },
      },
    });
    viewOnlyUserId = viewOnly.id;

    const privateOrg = await db.organization.create({
      data: { name: 'FL19 Private Org' },
    });
    const nonAcademic = await db.user.create({
      data: {
        username: 'fl19-non-academic',
        email: 'fl19-non-academic@test.invalid',
        password: 'unused',
        role: 'student',
        canAccessConsole: true,
        memberships: {
          create: {
            organizationId: privateOrg.id,
            role: 'admin',
            active: true,
          },
        },
        userRoles: { create: { roleId: updaterRole.id } },
      },
    });
    nonAcademicUpdaterId = nonAcademic.id;
  });

  afterAll(async () => {
    await app?.close();
    await fixture?.cleanup();
    await sandbox?.cleanup();
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('enforces academic membership, RBAC capabilities, and explicit public projection', async () => {
    const pubRes = await api('GET', '/site-settings/public', undefined, null);
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers.get('cache-control')).toContain('no-store');
    expect(Object.keys(pubRes.data).sort()).toEqual([
      'companySubdomain',
      'defaultCourseCoverUrl',
      'defaultProgramCoverUrl',
      'logoUrl',
      'mbtiEnabled',
      'myCoursesDefaultTab',
      'showLegacyOrganizationsNav',
      'showLogo',
      'siteName',
      'videoIdleTimeoutSeconds',
      'watermarkCustomText',
      'watermarkEnabled',
      'watermarkFields',
      'watermarkImageUrl',
      'watermarkOpacity',
      'watermarkStyle',
    ]);
    expect('autoIssueCertificates' in pubRes.data).toBe(false);
    expect('id' in pubRes.data).toBe(false);
    expect('updatedAt' in pubRes.data).toBe(false);

    const nonAcadGet = await api(
      'GET',
      '/admin/settings',
      undefined,
      nonAcademicUpdaterId,
    );
    expect(nonAcadGet.status).toBe(403);

    const nonAcadPatch = await api(
      'PATCH',
      '/admin/settings',
      { siteName: 'Blocked', expectedUpdatedAt: new Date().toISOString() },
      nonAcademicUpdaterId,
    );
    expect(nonAcadPatch.status).toBe(403);

    const viewerGet = await api(
      'GET',
      '/admin/settings',
      undefined,
      viewOnlyUserId,
    );
    expect(viewerGet.status).toBe(200);
    expect(viewerGet.data.capabilities.update).toBe(false);

    const viewerPatch = await api(
      'PATCH',
      '/admin/settings',
      {
        siteName: 'Denied',
        expectedUpdatedAt: viewerGet.data.updatedAt,
      },
      viewOnlyUserId,
    );
    expect(viewerPatch.status).toBe(403);

    const viewerReset = await api(
      'POST',
      '/admin/settings/reset-defaults',
      { expectedUpdatedAt: viewerGet.data.updatedAt },
      viewOnlyUserId,
    );
    expect(viewerReset.status).toBe(403);
  });

  it('rejects missing/malformed/stale expectedUpdatedAt and serializes concurrent PATCH/reset/certificate updates', async () => {
    const initial = await api('GET', '/admin/settings', undefined, adminUserId);
    expect(initial.status).toBe(200);
    const v1 = initial.data.updatedAt;

    expect(
      (await api('PATCH', '/admin/settings', { siteName: 'NoVer' }, adminUserId))
        .status,
    ).toBe(400);
    expect(
      (
        await api(
          'PATCH',
          '/admin/settings',
          { siteName: 'BadVer', expectedUpdatedAt: 'invalid-date' },
          adminUserId,
        )
      ).status,
    ).toBe(400);
    const stalePatch = await api(
      'PATCH',
      '/admin/settings',
      { siteName: 'StaleVer', expectedUpdatedAt: '2020-01-01T00:00:00.000Z' },
      adminUserId,
    );
    expect(stalePatch.status).toBe(409);
    expect(stalePatch.data.code).toBe('SITE_SETTINGS_CONFLICT');

    const [p1, p2] = await Promise.all([
      api(
        'PATCH',
        '/admin/settings',
        { siteName: 'Race A', expectedUpdatedAt: v1 },
        adminUserId,
      ),
      api(
        'PATCH',
        '/admin/settings',
        { siteName: 'Race B', expectedUpdatedAt: v1 },
        otherAdminId,
      ),
    ]);
    const patchStatuses = [p1.status, p2.status].sort();
    expect(patchStatuses).toEqual([200, 409]);
    const v2 = (p1.status === 200 ? p1 : p2).data.updatedAt;

    const [p3, r1] = await Promise.all([
      api(
        'PATCH',
        '/admin/settings',
        { siteName: 'Race C', expectedUpdatedAt: v2 },
        adminUserId,
      ),
      api(
        'POST',
        '/admin/settings/reset-defaults',
        { expectedUpdatedAt: v2 },
        otherAdminId,
      ),
    ]);
    const mixedStatuses = [p3.status, r1.status].sort();
    expect([
      [200, 409],
      [201, 409],
    ]).toContainEqual(mixedStatuses);

    const afterRace = await api('GET', '/admin/settings', undefined, adminUserId);
    const v3 = afterRace.data.updatedAt;

    const [certUpdate, concurrentSitePatch] = await Promise.all([
      api(
        'PATCH',
        '/admin/certificates/settings',
        { autoIssueCertificates: false },
        adminUserId,
      ),
      api(
        'PATCH',
        '/admin/settings',
        { siteName: 'Concurrent With Cert', expectedUpdatedAt: v3 },
        otherAdminId,
      ),
    ]);
    expect(certUpdate.status).toBe(200);
    expect(certUpdate.data.autoIssueCertificates).toBe(false);
    expect([200, 409]).toContain(concurrentSitePatch.status);

    const latest = await api('GET', '/admin/settings', undefined, adminUserId);
    const resetRes = await api(
      'POST',
      '/admin/settings/reset-defaults',
      { expectedUpdatedAt: latest.data.updatedAt },
      adminUserId,
    );
    expect(resetRes.status).toBe(201);
    const certAfterReset = await api(
      'GET',
      '/admin/certificates/settings',
      undefined,
      adminUserId,
    );
    expect(certAfterReset.status).toBe(200);
    expect(certAfterReset.data.autoIssueCertificates).toBe(false);
  });

  it('validates media ownership/type, rolls back temporary media on 400, finalizes on 200, and enforces deletion/public access rules', async () => {
    const tempDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const tempLogo = await db.mediaAsset.create({
      data: {
        originalName: 'temp-logo.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
        scheduledDeleteAt: tempDate,
      },
    });
    const tempCourseCover = await db.mediaAsset.create({
      data: {
        originalName: 'temp-course.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
        scheduledDeleteAt: tempDate,
      },
    });
    const tempProgramCover = await db.mediaAsset.create({
      data: {
        originalName: 'temp-program.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
        scheduledDeleteAt: tempDate,
      },
    });
    const tempWatermark = await db.mediaAsset.create({
      data: {
        originalName: 'temp-wm.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
        scheduledDeleteAt: tempDate,
      },
    });
    const nonImagePdf = await db.mediaAsset.create({
      data: {
        originalName: 'doc.pdf',
        storageKey: `${randomUUID()}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
      },
    });
    const otherUserTemp = await db.mediaAsset.create({
      data: {
        originalName: 'other-temp.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: otherAdminId,
        scheduledDeleteAt: tempDate,
      },
    });
    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminUserId,
        title: 'Media Course',
        price: 0,
      },
    });
    const courseOwnedImg = await db.mediaAsset.create({
      data: {
        originalName: 'course-owned.png',
        storageKey: `${randomUUID()}.png`,
        mimeType: 'image/png',
        sizeBytes: 100,
        category: MediaCategory.MEDIA,
        createdById: adminUserId,
        ownerCourseId: course.id,
      },
    });

    const before = await api('GET', '/admin/settings', undefined, adminUserId);
    const version = before.data.updatedAt;

    const badSave = await api(
      'PATCH',
      '/admin/settings',
      {
        logoUrl: `/media/assets/${tempLogo.id}`,
        watermarkImageUrl: `/media/assets/${nonImagePdf.id}`,
        expectedUpdatedAt: version,
      },
      adminUserId,
    );
    expect(badSave.status).toBe(400);
    const tempLogoAfterRollback = await db.mediaAsset.findUniqueOrThrow({
      where: { id: tempLogo.id },
    });
    expect(tempLogoAfterRollback.scheduledDeleteAt).not.toBeNull();

    const otherTempSave = await api(
      'PATCH',
      '/admin/settings',
      {
        logoUrl: `/media/assets/${otherUserTemp.id}`,
        expectedUpdatedAt: version,
      },
      adminUserId,
    );
    expect(otherTempSave.status).toBe(403);

    const courseOwnedSave = await api(
      'PATCH',
      '/admin/settings',
      {
        logoUrl: `/media/assets/${courseOwnedImg.id}`,
        expectedUpdatedAt: version,
      },
      adminUserId,
    );
    expect(courseOwnedSave.status).toBe(400);

    const goodSave = await api(
      'PATCH',
      '/admin/settings',
      {
        logoUrl: `/media/assets/${tempLogo.id}`,
        defaultCourseCoverUrl: `/media/assets/${tempCourseCover.id}`,
        defaultProgramCoverUrl: `/media/assets/${tempProgramCover.id}`,
        watermarkImageUrl: `/media/assets/${tempWatermark.id}`,
        expectedUpdatedAt: version,
      },
      adminUserId,
    );
    expect(goodSave.status).toBe(200);

    for (const id of [
      tempLogo.id,
      tempCourseCover.id,
      tempProgramCover.id,
      tempWatermark.id,
    ]) {
      const finalized = await db.mediaAsset.findUniqueOrThrow({ where: { id } });
      expect(finalized.scheduledDeleteAt).toBeNull();
      const delRes = await api(
        'DELETE',
        `/admin/media/assets/${id}`,
        undefined,
        adminUserId,
      );
      expect(delRes.status).toBe(409);
      const viewerAsset = await mediaService.forViewer(id, null);
      expect(viewerAsset.id).toBe(id);
    }

    await db.certificateTemplate.create({
      data: {
        nameI18n: { en: 'FL19 Restricted Template' },
        backgroundUrl: `/media/assets/${nonImagePdf.id}`,
        configJson: {},
      },
    });
    await db.siteSettings.update({
      where: { id: 'default' },
      data: {
        logoUrl: `/media/assets/${courseOwnedImg.id}`,
        watermarkImageUrl: `/media/assets/${nonImagePdf.id}`,
      },
    });
    await expect(
      mediaService.forViewer(courseOwnedImg.id, null),
    ).rejects.toThrow(NotFoundException);
    await expect(
      mediaService.forViewer(nonImagePdf.id, null),
    ).rejects.toThrow(NotFoundException);
    expect(
      (
        await api(
          'DELETE',
          `/admin/media/assets/${courseOwnedImg.id}`,
          undefined,
          adminUserId,
        )
      ).status,
    ).toBe(409);

    const afterDirectDb = await api(
      'GET',
      '/admin/settings',
      undefined,
      adminUserId,
    );
    const cleanupReset = await api(
      'POST',
      '/admin/settings/reset-defaults',
      { expectedUpdatedAt: afterDirectDb.data.updatedAt },
      adminUserId,
    );
    expect(cleanupReset.status).toBe(201);
  });

  it('persists legacy lesson create and edit with UUID courseId and content field (V19-03 B-027)', async () => {
    const course = await db.course.create({
      data: {
        organizationId: 'default-academic',
        authorId: adminUserId,
        title: 'B-027 Legacy Lesson Course',
        price: 0,
      },
    });

    const createRes = await api(
      'POST',
      '/admin/lessons',
      {
        title: 'Legacy UUID Lesson',
        description: 'Initial lesson body content',
        courseId: course.id,
        videoUrl: 'https://example.com/lesson.mp4',
      },
      adminUserId,
    );
    expect(createRes.status).toBe(201);
    expect(createRes.data.courseId).toBe(course.id);
    expect(createRes.data.content).toBe('Initial lesson body content');

    const createdInDb = await db.lesson.findUniqueOrThrow({
      where: { id: createRes.data.id },
    });
    expect(createdInDb.courseId).toBe(course.id);
    expect(createdInDb.content).toBe('Initial lesson body content');

    const editRes = await api(
      'PATCH',
      `/admin/lessons/${createRes.data.id}`,
      {
        title: 'Updated Legacy Lesson',
        content: 'Updated lesson body content',
        videoUrl: null,
      },
      adminUserId,
    );
    expect(editRes.status).toBe(200);
    expect(editRes.data.title).toBe('Updated Legacy Lesson');
    expect(editRes.data.content).toBe('Updated lesson body content');
    expect(editRes.data.videoUrl).toBeNull();

    const listRes = await api('GET', '/admin/lessons', undefined, adminUserId);
    expect(listRes.status).toBe(200);
    const found = listRes.data.find((l: any) => l.id === createRes.data.id);
    expect(found).toBeDefined();
    expect(found.courseId).toBe(course.id);
    expect(found.content).toBe('Updated lesson body content');
  });
});
