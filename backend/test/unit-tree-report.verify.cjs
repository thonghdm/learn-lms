/**
 * Isolated PostgreSQL verification for Team Center unit-tree report (Phase 1 / Task 3):
 *  (1) Parent with 3 direct employees + 2 child units (5 each) => 13 employees, children + "(direct)" row (3)
 *  (2) enrollment.progress=100 but required homework only SUBMITTED => NOT completed
 *  (3) overdue counts only incomplete enrollments with dueAt in the past
 *  (4) users shared by multiple roots are de-duplicated; summary KPIs match
 *  (5) query count is constant w.r.t. number of users/units
 *  (6) CSV has UTF-8 BOM and hierarchical order
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/unit-tree-report.verify.cjs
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
const schemaName = `e2e_unit_tree_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();
execFileSync(process.execPath, [require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] }), 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});
const dist = (p) => require(path.join(BACKEND_ROOT, 'dist', p));
const { PrismaService } = dist('prisma/prisma.service');
const { CourseProgressBatchService } = dist('admin/overview/course-progress-batch.service');
const { UnitTreeReportService } = dist('admin/overview/unit-tree-report.service');

async function run() {
  const db = new PrismaService({
    datasources: { db: { url: databaseUrl } },
    log: [{ emit: 'event', level: 'query' }],
  });
  let queries = 0;
  db.$on('query', () => queries++);
  await db.$connect();
  const report = new UnitTreeReportService(db, new CourseProgressBatchService(db));
  let passed = 0;
  const pass = (l) => {
    passed++;
    console.log(`  [PASS] ${l}`);
  };
  const past = new Date(Date.now() - 86400000 * 3);

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });
    const author = await db.user.create({ data: { username: 'author', email: 'author@t.invalid', password: 'h' } });
    const mkUser = (name, orgUnitId) =>
      db.user.create({
        data: {
          username: name,
          email: `${name}@t.invalid`,
          password: 'h',
          orgUnitId,
          memberships: { create: { organizationId: 'default-academic', role: 'student', active: true } },
        },
      });
    const unit = (code, parentId) =>
      db.orgUnit.create({ data: { code, nameI18n: { vi: code, en: code, 'zh-TW': code }, parentId: parentId ?? null } });
    const P = await unit('P');
    const C1 = await unit('C1', P.id);
    const C2 = await unit('C2', P.id);

    const direct = [];
    for (let i = 0; i < 3; i++) direct.push(await mkUser(`p_${i}`, P.id));
    const c1 = [];
    const c2 = [];
    for (let i = 0; i < 5; i++) c1.push(await mkUser(`c1_${i}`, C1.id));
    for (let i = 0; i < 5; i++) c2.push(await mkUser(`c2_${i}`, C2.id));

    const courseA = await db.course.create({
      data: { title: 'A', price: 0, authorId: author.id, organizationId: 'default-academic', status: 'PUBLISHED', homeworkEnabled: true },
    });
    const courseB = await db.course.create({
      data: { title: 'B', price: 0, authorId: author.id, organizationId: 'default-academic', status: 'PUBLISHED' },
    });
    const courseC = await db.course.create({
      data: { title: 'C', price: 0, authorId: author.id, organizationId: 'default-academic', status: 'PUBLISHED' },
    });
    const lesson = await db.lesson.create({ data: { title: 'L1', order: 1, courseId: courseA.id } });
    const lessonC = await db.lesson.create({ data: { title: 'L_C1', order: 1, courseId: courseC.id } });
    const hw = await db.homeworkAssignment.create({
      data: { courseId: courseA.id, title: 'HW', prompt: 'p', status: 'PUBLISHED', requiredForCompletion: true },
    });

    // Everyone in A (progress 0).
    for (const u of [...direct, ...c1, ...c2])
      await db.enrollment.create({ data: { userId: u.id, courseId: courseA.id, status: 'ACTIVE', dueAt: null } });
    // direct[0]: raw progress 100 + lesson done + homework only SUBMITTED => NOT completed
    await db.enrollment.update({
      where: { userId_courseId: { userId: direct[0].id, courseId: courseA.id } },
      data: { progress: 100 },
    });
    await db.videoProgress.create({
      data: { userId: direct[0].id, lessonId: lesson.id, courseId: courseA.id, completed: true },
    });
    await db.homeworkSubmission.create({
      data: { assignmentId: hw.id, userId: direct[0].id, currentStatus: 'SUBMITTED' },
    });
    // c1[0]: lesson done + homework APPROVED => completed
    await db.videoProgress.create({ data: { userId: c1[0].id, lessonId: lesson.id, courseId: courseA.id, completed: true } });
    await db.homeworkSubmission.create({ data: { assignmentId: hw.id, userId: c1[0].id, currentStatus: 'APPROVED' } });
    await db.enrollment.create({ data: { userId: c2[0].id, courseId: courseB.id, status: 'ACTIVE', progress: 100, dueAt: past } });
    await db.enrollment.create({ data: { userId: c2[1].id, courseId: courseB.id, status: 'ACTIVE', progress: 0, dueAt: past } });
    await db.enrollment.create({ data: { userId: c2[0].id, courseId: courseC.id, status: 'ACTIVE', progress: 0, dueAt: past } });
    await db.enrollment.create({ data: { userId: c2[1].id, courseId: courseC.id, status: 'ACTIVE', progress: 0, dueAt: past } });
    await db.videoProgress.create({ data: { userId: c2[0].id, lessonId: lessonC.id, courseId: courseC.id, completed: true } });

    // (1)
    let res = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id], courseId: courseA.id });
    const rowP = res.tree[0];
    assert.equal(res.tree.length, 1);
    assert.equal(rowP.employeeCount, 13);
    const names = rowP.children.map((c) => `${c.code}${c.isDirectRow ? ':direct' : ''}:${c.employeeCount}`);
    assert.deepEqual(names, ['P:direct:3', 'C1:5', 'C2:5']);
    pass('Parent rolls up 13 employees; children C1(5), C2(5) + direct row (3)');

    // (2)
    assert.equal(rowP.requiredEnrollments, 13);
    assert.equal(rowP.completedEnrollments, 1, 'only c1[0] completed; direct[0] (progress=100 + homework SUBMITTED) must not count');
    assert.equal(rowP.completionRate, Math.round((1 / 13) * 100));
    assert.equal(res.tree[0].children[0].completedEnrollments, 0);
    pass('progress=100 with required homework only SUBMITTED is NOT completed');

    // (3)
    res = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id], courseId: courseB.id });
    assert.equal(res.summary.totalEnrollments, 2);
    assert.equal(res.summary.completedEnrollments, 0);
    assert.equal(res.summary.overdueEnrollments, 2);
    assert.equal(res.summary.averageProgress, 50);

    res = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id], courseId: courseC.id });
    assert.equal(res.summary.totalEnrollments, 2);
    assert.equal(res.summary.completedEnrollments, 1);
    assert.equal(res.summary.overdueEnrollments, 1);
    pass('0-lesson course is not completed under FL-06; overdue counts incomplete past-due enrollments');

    // (4) all courses + nested roots dedupe
    res = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id] });
    assert.equal(res.summary.distinctEmployees, 13);
    assert.equal(res.summary.totalEnrollments, 17);
    assert.equal(res.summary.completedEnrollments, 2);
    assert.equal(res.summary.overdueEnrollments, 3);
    const sub = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id], rootOrgUnitId: C1.id });
    assert.equal(sub.summary.distinctEmployees, 5);
    const searched = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id], search: 'c1_0' });
    assert.equal(searched.summary.distinctEmployees, 1);
    pass('Summary KPIs de-duplicated; rootOrgUnitId and search filters work');

    // (5)
    queries = 0;
    await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id] });
    const small = queries;
    const C3 = await unit('C3', P.id);
    for (let i = 0; i < 20; i++) {
      const u = await mkUser(`c3_${i}`, C3.id);
      await db.enrollment.create({ data: { userId: u.id, courseId: courseA.id, status: 'ACTIVE' } });
    }
    queries = 0;
    const big = await report.buildUnitReport({ allowedOrgUnitIds: [P.id, C1.id, C2.id, C3.id] });
    assert.equal(big.summary.distinctEmployees, 33);
    assert.equal(queries, small, `query count must be constant (small=${small}, big=${queries})`);
    pass(`Query count is constant (${small}) regardless of users/units`);

    // (6)
    const csv = report.flattenForCsv(big.tree);
    assert.equal(csv.charCodeAt(0), 0xfeff);
    const lines = csv.slice(1).split('\r\n');
    assert.match(lines[1], /^"P"/);
    assert.match(lines[2], /^"  P \(trực thuộc\)"/);
    assert.match(lines[3], /^"  C1"/);
    pass('CSV has UTF-8 BOM, hierarchical order and direct-row label');

    console.log(`\nAll ${passed} unit-tree scenarios passed on schema ${schemaName}`);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await db.$disconnect();
  }
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
