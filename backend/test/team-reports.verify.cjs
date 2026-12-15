/**
 * Isolated PostgreSQL + HTTP verification for Team Center reports (Phase 1 / Task 4).
 * Boots the real Nest AppModule (validates DI wiring) against a temporary schema.
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/team-reports.verify.cjs
 */
require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });
const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL.');
const schemaName = `e2e_team_reports_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();
execFileSync(process.execPath, [require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] }), 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});
process.env.DATABASE_URL = databaseUrl;
process.env.AUTO_MIGRATE = 'false';

const dist = (p) => require(path.join(BACKEND_ROOT, 'dist', p));

async function run() {
  const { NestFactory } = require('@nestjs/core');
  const { ValidationPipe } = require('@nestjs/common');
  const { JwtService } = require('@nestjs/jwt');
  const { AppModule } = dist('app.module');
  const { PrismaService } = dist('prisma/prisma.service');
  const { ReportDataService } = dist('admin/overview/report-data.service');
  const { REPORT_CSV_MAX_ROWS } = dist('admin/overview/report-data.service');
  const { jwtConstants } = dist('auth/constants');
  const { INTERNAL_API_KEY_HEADER, resolveInternalApiKey } = dist('auth/internal-api-key.guard');
  const { signSessionToken } = require('./test-auth-token.cjs');
  const internalKey = resolveInternalApiKey();

  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(0);
  const base = await app.getUrl().then((u) => u.replace('[::1]', 'localhost'));
  const db = app.get(PrismaService);
  const jwt = new JwtService({ secret: jwtConstants.secret });
  let passed = 0;
  const pass = (l) => {
    passed++;
    console.log(`  [PASS] ${l}`);
  };
  const tokens = new Map();
  const get = async (user, url) => {
    let token = tokens.get(user.id);
    if (!token) {
      token = await signSessionToken(db, jwt, { sub: user.id });
      tokens.set(user.id, token);
    }
    const headers = { Authorization: `Bearer ${token}` };
    if (internalKey) {
      headers[INTERNAL_API_KEY_HEADER] = internalKey;
    }
    const res = await fetch(base + url, { headers });
    const buf = Buffer.from(await res.arrayBuffer());
    const bom = buf.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]));
    const text = buf.toString('utf8').replace(/^\uFEFF/, '');
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, text, json, bom };
  };

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });
    const mkUser = (name, orgUnitId) =>
      db.user.create({
        data: {
          username: name,
          email: `${name}@t.invalid`,
          password: 'h',
          employeeCode: `EC_${name}`,
          orgUnitId,
          memberships: { create: { organizationId: 'default-academic', role: 'student', active: true } },
        },
      });
    const mgrN = await mkUser('mgr_north');
    const mgrS = await mkUser('mgr_south');
    const plain = await mkUser('plain');
    const unit = (code, parentId, managerUserId) =>
      db.orgUnit.create({
        data: { code, nameI18n: { vi: code, en: code, 'zh-TW': code }, parentId: parentId ?? null, managerUserId: managerUserId ?? null },
      });
    const north = await unit('NORTH', null, mgrN.id);
    const store1 = await unit('STORE1', north.id);
    const south = await unit('SOUTH', null, mgrS.id);
    const store2 = await unit('STORE2', south.id);
    const u1 = await mkUser('n_u1', store1.id);
    const u2 = await mkUser('n_u2', store1.id);
    const u3 = await mkUser('s_u3', store2.id);
    const course = await db.course.create({
      data: { title: 'Course X', price: 0, authorId: plain.id, organizationId: 'default-academic', status: 'PUBLISHED' },
    });
    const lesson = await db.lesson.create({ data: { title: 'L1', order: 1, courseId: course.id } });
    for (const u of [u1, u2, u3]) await db.enrollment.create({ data: { userId: u.id, courseId: course.id, status: 'ACTIVE' } });
    for (const [u, n] of [[u1, 3], [u3, 5]])
      await db.videoProgress.create({ data: { userId: u.id, lessonId: lesson.id, courseId: course.id, viewCount: n, watchTime: 10 } });

    const tpl = await db.surveyTemplate.create({ data: { nameI18n: { vi: 't' }, questionsJson: [] } });
    await db.courseReview.create({ data: { userId: u1.id, courseId: course.id, rating: 5, comment: 'great', anonymous: false } });
    await db.courseSurveyResponse.create({
      data: {
        userId: u1.id, courseId: course.id, surveyTemplateId: tpl.id,
        answersJson: [{ questionId: 'nps', prompt: 'NPS', type: 'SCALE', value: 10 }],
      },
    });
    await db.courseReview.create({ data: { userId: u2.id, courseId: course.id, rating: 2, comment: 'secret', anonymous: true } });
    await db.courseReview.create({ data: { userId: u3.id, courseId: course.id, rating: 5, comment: 'south only', anonymous: false } });

    // scope + cross-manager 403
    let r = await get(plain, '/team-center/scope');
    assert.equal(r.status, 200);
    assert.equal(r.json.hasAccess, false);
    r = await get(plain, '/team-center/reports/units');
    assert.equal(r.status, 403);
    r = await get(mgrN, `/team-center/reports/units?orgUnitId=${south.id}`);
    assert.equal(r.status, 403);
    for (const rep of ['repeat-views', 'satisfaction']) {
      r = await get(mgrN, `/team-center/reports/${rep}?orgUnitId=${south.id}`);
      assert.equal(r.status, 403, rep);
      r = await get(mgrN, `/team-center/reports/${rep}/export.csv?orgUnitId=${south.id}`);
      assert.equal(r.status, 403, `${rep} csv`);
    }
    pass('Manager A gets 403 for manager B unit on every report/export; plain user 403');

    // filters
    r = await get(mgrN, '/team-center/filters');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.units.map((u) => u.code).sort(), ['NORTH', 'STORE1']);
    assert.equal(r.json.courses.length, 1);
    pass('filters expose only managed units and published courses');

    // units tree + csv
    r = await get(mgrN, '/team-center/reports/units');
    assert.equal(r.status, 200);
    assert.equal(r.json.summary.distinctEmployees, 2);
    assert.equal(r.json.tree[0].children[0].code, 'STORE1');
    r = await get(mgrN, '/team-center/reports/units/export.csv');
    assert.equal(r.bom, true, 'CSV must start with UTF-8 BOM');
    pass('units tree is scoped; CSV has BOM');

    // repeat views scoped
    r = await get(mgrN, '/team-center/reports/repeat-views?minViews=2');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.items.map((i) => i.username), ['n_u1']);
    r = await get(mgrN, '/team-center/reports/repeat-views/export.csv?minViews=2');
    assert.equal(r.bom, true, 'CSV must start with UTF-8 BOM');
    assert.ok(!r.text.includes('s_u3'));
    pass('repeat-views returns only users in the manager tree; CSV BOM');

    // satisfaction real + anonymous
    r = await get(mgrN, '/team-center/reports/satisfaction');
    assert.equal(r.status, 200);
    assert.equal(r.json.privacy.anonymousSuppressed, true);
    assert.equal(r.json.summary.totalResponses, 1);
    assert.equal(r.json.summary.averageRating, 5);
    assert.equal(r.json.summary.npsScore, 100);
    assert.equal(r.json.items.some((i) => i.anonymous), false);
    const named = r.json.items.find((i) => !i.anonymous);
    assert.equal(named.username, 'n_u1');
    assert.equal(named.npsScore, 10);
    assert.ok(!JSON.stringify(r.json).includes('s_u3'));
    assert.ok(!JSON.stringify(r.json).includes('secret'));
    r = await get(mgrN, '/team-center/reports/satisfaction/export.csv');
    assert.equal(r.bom, true, 'CSV must start with UTF-8 BOM');
    assert.ok(!r.text.includes('n_u2') && !r.text.includes('s_u3') && !r.text.includes('secret'));

    for (let idx = 1; idx <= 4; idx++) {
      const extraAnon = await mkUser(`n_anon_${idx}`, store1.id);
      await db.enrollment.create({ data: { userId: extraAnon.id, courseId: course.id, status: 'ACTIVE' } });
      await db.courseReview.create({ data: { userId: extraAnon.id, courseId: course.id, rating: 3, comment: `anon_${idx}`, anonymous: true } });
    }
    r = await get(mgrN, '/team-center/reports/satisfaction');
    assert.equal(r.status, 200);
    assert.equal(r.json.privacy.anonymousSuppressed, false);
    assert.equal(r.json.summary.totalResponses, 6);
    const anon = r.json.items.find((i) => i.anonymous);
    assert.ok(anon);
    assert.equal(anon.id, null);
    assert.equal(anon.username, null);
    assert.equal(anon.email, null);
    assert.equal(anon.employeeCode, null);
    assert.equal(anon.userId, null);
    assert.equal(anon.orgUnitName, null);
    assert.equal(anon.submittedAt, null);
    r = await get(mgrN, '/team-center/reports/satisfaction/export.csv');
    assert.equal(r.bom, true);
    assert.ok(r.text.includes('secret'));
    assert.ok(!r.text.includes('n_u2') && !r.text.includes('s_u3'));
    pass('satisfaction enforces <5 suppression and >=5 redacted anonymous reporting in JSON & CSV');

    const reports = app.get(ReportDataService);
    const originalRows = reports.rows;
    const originalRepeatCount = reports.repeatViewsCount;
    const originalSatisfactionReport = reports.satisfactionReport;
    let countScope;
    reports.rows = async () => {
      throw new Error('CSV rows were materialized before enforcing the limit');
    };
    reports.repeatViewsCount = async (query, scope) => {
      countScope = { query, scope };
      return REPORT_CSV_MAX_ROWS + 1;
    };
    r = await get(mgrN, `/team-center/reports/repeat-views/export.csv?minViews=5&orgUnitId=${store1.id}`);
    assert.equal(r.status, 413);
    assert.match(r.text, /10,000/);
    assert.equal(countScope.query.minViews, 5);
    assert.ok(countScope.scope.allowedOrgUnitIds.includes(store1.id));
    reports.repeatViewsCount = originalRepeatCount;
    reports.rows = originalRows;
    reports.repeatViewsCount = async () => REPORT_CSV_MAX_ROWS;
    r = await get(mgrN, '/team-center/reports/repeat-views/export.csv?minViews=5');
    assert.equal(r.status, 200, 'exactly 10,000 rows stays exportable');
    assert.equal(r.bom, true);
    reports.repeatViewsCount = originalRepeatCount;
    reports.satisfactionReport = originalSatisfactionReport;
    pass('repeat-view export enforces 10,000-row limit and remains exportable at the boundary');

    const q = { page: 1, pageSize: 50, mode: 'course', minViews: 2 };
    const units = await reports.report('units', q);
    assert.ok(units.items.every((i) => 'unitId' in i && 'totalUsers' in i && 'averageProgress' in i));
    assert.ok(units.tree.length >= 2 && units.summary.distinctEmployees === 7);
    const sat = await reports.report('satisfaction', q);
    assert.equal(sat.summary.totalResponses, 7);
    assert.equal(sat.pagination.total ?? sat.pagination.totalItems ?? 7, 7);
    pass('Admin report contract preserved ({summary, items, pagination}) with units tree and real satisfaction');

    console.log(`\nAll ${passed} team-report scenarios passed on schema ${schemaName}`);
  } finally {
    await app.close().catch(() => {});
    const { PrismaClient } = require('@prisma/client');
    const c = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    await c.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await c.$disconnect();
  }
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
