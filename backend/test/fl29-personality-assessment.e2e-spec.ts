import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { buildXlsxBuffer } from '../src/admin/courses/spreadsheet.helpers';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PersonalityRetentionWorker } from '../src/personality/personality-retention.worker';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  createIsolatedPostgresTestDb,
  deployMigrations,
  IsolatedPostgresTestDb,
} from './postgres-test-db';
import { signSessionToken } from './test-auth-token';

const prefix = '/admin/personality';
const learner = '/personality';
const internalKey = 'fl29-synthetic-test-internal-key-0123456789';
const auth = (token: string) => ({
  Authorization: 'Bearer ' + token,
  'x-internal-api-key': internalKey,
});

describe('FL-29 personality assessment extended verification (PostgreSQL)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let isolated: IsolatedPostgresTestDb;
  let versionId: string;
  const jwt = new JwtService({ secret: jwtConstants.secret });
  const http = () => request(app.getHttpServer());

  async function createUser(
    username: string,
    options: {
      role?: 'student' | 'admin';
      canAccessConsole?: boolean;
      orgId?: string;
      membershipActive?: boolean;
      orgUnitId?: string | null;
      roleIds?: string[];
      systemAdmin?: boolean;
      createdAt?: Date;
    } = {},
  ) {
    const {
      role = 'student',
      canAccessConsole = false,
      orgId = 'default-academic',
      membershipActive = true,
      orgUnitId = null,
      roleIds = [],
      systemAdmin = false,
      createdAt,
    } = options;
    return db.user.create({
      data: {
        username,
        email: username + '@example.test',
        password: 'fixture',
        role,
        canAccessConsole,
        orgUnitId,
        createdAt,
        mbtiType: 'ISTJ',
        userRoles: systemAdmin
          ? { create: { role: { connect: { code: 'system_admin' } } } }
          : roleIds.length
            ? { create: roleIds.map((roleId) => ({ roleId })) }
            : undefined,
        memberships: {
          create: {
            organizationId: orgId,
            role: role === 'admin' ? 'admin' : 'learner',
            active: membershipActive,
          },
        },
      },
    });
  }

  async function tokenFor(userId: string) {
    return auth(await signSessionToken(db, jwt, { sub: userId }));
  }

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    process.env.PERSONALITY_RETENTION_WORKER_ENABLED = 'false';
    isolated = createIsolatedPostgresTestDb('fl29_ext');
    db = isolated.db;
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    const version = await db.personalityVersion.findFirstOrThrow();
    versionId = version.id;
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await isolated?.cleanup();
  });

  it('A1: verifies migration idempotency, already-configured schema preservation, snapshot immutability, and concurrent default switch vs attempt start', async () => {
    expect(await db.personalityQuestion.count()).toBe(28);
    expect(
      await db.personalityItem.count({ where: { versionId } }),
    ).toBe(28);
    expect(
      await db.personalitySettings.findUnique({
        where: { id: 'default-academic' },
        select: { enabled: true, inviteOnLogin: true, defaultVersionId: true },
      }),
    ).toEqual({ enabled: false, inviteOnLogin: false, defaultVersionId: null });

    deployMigrations(isolated.databaseUrl);
    expect(await db.personalityQuestion.count()).toBe(28);
    expect(await db.personalityVersion.count()).toBe(1);

    const configured = createIsolatedPostgresTestDb('fl29_mig');
    try {
      await configured.db.$executeRawUnsafe(
        `DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261224100000_personality_default_questions'`,
      );
      await configured.db.personalityItem.deleteMany();
      await configured.db.personalityVersion.deleteMany();
      await configured.db.personalityAssessment.deleteMany();
      await configured.db.personalityQuestion.deleteMany();
      await configured.db.personalityQuestion.create({
        data: {
          code: 'Q01',
          dimension: 'EI',
          trait: 'E',
          prompt: { vi: 'Custom VI', en: 'Custom EN', 'zh-TW': '自訂' },
        },
      });
      await configured.db.personalitySettings.update({
        where: { id: 'default-academic' },
        data: { enabled: true, inviteOnLogin: true, retentionDays: 180 },
      });

      deployMigrations(configured.databaseUrl);
      deployMigrations(configured.databaseUrl);

      expect(await configured.db.personalityQuestion.count()).toBe(28);
      const q01 = await configured.db.personalityQuestion.findUniqueOrThrow({
        where: { code: 'Q01' },
      });
      expect(q01.prompt).toEqual({
        vi: 'Custom VI',
        en: 'Custom EN',
        'zh-TW': '自訂',
      });
      const draft = await configured.db.personalityVersion.findFirstOrThrow();
      expect(draft.status).toBe('DRAFT');
      expect(
        await configured.db.personalityItem.count({
          where: { versionId: draft.id },
        }),
      ).toBe(28);
      expect(
        await configured.db.personalitySettings.findUnique({
          where: { id: 'default-academic' },
          select: {
            enabled: true,
            inviteOnLogin: true,
            retentionDays: true,
            defaultVersionId: true,
          },
        }),
      ).toEqual({
        enabled: true,
        inviteOnLogin: true,
        retentionDays: 180,
        defaultVersionId: null,
      });
    } finally {
      await configured.cleanup();
    }

    const admin = await createUser('a1-admin', {
      role: 'admin',
      canAccessConsole: true,
      systemAdmin: true,
    });
    const learnerUser = await createUser('a1-learner');
    const adminAuth = await tokenFor(admin.id);
    const learnerAuth = await tokenFor(learnerUser.id);

    await http()
      .post(prefix + '/assessments/' + versionId + '/publish')
      .set(adminAuth)
      .expect(201);
    const v2 = await http()
      .post(prefix + '/assessments/' + versionId + '/duplicate')
      .set(adminAuth)
      .expect(201);
    await http()
      .post(prefix + '/assessments/' + v2.body.id + '/publish')
      .set(adminAuth)
      .expect(201);
    await http()
      .put(prefix + '/settings')
      .set(adminAuth)
      .send({
        enabled: true,
        inviteOnLogin: false,
        allowRetake: true,
        targetOrgUnitIds: [],
        defaultVersionId: versionId,
      })
      .expect(200);

    const q1 = await db.personalityQuestion.findUniqueOrThrow({
      where: { code: 'Q01' },
    });
    await http()
      .patch(prefix + '/questions/' + q1.id)
      .set(adminAuth)
      .send({
        prompt: {
          vi: 'Edited bank VI',
          en: 'Edited bank EN',
          'zh-TW': '已編輯',
        },
      })
      .expect(200);

    const publishedV1 = await http()
      .get(prefix + '/assessments/' + versionId)
      .set(adminAuth)
      .expect(200);
    const v1FirstItem = publishedV1.body.items.find(
      (i: { questionId: string }) => i.questionId === q1.id,
    );
    expect(v1FirstItem.prompt).not.toEqual({
      vi: 'Edited bank VI',
      en: 'Edited bank EN',
      'zh-TW': '已編輯',
    });

    const [switchRes, startRes] = await Promise.all([
      http()
        .put(prefix + '/settings')
        .set(adminAuth)
        .send({
          enabled: true,
          inviteOnLogin: false,
          allowRetake: true,
          targetOrgUnitIds: [],
          defaultVersionId: v2.body.id,
        }),
      http().post(learner + '/attempts').set(learnerAuth),
    ]);
    expect(switchRes.status).toBe(200);
    expect(startRes.status).toBe(201);
    expect(startRes.body.items).toHaveLength(28);
    const persistedAttempt = await db.personalityAttempt.findUniqueOrThrow({
      where: { id: startRes.body.id },
    });
    expect([versionId, v2.body.id]).toContain(persistedAttempt.versionId);

    const v1Items = await db.personalityItem.findMany({
      where: { versionId: persistedAttempt.versionId },
    });
    for (const item of v1Items) {
      await http()
        .put(learner + '/attempts/' + startRes.body.id + '/answers/' + item.id)
        .set(learnerAuth)
        .send({ revision: 0, score: 1 })
        .expect(200);
    }
    const submitRes = await http()
      .post(learner + '/attempts/' + startRes.body.id + '/submit')
      .set(learnerAuth)
      .expect(200);
    const resultBefore = await http()
      .get(learner + '/results/' + submitRes.body.id)
      .set(learnerAuth)
      .expect(200);

    await http()
      .patch(prefix + '/questions/' + q1.id)
      .set(adminAuth)
      .send({
        prompt: {
          vi: 'Edited bank again',
          en: 'Edited bank again',
          'zh-TW': '再次編輯',
        },
      })
      .expect(200);

    const resultAfter = await http()
      .get(learner + '/results/' + submitRes.body.id)
      .set(learnerAuth)
      .expect(200);
    expect(resultAfter.body).toEqual(resultBefore.body);
  }, 60_000);

  it('A2: enforces least-privilege actor matrix and owner-only privacy across roles and memberships', async () => {
    const [
      catalogRole,
      releaseRole,
      reportRole,
      academicAdminRole,
    ] = await Promise.all([
      db.role.create({
        data: {
          code: 'fl29-catalog-admin',
          level: 3,
          nameI18n: { en: 'Catalog Admin' },
          permissions: {
            personality_question: { view: true, create: true, update: true },
          },
        },
      }),
      db.role.create({
        data: {
          code: 'fl29-release-admin',
          level: 3,
          nameI18n: { en: 'Release Admin' },
          permissions: {
            personality_assessment: {
              view: true,
              create: true,
              update: true,
              publish: true,
            },
            personality_settings: { view: true, update: true },
          },
        },
      }),
      db.role.create({
        data: {
          code: 'fl29-report-manager',
          level: 3,
          nameI18n: { en: 'Report Manager' },
          permissions: { personality_report: { view: true } },
        },
      }),
      db.role.create({
        data: {
          code: 'fl29-academic-admin',
          level: 2,
          nameI18n: { en: 'Academic Admin' },
          permissions: {
            personality_question: { view: true, create: true, update: true },
            personality_assessment: {
              view: true,
              create: true,
              update: true,
              publish: true,
            },
            personality_settings: { view: true, update: true },
            personality_report: { view: true },
          },
        },
      }),
    ]);

    const privateOrg = await db.organization.create({
      data: { name: 'FL29 Private Org' },
    });
    const scopedUnit = await db.orgUnit.create({
      data: { code: 'A2-UNIT', nameI18n: { en: 'A2 Unit' } },
    });

    const owner = await createUser('a2-owner', { orgUnitId: scopedUnit.id });
    const otherLearner = await createUser('a2-other');
    const catalogAdmin = await createUser('a2-catalog', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [catalogRole.id],
    });
    const releaseAdmin = await createUser('a2-release', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [releaseRole.id],
    });
    const scopedManager = await createUser('a2-manager', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [reportRole.id],
    });
    await db.orgUnit.update({
      where: { id: scopedUnit.id },
      data: { managerUserId: scopedManager.id },
    });
    const academicAdmin = await createUser('a2-acad-admin', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [academicAdminRole.id],
    });
    const systemAdmin = await createUser('a2-sys-admin', {
      role: 'admin',
      canAccessConsole: true,
      systemAdmin: true,
    });
    const inactiveMemberAdmin = await createUser('a2-inactive-admin', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [academicAdminRole.id],
      membershipActive: false,
    });
    const crossOrgAdmin = await createUser('a2-cross-org-admin', {
      role: 'admin',
      canAccessConsole: true,
      orgId: privateOrg.id,
      roleIds: [academicAdminRole.id],
      systemAdmin: true,
    });

    const ownerAuth = await tokenFor(owner.id);
    const attempt = await http()
      .post(learner + '/attempts')
      .set(ownerAuth)
      .expect(201);
    for (const item of attempt.body.items as { id: string }[]) {
      await http()
        .put(learner + '/attempts/' + attempt.body.id + '/answers/' + item.id)
        .set(ownerAuth)
        .send({ revision: 0, score: 0 })
        .expect(200);
    }
    const submitted = await http()
      .post(learner + '/attempts/' + attempt.body.id + '/submit')
      .set(ownerAuth)
      .expect(200);
    await http()
      .get(learner + '/results/' + submitted.body.id)
      .set(ownerAuth)
      .expect(200)
      .expect('Cache-Control', 'no-store');

    const matrix = [
      {
        user: owner,
        access: { questions: false, assessments: false, reports: false, settings: false },
        q: 403,
        a: 403,
        s: 403,
        r: 403,
      },
      {
        user: otherLearner,
        access: { questions: false, assessments: false, reports: false, settings: false },
        q: 403,
        a: 403,
        s: 403,
        r: 403,
      },
      {
        user: catalogAdmin,
        access: { questions: true, assessments: false, reports: false, settings: false },
        q: 200,
        a: 403,
        s: 403,
        r: 403,
      },
      {
        user: releaseAdmin,
        access: { questions: false, assessments: true, reports: false, settings: true },
        q: 403,
        a: 200,
        s: 200,
        r: 403,
      },
      {
        user: scopedManager,
        access: { questions: false, assessments: false, reports: true, settings: false },
        q: 403,
        a: 403,
        s: 403,
        r: 200,
      },
      {
        user: academicAdmin,
        access: { questions: true, assessments: true, reports: true, settings: true },
        q: 200,
        a: 200,
        s: 200,
        r: 403,
      },
      {
        user: systemAdmin,
        access: { questions: true, assessments: true, reports: true, settings: true },
        q: 200,
        a: 200,
        s: 200,
        r: 200,
      },
      {
        user: inactiveMemberAdmin,
        access: { questions: false, assessments: false, reports: false, settings: false },
        q: 403,
        a: 403,
        s: 403,
        r: 403,
      },
      {
        user: crossOrgAdmin,
        access: { questions: false, assessments: false, reports: false, settings: false },
        q: 403,
        a: 403,
        s: 403,
        r: 403,
      },
    ];

    for (const entry of matrix) {
      const tok = await tokenFor(entry.user.id);
      await http()
        .get(learner + '/admin-access')
        .set(tok)
        .expect(200)
        .expect(({ body }) => expect(body).toMatchObject(entry.access));
      await http().get(prefix + '/questions').set(tok).expect(entry.q);
      await http().get(prefix + '/assessments').set(tok).expect(entry.a);
      await http().get(prefix + '/settings').set(tok).expect(entry.s);
      await http()
        .get(prefix + '/reports?month=2025-02')
        .set(tok)
        .expect(entry.r);

      if (entry.user.id !== owner.id) {
        const expectedPrivate =
          entry.user.id === inactiveMemberAdmin.id ||
          entry.user.id === crossOrgAdmin.id
            ? 403
            : 404;
        await http()
          .get(learner + '/attempts/' + attempt.body.id)
          .set(tok)
          .expect(expectedPrivate);
        await http()
          .get(learner + '/results/' + submitted.body.id)
          .set(tok)
          .expect(expectedPrivate);
      }
    }

    for (const blocked of [inactiveMemberAdmin, crossOrgAdmin]) {
      const tok = await tokenFor(blocked.id);
      await http().get(learner + '/overview').set(tok).expect(403);
      await http().get(learner + '/history').set(tok).expect(403);
      await http().post(learner + '/attempts').set(tok).expect(403);
    }
  }, 60_000);

  it('A3: enforces manager multi-unit scope, transfers, inactive membership, subgroup suppression, and retention worker safety', async () => {
    const reportRole = await db.role.findFirstOrThrow({
      where: { code: 'fl29-report-manager' },
    });
    const hq = await db.orgUnit.upsert({
      where: { code: 'HQ' },
      create: { code: 'HQ', nameI18n: { en: 'HQ' } },
      update: {},
    });
    const multiMgr = await createUser('a3-multi-mgr', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [reportRole.id],
    });
    const childMgr = await createUser('a3-child-mgr', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [reportRole.id],
    });
    const unitA = await db.orgUnit.create({
      data: {
        code: 'A3-UNIT-A',
        nameI18n: { en: 'Unit A' },
        parentId: hq.id,
        managerUserId: multiMgr.id,
      },
    });
    const childA1 = await db.orgUnit.create({
      data: {
        code: 'A3-CHILD-A1',
        nameI18n: { en: 'Child A1' },
        parentId: unitA.id,
        managerUserId: childMgr.id,
      },
    });
    const unitB = await db.orgUnit.create({
      data: {
        code: 'A3-UNIT-B',
        nameI18n: { en: 'Unit B' },
        parentId: hq.id,
        managerUserId: multiMgr.id,
      },
    });
    const unitC = await db.orgUnit.create({
      data: { code: 'A3-UNIT-C', nameI18n: { en: 'Unit C' }, parentId: hq.id },
    });

    const stamp = new Date('2025-03-10T12:00:00Z');
    const createdAt = new Date('2025-02-01T00:00:00Z');

    const seedCohort = async (
      tag: string,
      count: number,
      orgUnitId: string,
    ) => {
      const users = [];
      for (let i = 0; i < count; i++) {
        const u = await createUser(`${tag}-${i}`, { orgUnitId, createdAt });
        await db.personalityPreference.create({
          data: { userId: u.id, shareAggregates: true },
        });
        await db.personalityAttempt.create({
          data: {
            userId: u.id,
            versionId,
            startedAt: stamp,
            completedAt: stamp,
            status: 'COMPLETED',
            questionOrder: [],
            result: {
              create: {
                personalityType: 'ENFP',
                eiScore: 10,
                snScore: -10,
                tfScore: -10,
                jpScore: -10,
              },
            },
          },
        });
        users.push(u);
      }
      return users;
    };

    const unitADirect = await seedCohort('a3-ua', 5, unitA.id);
    await seedCohort('a3-ca1', 5, childA1.id);
    await seedCohort('a3-ub', 10, unitB.id);
    await seedCohort('a3-uc', 10, unitC.id);

    const multiAuth = await tokenFor(multiMgr.id);
    const childAuth = await tokenFor(childMgr.id);
    const reportUrl = prefix + '/reports?month=2025-03';

    await http()
      .get(reportUrl + '&orgUnitId=' + unitC.id)
      .set(multiAuth)
      .expect(400);

    const multiRes = await http().get(reportUrl).set(multiAuth).expect(200);
    expect(
      multiRes.body.rows.map(({ id }: { id: string }) => id).sort(),
    ).toEqual([unitA.id, unitB.id].sort());
    const rowA = multiRes.body.rows.find(
      ({ id }: { id: string }) => id === unitA.id,
    );
    expect(rowA.personality).toMatchObject({
      suppressed: false,
      groups: { NF: 10 },
    });

    const participant = unitADirect[0].id;
    const distribution = async () => {
      const response = await http().get(reportUrl).set(multiAuth).expect(200);
      return response.body.rows.find((row: { id: string }) => row.id === unitA.id).personality;
    };
    await db.personalityPreference.update({
      where: { userId: participant }, data: { shareAggregates: false },
    });
    expect(await distribution()).toEqual({ suppressed: true });
    await db.personalityPreference.update({
      where: { userId: participant }, data: { shareAggregates: true },
    });
    for (const [instant, suppressed] of [
      ['2025-03-31T16:59:59.999Z', false],
      ['2025-03-31T17:00:00.000Z', true],
    ] as const) {
      await db.personalityAttempt.updateMany({
        where: { userId: participant }, data: { completedAt: new Date(instant) },
      });
      expect((await distribution()).suppressed).toBe(suppressed);
    }
    await db.personalityAttempt.updateMany({
      where: { userId: participant }, data: { completedAt: stamp },
    });

    const childRes = await http().get(reportUrl).set(childAuth).expect(200);
    expect(childRes.body.rows).toHaveLength(1);
    expect(childRes.body.rows[0].id).toBe(childA1.id);
    expect(childRes.body.rows[0].participation).toEqual({ suppressed: true });
    expect(childRes.body.rows[0].personality).toEqual({ suppressed: true });

    await db.user.update({
      where: { id: unitADirect[0].id },
      data: { orgUnitId: unitC.id },
    });
    const afterTransfer = await http()
      .get(reportUrl)
      .set(multiAuth)
      .expect(200);
    expect(
      afterTransfer.body.rows.find(({ id }: { id: string }) => id === unitA.id)
        .personality,
    ).toEqual({ suppressed: true });

    await db.user.update({
      where: { id: unitADirect[0].id },
      data: { orgUnitId: unitA.id },
    });
    await db.membership.updateMany({
      where: {
        userId: unitADirect[1].id,
        organizationId: 'default-academic',
      },
      data: { active: false },
    });
    const afterInactive = await http()
      .get(reportUrl)
      .set(multiAuth)
      .expect(200);
    expect(
      afterInactive.body.rows.find(({ id }: { id: string }) => id === unitA.id)
        .personality,
    ).toEqual({ suppressed: true });

    await db.membership.updateMany({
      where: {
        userId: unitADirect[1].id,
        organizationId: 'default-academic',
      },
      data: { active: true },
    });
    await http()
      .delete(learner + '/data')
      .set(await tokenFor(unitADirect[2].id))
      .expect(204);
    const afterErase = await http().get(reportUrl).set(multiAuth).expect(200);
    expect(
      afterErase.body.rows.find(({ id }: { id: string }) => id === unitA.id)
        .personality,
    ).toEqual({ suppressed: true });

    const worker = app.get(PersonalityRetentionWorker);
    worker.onModuleInit();
    expect((worker as unknown as { timer?: unknown }).timer).toBeUndefined();

    await db.personalitySettings.update({
      where: { id: 'default-academic' },
      data: { retentionDays: 365 },
    });
    const spy = jest.spyOn(db, '$transaction');
    await Promise.all([
      worker.purge(new Date('2025-03-11T00:00:00Z')),
      worker.purge(new Date('2025-03-11T00:00:00Z')),
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    const failSpy = jest
      .spyOn(db, '$transaction')
      .mockRejectedValueOnce(new Error('transient'));
    await expect(worker.purge(new Date('2025-03-11T00:00:00Z'))).rejects.toThrow(
      'transient',
    );
    failSpy.mockRestore();
    await worker.purge(new Date('2025-03-11T00:00:00Z'));
    expect(
      (
        await db.personalitySettings.findUniqueOrThrow({
          where: { id: 'default-academic' },
        })
      ).retentionDays,
    ).toBe(365);
  }, 60_000);

  it('A4: enforces deterministic concurrency, revisions, delete-vs-submit, and non-zero scoring fixture', async () => {
    const user = await createUser('a4-user');
    const userAuth = await tokenFor(user.id);
    const attempt = await http()
      .post(learner + '/attempts')
      .set(userAuth)
      .expect(201);
    const attemptId = attempt.body.id as string;
    const items = attempt.body.items as { id: string }[];

    const [diffA, diffB] = await Promise.all([
      http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + items[0].id)
        .set(userAuth)
        .send({ revision: 0, score: 2 }),
      http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + items[1].id)
        .set(userAuth)
        .send({ revision: 0, score: -2 }),
    ]);
    expect(diffA.status).toBe(200);
    expect(diffB.status).toBe(200);
    expect(diffA.body.revision).toBe(1);
    expect(diffB.body.revision).toBe(1);

    const [sameA, sameB] = await Promise.all([
      http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + items[2].id)
        .set(userAuth)
        .send({ revision: 0, score: 1 }),
      http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + items[2].id)
        .set(userAuth)
        .send({ revision: 0, score: 3 }),
    ]);
    expect([sameA.status, sameB.status].sort()).toEqual([200, 409]);

    await http()
      .put(learner + '/attempts/' + attemptId + '/answers/' + items[0].id)
      .set(userAuth)
      .send({ revision: 0, score: -3 })
      .expect(409);

    await http()
      .put(learner + '/attempts/' + attemptId + '/answers/' + items[0].id)
      .set(userAuth)
      .send({ revision: 1, score: 1.5 })
      .expect(400);

    const dbItems = await db.personalityItem.findMany({
      where: {
        versionId: (
          await db.personalityAttempt.findUniqueOrThrow({
            where: { id: attemptId },
          })
        ).versionId,
      },
    });
    const itemById = new Map(dbItems.map((i) => [i.id, i]));
    const targetTraits: Record<string, string> = {
      EI: 'E',
      SN: 'N',
      TF: 'F',
      JP: 'P',
    };

    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const meta = itemById.get(item.id)!;
      const desired = meta.trait === targetTraits[meta.dimension!] ? 2 : -2;
      const existing = await db.personalityAnswer.findUnique({
        where: { attemptId_itemId: { attemptId, itemId: item.id } },
      });
      await http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + item.id)
        .set(userAuth)
        .send({ revision: existing?.revision ?? 0, score: desired })
        .expect(200);
    }

    const [raceSave, raceSubmit] = await Promise.all([
      http()
        .put(learner + '/attempts/' + attemptId + '/answers/' + items[0].id)
        .set(userAuth)
        .send({
          revision: (
            await db.personalityAnswer.findUniqueOrThrow({
              where: { attemptId_itemId: { attemptId, itemId: items[0].id } },
            })
          ).revision,
          score: 3,
        }),
      http()
        .post(learner + '/attempts/' + attemptId + '/submit')
        .set(userAuth),
    ]);
    expect(raceSubmit.status).toBe(200);
    expect([200, 409]).toContain(raceSave.status);

    const finalResult = await http()
      .get(learner + '/results/' + raceSubmit.body.id)
      .set(userAuth)
      .expect(200);
    expect(finalResult.body.personalityType).toBe('ENFP');
    expect(
      await db.personalityResult.count({ where: { attemptId } }),
    ).toBe(1);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: user.id } })).mbtiType,
    ).toBe('ISTJ');

    const user2 = await createUser('a4-delete-race');
    const user2Auth = await tokenFor(user2.id);
    const attempt2 = await http()
      .post(learner + '/attempts')
      .set(user2Auth)
      .expect(201);
    for (const item of attempt2.body.items as { id: string }[]) {
      await http()
        .put(
          learner + '/attempts/' + attempt2.body.id + '/answers/' + item.id,
        )
        .set(user2Auth)
        .send({ revision: 0, score: 0 })
        .expect(200);
    }
    const [delRes, subRes] = await Promise.all([
      http().delete(learner + '/data').set(user2Auth),
      http()
        .post(learner + '/attempts/' + attempt2.body.id + '/submit')
        .set(user2Auth),
    ]);
    expect(delRes.status).toBe(204);
    expect([200, 404]).toContain(subRes.status);
    expect(
      await db.personalityAttempt.count({ where: { userId: user2.id } }),
    ).toBe(0);
    expect(
      await db.personalityResult.count({
        where: { attempt: { userId: user2.id } },
      }),
    ).toBe(0);
  }, 60_000);

  it('A5: rejects malformed workbooks, stale previews, concurrent duplicate-code imports, and unauthorized roles atomically', async () => {
    const admin = await createUser('a5-admin', {
      role: 'admin',
      canAccessConsole: true,
      systemAdmin: true,
    });
    const viewOnlyRole = await db.role.create({
      data: {
        code: 'fl29-q-view-only',
        level: 3,
        nameI18n: { en: 'Question Viewer' },
        permissions: { personality_question: { view: true } },
      },
    });
    const viewOnly = await createUser('a5-view-only', {
      role: 'admin',
      canAccessConsole: true,
      roleIds: [viewOnlyRole.id],
    });
    const adminAuth = await tokenFor(admin.id);
    const viewOnlyAuth = await tokenFor(viewOnly.id);
    const releaseAdmin = await db.user.findUniqueOrThrow({
      where: { username: 'a2-release' },
    });
    const releaseAuth = await tokenFor(releaseAdmin.id);

    const url = prefix + '/questions/import';
    const header = ['code', 'dimension', 'trait', 'vi', 'en', 'zh-TW'];
    const valid = buildXlsxBuffer('Questions', [
      header,
      ['A5_Q1', 'EI', 'E', 'VI 1', 'EN 1', 'ZH 1'],
      ['A5_Q2', 'SN', 'S', 'VI 2', 'EN 2', 'ZH 2'],
    ]);

    for (const actorAuth of [viewOnlyAuth, releaseAuth]) {
      await http().get(url + '/template').set(actorAuth).expect(403);
      await http()
        .post(url + '/preview')
        .set(actorAuth)
        .attach('file', valid, 'valid.xlsx')
        .expect(403);
      await http()
        .post(url + '/commit')
        .set(actorAuth)
        .attach('file', valid, 'valid.xlsx')
        .expect(403);
    }

    await http()
      .post(url + '/preview')
      .set(adminAuth)
      .attach('file', Buffer.from('corrupt-zip'), 'bad.xlsx')
      .expect(400);
    await http()
      .post(url + '/commit')
      .set(adminAuth)
      .attach('file', valid, 'not-xlsx.csv')
      .expect(400);
    await http()
      .post(url + '/commit')
      .set(adminAuth)
      .attach(
        'file',
        buildXlsxBuffer('Questions', [['wrong', 'header'], ['A', 'B']]),
        'bad-header.xlsx',
      )
      .expect(400);
    await http()
      .post(url + '/commit')
      .set(adminAuth)
      .attach('file', buildXlsxBuffer('Questions', [header]), 'empty.xlsx')
      .expect(400);

    const staleWb = buildXlsxBuffer('Questions', [
      header,
      ['A5_STALE_1', 'EI', 'E', 'VI', 'EN', 'ZH'],
      ['A5_STALE_2', 'EI', 'I', 'VI', 'EN', 'ZH'],
    ]);
    await http()
      .post(url + '/preview')
      .set(adminAuth)
      .attach('file', staleWb, 'stale.xlsx')
      .expect(201)
      .expect(({ body }) => {
        expect(body.rows[0].errors).toEqual([]);
      });
    await http()
      .post(prefix + '/questions')
      .set(adminAuth)
      .send({
        code: 'A5_STALE_1',
        dimension: 'EI',
        trait: 'E',
        prompt: { vi: 'V', en: 'E', 'zh-TW': 'Z' },
      })
      .expect(201);
    await http()
      .post(url + '/commit')
      .set(adminAuth)
      .attach('file', staleWb, 'stale.xlsx')
      .expect(400);
    expect(
      await db.personalityQuestion.count({ where: { code: 'A5_STALE_2' } }),
    ).toBe(0);

    const [c1, c2] = await Promise.all([
      http()
        .post(url + '/commit')
        .set(adminAuth)
        .attach('file', valid, 'c1.xlsx'),
      http()
        .post(url + '/commit')
        .set(adminAuth)
        .attach('file', valid, 'c2.xlsx'),
    ]);
    expect([c1.status, c2.status].sort()).toEqual([201, 409].sort());
    expect(
      await db.personalityQuestion.count({
        where: { code: { in: ['A5_Q1', 'A5_Q2'] } },
      }),
    ).toBe(2);
  }, 60_000);
});
