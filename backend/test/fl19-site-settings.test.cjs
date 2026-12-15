const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} = require('@nestjs/common');
const { MediaCategory, Prisma, WatermarkOpacity, WatermarkStyle } = require('@prisma/client');
const { of } = require('rxjs');
const {
  SiteSettingsService,
  SITE_SETTINGS_DISPLAY_DEFAULTS,
} = require('../dist/admin/settings/site-settings.service');
const {
  SiteSettingsDto,
  ResetSiteSettingsDto,
} = require('../dist/admin/settings/settings.dto');
const { MediaService } = require('../dist/admin/media/media.service');
const { AuditInterceptor } = require('../dist/audit/audit.interceptor');

const IDS = {
  actor: '11111111-1111-4111-8111-111111111111',
  otherUser: '22222222-2222-4222-8222-222222222222',
  asset: '33333333-3333-4333-8333-333333333333',
  course: '44444444-4444-4444-8444-444444444444',
  session: '55555555-5555-4555-8555-555555555555',
};

function makeActor(id = IDS.actor, overrides = {}) {
  return {
    id,
    active: true,
    canAccessConsole: true,
    userRoles: [
      {
        role: {
          isSystemAdmin: false,
          level: 10,
          permissions: {
            site_settings: { view: true, update: true },
            certificate: { view: true, create: true },
          },
        },
      },
    ],
    ...overrides,
  };
}

function makeRow(overrides = {}) {
  return {
    id: 'default',
    ...SITE_SETTINGS_DISPLAY_DEFAULTS,
    autoIssueCertificates: true,
    updatedAt: new Date('2026-12-15T10:00:00.000Z'),
    ...overrides,
  };
}

function makeRbac(actor = makeActor()) {
  return {
    mutateAcademic: async (_sessionActor, module, action, work) => {
      const hasPerm =
        actor.active &&
        (actor.userRoles.some((r) => r.role.isSystemAdmin) ||
          (actor.canAccessConsole &&
            actor.userRoles.some(
              (r) => r.role.permissions?.[module]?.[action] === true,
            )));
      if (!hasPerm) throw new ForbiddenException('Permission denied');
      return work(null, actor);
    },
    mutate: async (work) => work(null),
  };
}

test('SiteSettingsService.get reads existing row without writing and handles P2002 race', async () => {
  const row = makeRow();
  let createCalls = 0;
  const db = {
    siteSettings: {
      findUnique: async () => row,
      create: async () => {
        createCalls++;
        return row;
      },
    },
  };
  const service = new SiteSettingsService(db, makeRbac());
  const result = await service.get();
  assert.equal(result.siteName, row.siteName);
  assert.equal(createCalls, 0);

  let findCalls = 0;
  const raceDb = {
    siteSettings: {
      findUnique: async () => {
        findCalls++;
        return null;
      },
      create: async () => {
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint', {
          code: 'P2002',
          clientVersion: '6.19.3',
        });
      },
      findUniqueOrThrow: async () => row,
    },
  };
  const raceService = new SiteSettingsService(raceDb, makeRbac());
  const raceResult = await raceService.get();
  assert.equal(findCalls, 1);
  assert.equal(raceResult.id, 'default');
});

test('SiteSettingsService.publicSettings returns explicit allowlist only', async () => {
  const row = makeRow({
    autoIssueCertificates: false,
    internalSecretField: 'should-not-leak',
  });
  const service = new SiteSettingsService(
    { siteSettings: { findUnique: async () => row } },
    makeRbac(),
  );
  const pub = await service.publicSettings();
  assert.equal('id' in pub, false);
  assert.equal('updatedAt' in pub, false);
  assert.equal('autoIssueCertificates' in pub, false);
  assert.equal('internalSecretField' in pub, false);
  assert.equal(pub.siteName, "Let's Learn LMS");
  assert.equal(pub.myCoursesDefaultTab, 'PROGRAMS');
});

test('SiteSettingsService.update enforces optimistic concurrency, watermark rules, and media finalization across all URL fields', async () => {
  const existing = makeRow();
  let updatedData = null;
  let finalized = false;
  const txDb = {
    siteSettings: {
      findUnique: async () => existing,
      upsert: async ({ update }) => {
        updatedData = update;
        return makeRow({ ...update, updatedAt: new Date('2026-12-15T10:05:00.000Z') });
      },
    },
    $queryRaw: async () => [
      {
        id: IDS.asset,
        createdById: IDS.actor,
        scheduledDeleteAt: new Date('2026-12-22T00:00:00.000Z'),
        category: MediaCategory.MEDIA,
        ownerCourseId: null,
      },
    ],
    mediaAsset: {
      updateMany: async () => {
        finalized = true;
        return { count: 1 };
      },
      findMany: async () => [{ id: IDS.asset, mimeType: 'image/png' }],
    },
  };
  const rbac = {
    mutateAcademic: async (_actor, _m, _a, work) => work(txDb, makeActor()),
    mutate: async (work) => work(txDb),
  };
  const service = new SiteSettingsService({}, rbac);
  const sessionActor = { id: IDS.actor, sessionId: IDS.session };

  const missingExpectedError = {
    siteName: 'Missing Version',
  };
  await assert.rejects(
    () => service.update(missingExpectedError, sessionActor),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () =>
      service.update(
        {
          siteName: 'Malformed Version',
          expectedUpdatedAt: 'not-a-date',
        },
        sessionActor,
      ),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () =>
      service.update(
        {
          siteName: 'Stale',
          expectedUpdatedAt: '2026-12-15T09:00:00.000Z',
        },
        sessionActor,
      ),
    (err) => err instanceof ConflictException,
  );

  await assert.rejects(
    () =>
      service.update(
        {
          watermarkEnabled: true,
          watermarkStyle: WatermarkStyle.IMAGE,
          watermarkImageUrl: null,
          expectedUpdatedAt: existing.updatedAt.toISOString(),
        },
        sessionActor,
      ),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () =>
      service.update(
        {
          watermarkEnabled: true,
          watermarkStyle: WatermarkStyle.CENTER,
          watermarkFields: [],
          watermarkCustomText: '   ',
          watermarkImageUrl: null,
          expectedUpdatedAt: existing.updatedAt.toISOString(),
        },
        sessionActor,
      ),
    (err) => err instanceof BadRequestException,
  );

  const saved = await service.update(
    {
      siteName: '  Live Academy  ',
      logoUrl: `/media/assets/${IDS.asset}`,
      defaultCourseCoverUrl: `/media/assets/${IDS.asset}`,
      defaultProgramCoverUrl: `/media/assets/${IDS.asset}`,
      watermarkImageUrl: `/media/assets/${IDS.asset}`,
      expectedUpdatedAt: existing.updatedAt.toISOString(),
    },
    sessionActor,
  );
  assert.equal(finalized, true);
  assert.equal(updatedData.siteName, 'Live Academy');
  assert.equal('expectedUpdatedAt' in updatedData, false);
  assert.equal(saved.siteName, 'Live Academy');
});

test('SiteSettingsService.update rejects non-image or missing media assets without finalizing', async () => {
  const existing = makeRow();
  let finalizedOnBadMime = false;
  const nonImageTx = {
    siteSettings: { findUnique: async () => existing },
    $queryRaw: async () => [
      {
        id: IDS.asset,
        createdById: IDS.actor,
        scheduledDeleteAt: new Date('2026-12-22T00:00:00.000Z'),
        category: MediaCategory.MEDIA,
        ownerCourseId: null,
      },
    ],
    mediaAsset: {
      updateMany: async () => {
        finalizedOnBadMime = true;
        return { count: 1 };
      },
      findMany: async () => [{ id: IDS.asset, mimeType: 'video/mp4' }],
    },
  };
  const service = new SiteSettingsService({}, {
    mutateAcademic: async (_actor, _m, _a, work) => work(nonImageTx, makeActor()),
  });
  await assert.rejects(
    () =>
      service.update(
        {
          watermarkImageUrl: `/media/assets/${IDS.asset}`,
          expectedUpdatedAt: existing.updatedAt.toISOString(),
        },
        { id: IDS.actor, sessionId: IDS.session },
      ),
    (err) => err instanceof BadRequestException,
  );
  assert.equal(finalizedOnBadMime, false);

  const missingTx = {
    siteSettings: { findUnique: async () => existing },
    mediaAsset: { findMany: async () => [] },
    $queryRaw: async () => [],
  };
  const serviceMissing = new SiteSettingsService({}, {
    mutateAcademic: async (_actor, _m, _a, work) => work(missingTx, makeActor()),
  });
  await assert.rejects(
    () =>
      serviceMissing.update(
        {
          defaultProgramCoverUrl: `/media/assets/${IDS.asset}`,
          expectedUpdatedAt: existing.updatedAt.toISOString(),
        },
        { id: IDS.actor, sessionId: IDS.session },
      ),
    (err) => err instanceof ConflictException,
  );
});

test('SiteSettingsService.reset preserves autoIssueCertificates and enforces expectedUpdatedAt', async () => {
  const existing = makeRow({
    siteName: 'Custom',
    autoIssueCertificates: false,
  });
  let upsertArgs = null;
  const txDb = {
    siteSettings: {
      findUnique: async () => existing,
      upsert: async (args) => {
        upsertArgs = args;
        return {
          ...existing,
          ...args.update,
          autoIssueCertificates: existing.autoIssueCertificates,
        };
      },
    },
  };
  const service = new SiteSettingsService({}, {
    mutateAcademic: async (_actor, _m, _a, work) => work(txDb, makeActor()),
  });
  const sessionActor = { id: IDS.actor, sessionId: IDS.session };

  await assert.rejects(
    () => service.reset(sessionActor, {}),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () =>
      service.reset(sessionActor, {
        expectedUpdatedAt: 'not-a-date',
      }),
    (err) => err instanceof BadRequestException,
  );

  await assert.rejects(
    () =>
      service.reset(sessionActor, {
        expectedUpdatedAt: '2026-12-15T09:00:00.000Z',
      }),
    (err) => err instanceof ConflictException,
  );

  const resetResult = await service.reset(sessionActor, {
    expectedUpdatedAt: existing.updatedAt.toISOString(),
  });
  assert.equal('autoIssueCertificates' in upsertArgs.update, false);
  assert.equal(resetResult.autoIssueCertificates, false);
  assert.equal(resetResult.siteName, "Let's Learn LMS");
});

test('SiteSettingsService.updateCertificateSettings bumps updatedAt and conflicts with stale site settings PATCH', async () => {
  let row = makeRow({ autoIssueCertificates: true });
  const txDb = {
    siteSettings: {
      findUnique: async () => row,
      upsert: async ({ update }) => {
        row = {
          ...row,
          ...update,
          updatedAt: new Date(row.updatedAt.getTime() + 60_000),
        };
        return row;
      },
    },
  };
  const service = new SiteSettingsService({}, {
    mutateAcademic: async (_actor, _m, _a, work) => work(txDb, makeActor()),
    mutate: async (work) => work(txDb),
  });
  const sessionActor = { id: IDS.actor, sessionId: IDS.session };
  const initialVersion = row.updatedAt.toISOString();

  const certUpdated = await service.updateCertificateSettings(
    { autoIssueCertificates: false },
    sessionActor,
  );
  assert.equal(certUpdated.autoIssueCertificates, false);
  assert.notEqual(certUpdated.updatedAt.toISOString(), initialVersion);

  await assert.rejects(
    () =>
      service.update(
        { siteName: 'Stale Update', expectedUpdatedAt: initialVersion },
        sessionActor,
      ),
    (err) => err instanceof ConflictException,
  );
});

test('SiteSettingsDto ValidationPipe rejects missing, malformed, unknown fields and oversized URLs', async () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  await assert.rejects(() =>
    pipe.transform(
      { siteName: 'Missing Version' },
      { type: 'body', metatype: SiteSettingsDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      { siteName: 'Bad Date', expectedUpdatedAt: '2026-02-31T00:00:00.000Z' },
      { type: 'body', metatype: SiteSettingsDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform({}, { type: 'body', metatype: ResetSiteSettingsDto }),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        siteName: 'Valid',
        autoIssueCertificates: false,
        expectedUpdatedAt: '2026-12-15T10:00:00.000Z',
      },
      { type: 'body', metatype: SiteSettingsDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        siteName: 'Valid',
        unexpectedField: 123,
        expectedUpdatedAt: '2026-12-15T10:00:00.000Z',
      },
      { type: 'body', metatype: SiteSettingsDto },
    ),
  );

  await assert.rejects(() =>
    pipe.transform(
      {
        logoUrl: `https://example.com/${'a'.repeat(2040)}.png`,
        expectedUpdatedAt: '2026-12-15T10:00:00.000Z',
      },
      { type: 'body', metatype: SiteSettingsDto },
    ),
  );

  const valid = await pipe.transform(
    { siteName: 'Academy', expectedUpdatedAt: '2026-12-15T10:00:00.000Z' },
    { type: 'body', metatype: SiteSettingsDto },
  );
  assert.equal(valid.siteName, 'Academy');

  const validReset = await pipe.transform(
    { expectedUpdatedAt: '2026-12-15T10:00:00.000Z' },
    { type: 'body', metatype: ResetSiteSettingsDto },
  );
  assert.equal(validReset.expectedUpdatedAt, '2026-12-15T10:00:00.000Z');
});

test('MediaService.forViewer restricts SiteSettings public refs to image/* library assets', async () => {
  const ownedAsset = {
    id: IDS.asset,
    category: MediaCategory.MEDIA,
    scheduledDeleteAt: null,
    ownerCourseId: IDS.course,
    mimeType: 'image/png',
  };
  let siteSettingsQueried = false;
  const makeDb = (assetRecord, overrides = {}) => ({
    mediaAsset: { findUnique: async () => assetRecord },
    course: { count: async () => 0, findFirst: async () => null },
    learningProgram: { count: async () => 0, findFirst: async () => null },
    siteSettings: {
      count: async () => {
        siteSettingsQueried = true;
        return 1;
      },
    },
    certificateTemplate: { findMany: async () => [] },
    announcement: { count: async () => 0 },
    homeworkAssignment: { count: async () => 0 },
    question: { findMany: async () => [] },
    lesson: { findMany: async () => [] },
    ...overrides,
  });
  const ownedService = new MediaService(makeDb(ownedAsset), {}, {}, {});
  await assert.rejects(
    () => ownedService.forViewer(IDS.asset, undefined),
    (err) => err instanceof NotFoundException,
  );
  assert.equal(siteSettingsQueried, false);

  const nonImageAsset = {
    id: IDS.asset,
    category: MediaCategory.MEDIA,
    scheduledDeleteAt: null,
    ownerCourseId: null,
    mimeType: 'application/pdf',
  };
  const nonImageService = new MediaService(
    makeDb(nonImageAsset, { homeworkAssignment: { count: async () => 1 } }),
    {},
    {},
    {},
  );
  await assert.rejects(
    () => nonImageService.forViewer(IDS.asset, undefined),
    (err) => err instanceof NotFoundException,
  );
  assert.equal(siteSettingsQueried, false);

  const validAsset = {
    id: IDS.asset,
    category: MediaCategory.MEDIA,
    scheduledDeleteAt: null,
    ownerCourseId: null,
    mimeType: 'image/png',
  };
  const validService = new MediaService(makeDb(validAsset), {}, {}, {});
  const loaded = await validService.forViewer(IDS.asset, undefined);
  assert.equal(loaded.id, IDS.asset);
  assert.equal(siteSettingsQueried, true);
});

test('AuditInterceptor derives SITESETTINGS.RESET_DEFAULTS for reset-defaults', () => {
  const recorded = [];
  const interceptor = new AuditInterceptor({
    record: async (entry) => {
      recorded.push(entry);
    },
  });
  const ctx = {
    getType: () => 'http',
    switchToHttp: () => ({
      getRequest: () => ({
        method: 'POST',
        path: '/admin/settings/reset-defaults',
        user: { id: IDS.actor, email: 'admin@test.invalid' },
        headers: {},
        params: {},
        body: {},
      }),
    }),
  };
  interceptor.intercept(ctx, { handle: () => of({ id: 'default' }) }).subscribe();
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].action, 'SITESETTINGS.RESET_DEFAULTS');
  assert.equal(recorded[0].resourceType, 'SiteSettings');
});
