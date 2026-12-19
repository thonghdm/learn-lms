import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { signSessionToken } from './test-auth-token';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { buildXlsxBuffer } from '../src/admin/courses/spreadsheet.helpers';
import { AppModule } from '../src/app.module';
import { jwtConstants } from '../src/auth/constants';
import { PrismaService } from '../src/prisma/prisma.service';
import { PersonalityRetentionWorker } from '../src/personality/personality-retention.worker';
import {
  createIsolatedPostgresTestDb,
  IsolatedPostgresTestDb,
} from './postgres-test-db';

const prefix = '/admin/personality';
const learner = '/personality';
const internalKey = 'fl29-synthetic-test-internal-key-0123456789';
const auth = (token: string) => ({
  Authorization: 'Bearer ' + token,
  'x-internal-api-key': internalKey,
});

describe('personality assessment (PostgreSQL)', () => {
  let app: INestApplication;
  let db: PrismaService;
  let isolated: IsolatedPostgresTestDb;
  let versionId: string;
  let admin: string;
  let student: string;
  let other: string;
  let studentId: string;
  let otherId: string;
  const jwt = new JwtService({ secret: jwtConstants.secret });
  const http = () => request(app.getHttpServer());
  const seed = require('../scripts/seed-personality.cjs') as {
    seedPersonality: (db: PrismaService) => Promise<void>;
  };

  async function createUser(
    username: string,
    role = 'student',
    createdAt?: Date,
  ) {
    return db.user.create({
      data: {
        username,
        email: username + '@example.test',
        password: 'fixture',
        role,
        canAccessConsole: role === 'admin',
        userRoles:
          role === 'admin'
            ? { create: { role: { connect: { code: 'system_admin' } } } }
            : undefined,
        createdAt,
        mbtiType: 'ISTJ',
        memberships: {
          create: {
            organizationId: 'default-academic',
            role: role === 'admin' ? 'admin' : 'learner',
          },
        },
      },
    });
  }

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = internalKey;
    process.env.TRAINING_WORKER_ENABLED = 'false';
    process.env.EMAIL_ENABLED = 'false';
    isolated = createIsolatedPostgresTestDb('personality');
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
    const users = await Promise.all([
      createUser('personality-admin', 'admin'),
      createUser('personality-student'),
      createUser('personality-old', 'student', new Date(2020, 0, 1)),
    ]);
    [admin, student, other] = await Promise.all(
      users.map(({ id }) => signSessionToken(db, jwt, { sub: id })),
    );
    [, studentId, otherId] = users.map(({ id }) => id);
    await db.user.update({
      where: { id: studentId },
      data: { password: await bcrypt.hash('personality-test', 4) },
    });
    await seed.seedPersonality(db);
    await seed.seedPersonality(db);
    expect(await db.personalityQuestion.count()).toBe(28);
    const version = await db.personalityVersion.findFirstOrThrow();
    versionId = version.id;
    expect(version.status).toBe('DRAFT');
    expect(
      await db.personalitySettings.findUnique({
        where: { id: 'default-academic' },
        select: { enabled: true, inviteOnLogin: true, defaultVersionId: true },
      }),
    ).toEqual({ enabled: false, inviteOnLogin: false, defaultVersionId: null });
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await isolated?.cleanup();
  });

  it('previews and imports Excel atomically with question creation permission', async () => {
    const url = prefix + '/questions/import';
    const header = ['code', 'dimension', 'trait', 'vi', 'en', 'zh-TW'];
    const row = ['IMPORT_TEST', 'EI', 'E', 'Câu hỏi', 'Question', '問題'];
    const valid = buildXlsxBuffer('Questions', [header, row]);
    const invalid = buildXlsxBuffer('Questions', [
      header,
      row,
      ['Q01', 'EI', 'J'],
    ]);
    const upload = (action: string, token: string, buffer: Buffer) =>
      http()
        .post(url + '/' + action)
        .set(auth(token))
        .attach('file', buffer, 'questions.xlsx');
    await http()
      .get(url + '/template')
      .set('Authorization', 'Bearer ' + admin)
      .expect(403);
    await upload('preview', student, valid).expect(403);
    await http()
      .get(url + '/template')
      .set(auth(admin))
      .expect(200)
      .expect('Content-Disposition', /attachment.*personality-questions\.xlsx/);
    await upload('preview', admin, invalid)
      .expect(201)
      .expect(({ body }) => {
        expect(body.rows[1]).toMatchObject({
          rowNumber: 3,
          errors: ['trait', 'prompt', 'duplicate'],
        });
      });
    await upload('commit', admin, invalid).expect(400);
    expect(
      await db.personalityQuestion.count({ where: { code: row[0] } }),
    ).toBe(0);
    await upload('commit', admin, valid)
      .expect(201)
      .expect(({ body }) => expect(body.count).toBe(1));
    await upload('commit', admin, valid).expect(400);
  }, 30_000);

  it('enforces permissions, versions, validation, and optional onboarding', async () => {
    const publish = prefix + '/assessments/' + versionId + '/publish';
    await http().post(publish).set(auth(student)).expect(403);
    const editor = await createUser('personality-editor');
    const editorRole = await db.role.create({
      data: {
        code: 'personality-editor',
        level: 3,
        nameI18n: { en: 'Editor' },
        permissions: { personality_assessment: { view: true, update: true } },
      },
    });
    await db.user.update({
      where: { id: editor.id },
      data: {
        canAccessConsole: true,
        userRoles: { create: { roleId: editorRole.id } },
      },
    });
    const editorAuth = auth(
      await signSessionToken(db, jwt, { sub: editor.id }),
    );
    await http()
      .get(learner + '/admin-access')
      .set(editorAuth)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          assessments: true,
          editVersion: true,
          publish: false,
        });
      });
    await http().post(publish).set(editorAuth).expect(403);
    await http()
      .post('/auth/login')
      .set('x-internal-api-key', internalKey)
      .send({ username: 'personality-student', password: 'personality-test' })
      .expect(201)
      .expect(({ body }) => expect(body.access_token).toBeTruthy());
    await http()
      .post(learner + '/invitation/check')
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.invite).toBe(false);
      });
    expect(
      (
        await db.personalityPreference.findUnique({
          where: { userId: studentId },
        })
      )?.invitedAt,
    ).toBeNull();
    const prompt = { vi: 'Test', en: 'Test', 'zh-TW': '測試' };
    const created = await http()
      .post(prefix + '/questions')
      .set(auth(admin))
      .send({ code: 'EXTRA', dimension: 'EI', trait: 'I', prompt })
      .expect(201);
    await http()
      .post(prefix + '/questions/' + created.body.id + '/duplicate')
      .set(auth(admin))
      .send({ code: 'EXTRA_COPY' })
      .expect(201);
    await http()
      .post(prefix + '/questions/' + created.body.id + '/archive')
      .set(auth(admin))
      .expect(201);
    const empty = await http()
      .post(prefix + '/assessments')
      .set(auth(admin))
      .send({
        name: prompt,
        description: prompt,
        minimumMinutes: 5,
        maximumMinutes: 7,
        questionIds: [],
      })
      .expect(201);
    await http()
      .post(prefix + '/assessments/' + empty.body.id + '/publish')
      .set(auth(admin))
      .expect(422);
    await http()
      .post(prefix + '/questions')
      .set(auth(admin))
      .send({ code: 'WRONG', dimension: 'EI', trait: 'J', prompt })
      .expect(400);
    await http()
      .post(prefix + '/questions')
      .set(auth(admin))
      .send({
        code: 'MISSING',
        dimension: 'EI',
        trait: 'E',
        prompt: { vi: 'Test' },
      })
      .expect(400);
    await http()
      .get(prefix + '/questions?search=energy&pageSize=10')
      .set(auth(admin))
      .expect(200);
    await http().post(publish).set(auth(admin)).expect(201);
    await http()
      .put(prefix + '/assessments/' + versionId)
      .set(auth(admin))
      .send({
        name: prompt,
        description: prompt,
        minimumMinutes: 5,
        maximumMinutes: 7,
        questionIds: [],
      })
      .expect(409);
    await http()
      .put(prefix + '/settings')
      .set(auth(admin))
      .send({
        enabled: true,
        inviteOnLogin: true,
        allowRetake: true,
        targetOrgUnitIds: [],
        defaultVersionId: versionId,
        remindAfterDays: 1,
      })
      .expect(200);
    await http()
      .post(learner + '/invitation/check')
      .set(auth(other))
      .expect(200)
      .expect(({ body }) => {
        expect(body.invite).toBe(false);
      });
    await http()
      .post(learner + '/invitation/check')
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.invite).toBe(true);
        expect(body.shareAggregates).toBe(false);
      });
    await http()
      .post(learner + '/invitation/shown')
      .set(auth(student))
      .expect(204);
    expect(
      (
        await db.personalityPreference.findUnique({
          where: { userId: studentId },
        })
      )?.invitedAt,
    ).toBeTruthy();
    await http()
      .put(learner + '/invitation')
      .set(auth(student))
      .send({ decision: 'DEFERRED' })
      .expect(204);
    await http()
      .get(learner + '/overview')
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.state).toBe('DEFERRED');
      });
    await http()
      .put(learner + '/invitation')
      .set(auth(student))
      .send({ decision: 'DECLINED' })
      .expect(204);
    await http()
      .post(learner + '/invitation/check')
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.invite).toBe(false);
        expect(body.state).toBe('DECLINED');
      });
  }, 30_000);

  it('requires active Academic membership for personality administration', async () => {
    const privateOrganization = await db.organization.create({
      data: { name: 'Personality Private Workspace' },
    });
    const foreignAdmin = await db.user.create({
      data: {
        username: 'personality-foreign-admin',
        email: 'personality-foreign-admin@example.test',
        password: 'fixture',
        role: 'admin',
        canAccessConsole: true,
        userRoles: { create: { role: { connect: { code: 'system_admin' } } } },
        memberships: {
          create: { organizationId: privateOrganization.id, role: 'admin' },
        },
      },
    });
    const inactiveAdmin = await createUser(
      'personality-inactive-admin',
      'admin',
    );
    await db.membership.updateMany({
      where: { userId: inactiveAdmin.id, organizationId: 'default-academic' },
      data: { active: false },
    });
    for (const user of [foreignAdmin, inactiveAdmin]) {
      const token = auth(await signSessionToken(db, jwt, { sub: user.id }));
      await http()
        .get(learner + '/admin-access')
        .set(token)
        .expect(200)
        .expect(({ body }) => {
          expect(Object.values(body).every((value) => value === false)).toBe(
            true,
          );
        });
      await http()
        .get(prefix + '/questions')
        .set(token)
        .expect(403);
      await http()
        .get(prefix + '/reports?month=2025-02')
        .set(token)
        .expect(403);
    }
  }, 30_000);

  it('serializes start and submit, preserves zero and an archived snapshot, and hides data from other users', async () => {
    const [one, two] = await Promise.all([
      http()
        .post(learner + '/attempts')
        .set(auth(student))
        .expect(201),
      http()
        .post(learner + '/attempts')
        .set(auth(student))
        .expect(201),
    ]);
    expect(two.body).toEqual(one.body);
    expect(one.body.items).toHaveLength(28);
    expect(one.body.items[0].trait).toBeUndefined();
    const attemptUrl = learner + '/attempts/' + one.body.id;
    await http().get(attemptUrl).set(auth(other)).expect(404);
    await http()
      .post(attemptUrl + '/submit')
      .set(auth(student))
      .expect(422);
    const question = await db.personalityQuestion.findFirstOrThrow();
    await http()
      .patch(prefix + '/questions/' + question.id)
      .set(auth(admin))
      .send({ prompt: { vi: 'Đã đổi', en: 'Changed', 'zh-TW': '已變更' } })
      .expect(200);
    const clone = await http()
      .post(prefix + '/assessments/' + versionId + '/duplicate')
      .set(auth(admin))
      .expect(201);
    await http()
      .post(prefix + '/assessments/' + clone.body.id + '/publish')
      .set(auth(admin))
      .expect(201);
    await http()
      .post(prefix + '/assessments/' + versionId + '/archive')
      .set(auth(admin))
      .expect(201);
    await http()
      .get(attemptUrl)
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual(one.body.items);
      });
    const otherItem = await db.personalityItem.findFirstOrThrow({
      where: { versionId: clone.body.id },
    });
    await http()
      .put(attemptUrl + '/answers/' + otherItem.id)
      .set(auth(student))
      .send({ revision: 0, score: 0 })
      .expect(404);
    const firstAnswerUrl = attemptUrl + '/answers/' + one.body.items[0].id;
    await http()
      .put(firstAnswerUrl)
      .set(auth(other))
      .send({ revision: 0, score: 0 })
      .expect(404);
    await http()
      .put(firstAnswerUrl)
      .set(auth(student))
      .send({ revision: 0, score: 4 })
      .expect(400);
    for (const { id } of one.body.items as { id: string }[]) {
      await http()
        .put(attemptUrl + '/answers/' + id)
        .set(auth(student))
        .send({ revision: 0, score: 0 })
        .expect(200);
    }
    await http()
      .get(attemptUrl)
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.answers).toHaveLength(28);
        expect(body.answers.every(({ score }) => score === 0)).toBe(true);
      });
    const [first, retry] = await Promise.all([
      http()
        .post(attemptUrl + '/submit')
        .set(auth(student))
        .expect(200),
      http()
        .post(attemptUrl + '/submit')
        .set(auth(student))
        .expect(200),
    ]);
    expect(retry.body.id).toBe(first.body.id);
    await http()
      .put(firstAnswerUrl)
      .set(auth(student))
      .send({ revision: 1, score: 1 })
      .expect(409);
    const resultUrl = learner + '/results/' + first.body.id;
    await http().get(resultUrl).set(auth(other)).expect(404);
    await http().get(resultUrl).set(auth(admin)).expect(404);
    await http()
      .get(resultUrl)
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.personalityType).toBe('XXXX');
      });
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: studentId } })).mbtiType,
    ).toBe('ISTJ');
    await http()
      .get(learner + '/history')
      .set(auth(student))
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toHaveLength(1);
      });
    await http()
      .put(prefix + '/settings')
      .set(auth(admin))
      .send({
        enabled: true,
        inviteOnLogin: true,
        allowRetake: true,
        targetOrgUnitIds: [],
        defaultVersionId: clone.body.id,
      })
      .expect(200);
    await http()
      .get(prefix + '/assessments')
      .set(auth(admin))
      .expect(200)
      .expect(({ body }) => {
        expect(
          body.filter(({ isDefault }) => isDefault).map(({ id }) => id),
        ).toEqual([clone.body.id]);
      });
    const retake = await http()
      .post(learner + '/attempts')
      .set(auth(student))
      .expect(201);
    expect(retake.body.id).not.toBe(one.body.id);
    expect(retake.body.items.map(({ id }) => id)).not.toContain(
      one.body.items[0].id,
    );
  }, 45_000);

  it('suppresses small cells and removes withdrawn consent on the next report', async () => {
    const old = new Date(2025, 0, 15);
    const helpers = await Promise.all(
      Array.from({ length: 11 }, (_, i) =>
        createUser('cohort-' + i, 'student', old),
      ),
    );
    await Promise.all(
      Array.from({ length: 9 }, (_, i) =>
        createUser('cohort-noncontrib-' + i, 'student', old),
      ),
    );
    const reportUrl = prefix + '/reports?month=2025-02';
    const stamp = new Date('2025-02-02T12:00:00Z');
    const addResult = async (user: (typeof helpers)[number]) => {
      await db.personalityAttempt.create({
        data: {
          userId: user.id,
          versionId,
          startedAt: stamp,
          completedAt: stamp,
          status: 'COMPLETED',
          questionOrder: [],
          result: {
            create: {
              personalityType: 'INTJ',
              eiScore: -21,
              snScore: -21,
              tfScore: 21,
              jpScore: 21,
            },
          },
        },
      });
    };
    const report = async () =>
      (await http().get(reportUrl).set(auth(admin)).expect(200)).body.rows[0]
        .personality;
    expect(await report()).toEqual({ suppressed: true });
    for (const [index, user] of helpers.entries()) {
      await db.personalityPreference.create({
        data: { userId: user.id, shareAggregates: true },
      });
      await addResult(user);
      if (index === 0) expect(await report()).toEqual({ suppressed: true });
      if (index === 8) {
        await addResult(user);
        expect(await report()).toEqual({ suppressed: true });
      }
    }
    expect((await report()).groups.NT).toBe(11);
    await http()
      .put(learner + '/consent')
      .set(auth(await signSessionToken(db, jwt, { sub: helpers[10].id })))
      .send({ shareAggregates: false })
      .expect(204);
    await http().get(reportUrl).set(auth(student)).expect(403);
    await http()
      .get(reportUrl + '&versionId=' + versionId)
      .set(auth(admin))
      .expect(400);
    await http()
      .get(reportUrl)
      .set(auth(admin))
      .expect(200)
      .expect('Cache-Control', 'no-store')
      .expect(({ body }) => {
        expect(body.rows[0].participation).toMatchObject({
          suppressed: false,
          total: 21,
          statuses: { completed: 11, notStarted: 10 },
        });
        expect(body.rows[0].personality).toEqual({ suppressed: true });
      });
    await http()
      .put(learner + '/consent')
      .set(auth(await signSessionToken(db, jwt, { sub: helpers[0].id })))
      .send({ shareAggregates: false })
      .expect(204);
    await http()
      .get(reportUrl)
      .set(auth(admin))
      .expect(200)
      .expect(({ body }) => {
        expect(body.rows[0].personality).toEqual({ suppressed: true });
      });
    expect(
      await db.personalityPreference.findUnique({ where: { userId: otherId } }),
    ).toBeNull();
  }, 30_000);

  it('publishes finite regions only to their managers', async () => {
    const reportRole = await db.role.create({
      data: {
        code: 'personality-report',
        level: 3,
        nameI18n: { en: 'Report' },
        permissions: { personality_report: { view: true } },
      },
    });
    const manager = await createUser('personality-manager');
    await db.user.update({
      where: { id: manager.id },
      data: {
        canAccessConsole: true,
        userRoles: { create: { roleId: reportRole.id } },
      },
    });
    const hq = await db.orgUnit.upsert({
      where: { code: 'HQ' },
      create: { code: 'HQ', nameI18n: { en: 'Headquarters' } },
      update: {},
    });
    const west = await db.orgUnit.create({
      data: {
        code: 'PT-WEST',
        nameI18n: { en: 'West' },
        parentId: hq.id,
        managerUserId: manager.id,
      },
    });
    const east = await db.orgUnit.create({
      data: { code: 'PT-EAST', nameI18n: { en: 'East' }, parentId: hq.id },
    });
    const existing = await db.user.findMany({
      where: { username: { startsWith: 'cohort-' } },
    });
    await db.user.updateMany({
      where: { id: { in: existing.map(({ id }) => id) } },
      data: { orgUnitId: west.id },
    });
    await db.user.update({
      where: { id: otherId },
      data: { orgUnitId: west.id },
    });
    const old = new Date('2025-01-15T00:00:00Z');
    const eastUsers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        createUser('east-' + i, 'student', old),
      ),
    );
    await db.user.updateMany({
      where: { id: { in: eastUsers.map(({ id }) => id) } },
      data: { orgUnitId: east.id },
    });
    const regionUrl = prefix + '/reports?month=2025-02';
    const managerAuth = auth(
      await signSessionToken(db, jwt, { sub: manager.id }),
    );
    await http()
      .get(regionUrl)
      .set(managerAuth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.rows.map(({ id }) => id)).toEqual([west.id]);
      });
    await http()
      .get(regionUrl)
      .set(auth(admin))
      .expect(200)
      .expect(({ body }) => {
        expect(body.rows.map(({ id }) => id)).toEqual(
          expect.arrayContaining([west.id, east.id]),
        );
        expect(body.rows.map(({ id }) => id)).not.toContain(null);
      });

    const childManager = await createUser('personality-child-manager');
    await db.user.update({
      where: { id: childManager.id },
      data: {
        canAccessConsole: true,
        userRoles: { create: { roleId: reportRole.id } },
      },
    });
    const child = await db.orgUnit.create({
      data: {
        code: 'PT-WEST-CHILD',
        nameI18n: { en: 'West Child' },
        parentId: west.id,
        managerUserId: childManager.id,
      },
    });
    await db.user.updateMany({
      where: { id: { in: existing.slice(0, 5).map(({ id }) => id) } },
      data: { orgUnitId: child.id },
    });
    await http()
      .get(regionUrl)
      .set(auth(await signSessionToken(db, jwt, { sub: childManager.id })))
      .expect(200)
      .expect(({ body }) => {
        expect(body.rows.map(({ id }) => id)).toEqual([child.id]);
      });
  }, 30_000);

  it('purges expired and user-erased attempts while preserving version snapshots and legacy MBTI', async () => {
    await db.personalitySettings.update({
      where: { id: 'default-academic' },
      data: { retentionDays: 1 },
    });
    await app
      .get(PersonalityRetentionWorker)
      .purge(new Date('2025-02-05T00:00:00Z'));
    expect(
      await db.personalityAttempt.count({
        where: { completedAt: { lt: new Date('2025-02-04T00:00:00Z') } },
      }),
    ).toBe(0);
    expect(
      await db.personalityAttempt.count({ where: { userId: studentId } }),
    ).toBe(2);
    await http()
      .delete(learner + '/data')
      .set(auth(student))
      .expect(204);
    expect(
      await db.personalityAttempt.count({ where: { userId: studentId } }),
    ).toBe(0);
    expect(await db.personalityItem.count({ where: { versionId } })).toBe(28);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: studentId } })).mbtiType,
    ).toBe('ISTJ');
  }, 30_000);
});
