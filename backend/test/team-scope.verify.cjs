/**
 * Isolated PostgreSQL verification for Team Center scope (Phase 1 / Task 2):
 *  (1) Manager A cannot access manager B's units (403) even via explicit orgUnitId
 *  (2) Parent manager sees descendants; child manager gets 403 for parent / sibling
 *  (3) Multi-root manager has de-duplicated managedUnitIds
 *  (4) Plain user: scope => hasAccess=false, data guard => 403
 *  (5) OrgUnitsService rejects A->B->A and A->A; SQL tree walk terminates on corrupted cycles
 *
 * Run after `pnpm --filter lets-learn build`:
 *   node backend/test/team-scope.verify.cjs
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

const schemaName = `e2e_team_scope_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();

const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});

const dist = (p) => require(path.join(BACKEND_ROOT, 'dist', p));
const { PrismaService } = dist('prisma/prisma.service');
const { TeamScopeService } = dist('team-center/team-scope.service');
const { TeamManagerGuard } = dist('team-center/team-manager.guard');
const { OrgUnitsService } = dist('admin/org-units/org-units.service');
const { UnitTreeReportService } = dist('admin/overview/unit-tree-report.service');
const { CourseProgressBatchService } = dist('admin/overview/course-progress-batch.service');

const sorted = (a) => [...a].sort();
async function expectStatus(fn, status, label) {
  let caught;
  try {
    await fn();
  } catch (e) {
    caught = e;
  }
  assert.ok(caught, `Expected ${status} for ${label}`);
  assert.equal(caught.status, status, `${label}: got ${caught.status}`);
}

async function run() {
  const db = new PrismaService({ datasources: { db: { url: databaseUrl } } });
  await db.$connect();
  const scope = new TeamScopeService(db);
  const guard = new TeamManagerGuard(scope);
  const ctx = (userId) => {
    const req = { user: { id: userId } };
    return { req, ctx: { switchToHttp: () => ({ getRequest: () => req }) } };
  };
  let passed = 0;
  const pass = (l) => {
    passed++;
    console.log(`  [PASS] ${l}`);
  };

  try {
    await db.organization.upsert({
      where: { id: 'default-academic' },
      update: {},
      create: { id: 'default-academic', name: 'Academic Learning', modules: '[]' },
    });
    const mk = (n, orgUnitId) =>
      db.user.create({
        data: {
          username: n,
          email: `${n}@test.invalid`,
          password: 'h',
          orgUnitId,
          memberships: { create: { organizationId: 'default-academic', role: 'student', active: true } },
        },
      });
    const mgrA = await mk('mgr_a');
    const mgrB = await mk('mgr_b');
    const mgrChild = await mk('mgr_child');
    const mgrMulti = await mk('mgr_multi');
    const plain = await mk('plain');

    const unit = (code, parentId, managerUserId) =>
      db.orgUnit.create({
        data: { code, nameI18n: { vi: code, en: code, 'zh-TW': code }, parentId: parentId ?? null, managerUserId: managerUserId ?? null },
      });
    const root = await unit('ROOT', null, mgrA.id);
    const child = await unit('CHILD', root.id, mgrChild.id);
    const sibling = await unit('SIBLING', root.id);
    const grand = await unit('GRAND', child.id);
    const other = await unit('OTHER', null, mgrB.id);
    const otherChild = await unit('OTHER_CHILD', other.id);
    const multiA = await unit('MULTI_A', other.id, mgrMulti.id);
    const multiB = await unit('MULTI_B', multiA.id, mgrMulti.id); // nested under multiA => overlap

    const staff = [];
    for (const [i, u] of [root, child, grand, sibling, otherChild].entries())
      staff.push(await mk(`staff_${i}`, u.id));

    // (1)
    const idsA = await scope.getManagedOrgUnitIds(mgrA.id);
    assert.deepEqual(sorted(idsA), sorted([root.id, child.id, sibling.id, grand.id]));
    await expectStatus(() => scope.assertOrgUnitInScope(mgrA.id, other.id), 403, 'A -> unit of B');
    await expectStatus(() => scope.assertOrgUnitInScope(mgrB.id, root.id), 403, 'B -> unit of A');
    pass('Manager A cannot access manager B unit (403) and vice versa');

    // (2)
    const sub = await scope.assertOrgUnitInScope(mgrA.id, child.id);
    assert.deepEqual(sorted(sub), sorted([child.id, grand.id]));
    const idsChild = await scope.getManagedOrgUnitIds(mgrChild.id);
    assert.deepEqual(sorted(idsChild), sorted([child.id, grand.id]));
    await expectStatus(() => scope.assertOrgUnitInScope(mgrChild.id, root.id), 403, 'child -> parent');
    await expectStatus(() => scope.assertOrgUnitInScope(mgrChild.id, sibling.id), 403, 'child -> sibling');
    pass('Parent manager sees descendants; child manager gets 403 for parent/sibling');

    // (3)
    const idsMulti = await scope.getManagedOrgUnitIds(mgrMulti.id);
    assert.equal(idsMulti.length, new Set(idsMulti).size);
    assert.deepEqual(sorted(idsMulti), sorted([multiA.id, multiB.id]));
    const summary = await scope.getScopeSummary(mgrMulti.id);
    assert.equal(summary.managedRootUnits.length, 2);
    assert.equal(summary.totalUnits, 2);
    assert.equal(summary.hasAccess, true);
    const summaryA = await scope.getScopeSummary(mgrA.id);
    assert.equal(summaryA.totalEmployees, 4); // staff in root, child, grand, sibling
    pass('Multi-root manager scope is de-duplicated; summary counts distinct employees');

    // (4)
    const plainScope = await scope.getScopeSummary(plain.id);
    assert.equal(plainScope.hasAccess, false);
    assert.deepEqual(plainScope.managedUnitIds, []);
    await expectStatus(() => guard.canActivate(ctx(plain.id).ctx), 403, 'plain user guard');
    const ok = ctx(mgrA.id);
    assert.equal(await guard.canActivate(ok.ctx), true);
    assert.equal(ok.req.managedOrgUnitIds.length, 4);
    pass('Plain user: hasAccess=false and data endpoints guarded with 403');

    // (5)
    const admin = await mk('scope_admin');
    const rbac = {
      mutate: (fn) => fn(db),
      user: async (id) => {
        assert.equal(id, admin.id);
        return { ...admin, userRoles: [{ role: { isSystemAdmin: true } }] };
      },
    };
    const orgUnits = new OrgUnitsService(db, rbac, null, null);
    const badRequest = (fn, label) => expectStatus(fn, 400, label);
    await badRequest(
      () => orgUnits.update(admin.id, root.id, { parentId: grand.id }),
      'A->B->A',
    );
    await badRequest(
      () => orgUnits.update(admin.id, root.id, { parentId: root.id }),
      'A->A',
    );
    await badRequest(
      () =>
        orgUnits.create(admin.id, {
          code: 'LOOP',
          nameI18n: { vi: 'x', en: 'x', 'zh-TW': 'x' },
          parentId: 'missing',
        }),
      'create with unknown parent',
    );
    // corrupt data directly: cycle must not hang the SQL walk
    await db.orgUnit.update({ where: { id: root.id }, data: { parentId: grand.id } });
    const cyc = await scope.getManagedOrgUnitIds(mgrA.id);
    assert.deepEqual(sorted(cyc), sorted([root.id, child.id, sibling.id, grand.id]));
    const progressBatch = new CourseProgressBatchService(db);
    const unitTree = new UnitTreeReportService(db, progressBatch);
    const warnings = [];
    unitTree.logger.warn = (msg) => warnings.push(String(msg));
    const report = await unitTree.buildUnitReport({
      allowedOrgUnitIds: [root.id, child.id, sibling.id, grand.id, other.id, otherChild.id],
    });
    assert.equal(report.tree.length, 1);
    assert.equal(report.tree[0].id, other.id);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /unreachable active org units/i);
    pass('Cycle guards: service rejects A->B->A / A->A; SQL walk terminates and UnitTreeReportService warns on unreachable cycle');

    console.log(`\nAll ${passed} team-scope scenarios passed on schema ${schemaName}`);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await db.$disconnect();
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

