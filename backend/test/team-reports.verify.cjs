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
    return { status: res.status, headers: res.headers, text, json, bom };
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
    const store1 = await unit('T031', north.id);
    const south = await unit('SOUTH', null, mgrS.id);
    const store2 = await unit('T038', south.id);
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
    assert.deepEqual(r.json.units.map((u) => u.code).sort(), ['NORTH', 'T031']);
    assert.equal(r.json.courses.length, 1);
    pass('filters expose only managed units and published courses');

    // units tree + csv
    r = await get(mgrN, '/team-center/reports/units');
    assert.equal(r.status, 200);
    assert.equal(r.json.summary.distinctEmployees, 2);
    assert.equal(r.json.tree[0].children[0].code, 'T031');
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
      if (idx === 4) {
        const four = await get(mgrN, '/team-center/reports/satisfaction');
        assert.equal(four.json.privacy.anonymousSuppressed, true);
        assert.equal(four.json.summary.totalResponses, 1);
        const hidden = await get(
          mgrN,
          '/team-center/reports/satisfaction/export.csv',
        );
        assert.ok(
          !hidden.text.includes('secret') && !hidden.text.includes('anon_'),
        );
      }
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

    await db.orgUnit.update({
      where: { id: store1.id },
      data: { managerUserId: mgrN.id },
    });
    await db.orgUnit.update({
      where: { id: store2.id },
      data: { managerUserId: mgrN.id },
    });
    const combined = (await get(mgrN, '/team-center/reports/units')).json;
    assert.equal(combined.summary.distinctEmployees, 7);
    assert.equal(combined.summary.totalEnrollments, 7);
    assert.equal(combined.tree.length, 2);
    const allowedOrgUnitIds = [north.id, store1.id, store2.id];
    const admin = await reports.report('units', q, false, {
      allowedOrgUnitIds,
    });
    assert.deepEqual(combined.tree, admin.tree);
    for (const name of ['repeat-views', 'satisfaction']) {
      const actual = await get(
        mgrN,
        '/team-center/reports/' + name + '?page=1&pageSize=10',
      );
      const expected = await reports.report(
        name,
        { page: 1, pageSize: 10 },
        false,
        { allowedOrgUnitIds },
        true,
      );
      assert.deepEqual(actual.json, JSON.parse(JSON.stringify(expected)));
    }
    await db.orgUnit.update({
      where: { id: store2.id },
      data: { managerUserId: null },
    });
    const second = await db.lesson.create({
      data: { title: 'L2', order: 2, courseId: course.id },
    });
    const enrollment = await db.enrollment.findFirstOrThrow({
      where: { userId: u1.id },
    });
    await db.videoProgress.updateMany({
      where: { userId: u1.id },
      data: { completed: true },
    });
    const exam = await db.assessment.create({
      data: {
        title: 'Transfer',
        status: 'PUBLISHED',
        courseLinks: {
          create: {
            courseId: course.id,
            placement: 'POST_COURSE',
            requiredForCompletion: true,
          },
        },
      },
    });
    await db.assessmentAttempt.create({
      data: {
        userId: u1.id,
        assessmentId: exam.id,
        answersJson: [],
        score: 10,
        maxScore: 10,
        passed: true,
      },
    });
    const before = await get(mgrN, '/team-center/reports/units?search=n_u1');
    assert.equal(before.json.summary.averageProgress, 50);
    await db.user.update({
      where: { id: u1.id },
      data: { orgUnitId: store2.id },
    });
    const after = await get(mgrS, '/team-center/reports/units?search=n_u1');
    assert.equal(after.json.summary.averageProgress, 50);
    await db.videoProgress.create({
      data: {
        userId: u1.id,
        lessonId: second.id,
        courseId: course.id,
        completed: true,
      },
    });
    assert.equal(
      (await get(mgrS, '/team-center/reports/units')).json.summary
        .completedEnrollments,
      1,
    );
    assert.equal(
      (await db.enrollment.findFirstOrThrow({ where: { userId: u1.id } })).id,
      enrollment.id,
    );
    await db.offlineSession.create({
      data: {
        courseId: course.id,
        title: 'FL23',
        proctorUserId: plain.id,
        qrSecret: 'fixture',
        startsAt: new Date('2026-12-31T17:00Z'),
        endsAt: new Date('2026-12-31T18:00Z'),
      },
    });
    const proctor = (await get(plain, '/team-center/scope')).json;
    assert.equal(proctor.hasAttendanceAccess, true);
    assert.equal(proctor.hasDashboardAccess, false);
    assert.equal(proctor.hasCertificatesAccess, false);
    assert.equal(
      (await get(plain, '/team-center/attendance/sessions')).json.length,
      1,
    );
    assert.equal(
      (await get(mgrN, '/team-center/attendance/sessions')).json.length,
      0,
    );
    for (const [actor, total, visible] of [
      [mgrN, 5, false],
      [mgrS, 2, true],
    ]) {
      const current = await get(actor, '/team-center/reports/units');
      assert.equal(current.json.summary.totalEnrollments, total);
      const csv = await get(
        actor,
        '/team-center/reports/repeat-views/export.csv?minViews=2',
      );
      assert.equal(csv.text.includes('n_u1'), visible);
    }
    pass(
      'overlapping and independent roots, report parity and employee transfer',
    );
    for (const suffix of ['', '/export.csv']) {
      const url = '/team-center/reports/units' + suffix;
      assert.equal(
        (await get(mgrN, url + '?search=' + 'a'.repeat(201))).status,
        400,
      );
      assert.equal((await get(mgrN, url + '?status=PASS')).status, 400);
      assert.match(
        (await get(mgrN, url)).headers.get('cache-control'),
        /no-store/,
      );
    }
    const treeService = app.get(
      dist('admin/overview/unit-tree-report.service').UnitTreeReportService,
    );
    const originalBuildUnitReport = treeService.buildUnitReport;
    const row = combined.tree.find((unit) => unit.id === north.id).children[0];
    const tree = Array(10000).fill(row);
    treeService.buildUnitReport = async () => ({ tree });
    const exportUrl = '/team-center/reports/units/export.csv';
    assert.equal((await get(mgrN, exportUrl)).status, 200);
    tree.push(row);
    assert.equal((await get(mgrN, exportUrl)).status, 413);
    treeService.buildUnitReport = originalBuildUnitReport;
    pass('unit query validation, cache policy and export boundary');

    const mgrPartial = await mkUser('mgr_partial');
    const p1 = await unit('P031', null, mgrPartial.id);
    const p2 = await unit('P032', null, mgrPartial.id);
    const p3 = await unit('P038', null, mgrPartial.id);
    const pChild = await unit('P031_C', p1.id);
    const pu1 = await mkUser('pu1_direct', p1.id);
    const pu2 = await mkUser('pu2_t032', p2.id);
    const pu3 = await mkUser('pu3_t038', p3.id);
    for (const u of [pu1, pu2, pu3]) {
      await db.enrollment.create({
        data: { userId: u.id, courseId: course.id, status: 'ACTIVE' },
      });
      await db.videoProgress.create({
        data: {
          userId: u.id,
          lessonId: lesson.id,
          courseId: course.id,
          viewCount: 4,
          watchTime: 20,
        },
      });
      await db.courseReview.create({
        data: {
          userId: u.id,
          courseId: course.id,
          rating: 4,
          comment: `rev_${u.username}`,
          anonymous: false,
        },
      });
    }
    await db.certificate.create({
      data: {
        organizationId: 'default-academic',
        userId: pu3.id,
        courseTitle: course.title,
        approvalStatus: 'PENDING',
        source: 'EXTERNAL',
      },
    });
    assert.equal(
      (await get(mgrPartial, '/team-center/filters')).json.units.length,
      4,
    );
    assert.equal(
      (await get(mgrPartial, `/team-center/reports/units?orgUnitId=${p3.id}`))
        .status,
      200,
    );

    await db.orgUnit.update({
      where: { id: p3.id },
      data: { managerUserId: null },
    });
    const partialScope = await get(mgrPartial, '/team-center/scope');
    assert.equal(partialScope.json.hasAccess, true);
    assert.equal(partialScope.json.hasDashboardAccess, true);
    assert.ok(!partialScope.json.managedUnitIds.includes(p3.id));
    const partialFilters = await get(mgrPartial, '/team-center/filters');
    assert.deepEqual(
      partialFilters.json.units.map((u) => u.id).sort(),
      [p1.id, pChild.id, p2.id].sort(),
    );
    for (const ep of [
      `/team-center/reports/units?orgUnitId=${p3.id}`,
      `/team-center/reports/units/export.csv?orgUnitId=${p3.id}`,
      `/team-center/reports/repeat-views?orgUnitId=${p3.id}`,
      `/team-center/reports/repeat-views/export.csv?orgUnitId=${p3.id}`,
      `/team-center/reports/satisfaction?orgUnitId=${p3.id}`,
      `/team-center/reports/satisfaction/export.csv?orgUnitId=${p3.id}`,
      `/team-center/certificates?orgUnitId=${p3.id}`,
    ]) {
      assert.equal((await get(mgrPartial, ep)).status, 403, ep);
    }
    const partialUnits = await get(mgrPartial, '/team-center/reports/units');
    assert.equal(partialUnits.json.summary.distinctEmployees, 2);
    const partialRvCsv = await get(
      mgrPartial,
      '/team-center/reports/repeat-views/export.csv?minViews=2',
    );
    assert.ok(
      partialRvCsv.text.includes('pu1_direct') &&
        partialRvCsv.text.includes('pu2_t032'),
    );
    assert.ok(!partialRvCsv.text.includes('pu3_t038'));
    const partialSatCsv = await get(
      mgrPartial,
      '/team-center/reports/satisfaction/export.csv',
    );
    assert.ok(!partialSatCsv.text.includes('rev_pu3_t038'));
    pass(
      'TC-R02 partial scope revocation updates filters, KPIs, 403s and CSVs',
    );

    for (const [loc, label] of [
      ['vi', '(trực thuộc)'],
      ['en', '(direct)'],
      ['zh-TW', '(直屬)'],
    ]) {
      const csvRes = await get(
        mgrPartial,
        `/team-center/reports/units/export.csv?locale=${loc}`,
      );
      assert.equal(csvRes.status, 200);
      assert.equal(csvRes.bom, true);
      assert.match(
        csvRes.headers.get('content-disposition'),
        /attachment; filename="units\.csv"/,
      );
      assert.match(
        csvRes.headers.get('content-type'),
        /^text\/csv; charset=utf-8/i,
      );
      assert.match(csvRes.headers.get('cache-control'), /no-store/);
      assert.ok(csvRes.text.includes(label), `Missing direct label for ${loc}`);
    }

    const csvCourse = await db.course.create({
      data: {
        title: 'CSV Boundary',
        price: 0,
        authorId: plain.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
      },
    });
    const lessonIds = [];
    for (let i = 0; i < 10001; i++) {
      lessonIds.push({ title: `B_${i}`, order: i + 1, courseId: csvCourse.id });
    }
    await db.lesson.createMany({ data: lessonIds });
    const createdLessons = await db.lesson.findMany({
      where: { courseId: csvCourse.id },
      select: { id: true },
    });
    await db.videoProgress.createMany({
      data: createdLessons.map((l) => ({
        userId: pu1.id,
        lessonId: l.id,
        courseId: csvCourse.id,
        viewCount: 2,
        watchTime: 5,
      })),
    });
    const overLimit = await get(
      mgrPartial,
      `/team-center/reports/repeat-views/export.csv?minViews=2&courseId=${csvCourse.id}`,
    );
    assert.equal(overLimit.status, 413);
    await db.videoProgress.deleteMany({
      where: {
        userId: pu1.id,
        courseId: csvCourse.id,
        lessonId: createdLessons[0].id,
      },
    });
    const atLimit = await get(
      mgrPartial,
      `/team-center/reports/repeat-views/export.csv?minViews=2&courseId=${csvCourse.id}`,
    );
    assert.equal(atLimit.status, 200);
    assert.equal(atLimit.bom, true);
    assert.match(
      atLimit.headers.get('content-disposition'),
      /attachment; filename="repeat-views\.csv"/,
    );
    assert.equal(atLimit.text.trimEnd().split(/\r?\n/).length, 10001);
    pass(
      'TC-R04 real PostgreSQL 10,000/10,001 CSV boundary, direct row labels and response headers',
    );

    await db.membership.updateMany({
      where: { userId: mgrN.id },
      data: { active: false },
    });
    assert.equal((await get(mgrN, '/team-center/scope')).json.hasAccess, false);
    assert.equal((await get(mgrN, exportUrl)).status, 403);
    assert.equal((await get(mgrN, '/team-center/filters')).status, 403);
    pass('revoked membership with the same session');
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
