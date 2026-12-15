require('reflect-metadata');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const dotenv = require('dotenv');
const { firstValueFrom, toArray } = require('rxjs');

const BACKEND_ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(BACKEND_ROOT, '.env') });

const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to run PostgreSQL verification.');
}

const schemaName = `e2e_fl13_${randomBytes(6).toString('hex')}`;
const parsedUrl = new URL(baseUrl);
parsedUrl.searchParams.set('schema', schemaName);
const databaseUrl = parsedUrl.toString();

const prismaCli = require.resolve('prisma/build/index.js', { paths: [BACKEND_ROOT] });
execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
  cwd: BACKEND_ROOT,
  env: { ...process.env, DATABASE_URL: databaseUrl },
  stdio: 'pipe',
});

const { PrismaService } = require(path.join(BACKEND_ROOT, 'dist/prisma/prisma.service'));
const { RbacService } = require(path.join(BACKEND_ROOT, 'dist/rbac/rbac.service'));
const { EnrollmentTargetsService } = require(path.join(BACKEND_ROOT, 'dist/admin/assignments/enrollment-targets.service'));
const { AnnouncementsService } = require(path.join(BACKEND_ROOT, 'dist/admin/announcements/announcements.service'));
const { NotificationRealtimeService } = require(path.join(BACKEND_ROOT, 'dist/learner/notification-realtime.service'));
const { NotificationsService } = require(path.join(BACKEND_ROOT, 'dist/organizations/notifications.service'));
const { AdminLogsService } = require(path.join(BACKEND_ROOT, 'dist/admin/logs/admin-logs.service'));
const { LearnerDashboardService } = require(path.join(BACKEND_ROOT, 'dist/learner/learner-dashboard.service'));
const { CourseCompletionService } = require(path.join(BACKEND_ROOT, 'dist/progress/course-completion.service'));
const { PermissionsGuard } = require(path.join(BACKEND_ROOT, 'dist/rbac/permissions.guard'));
const { Reflector } = require('@nestjs/core');

function makeConfig(overrides = {}) {
  const values = {
    EMAIL_ENABLED: 'true',
    SMTP_HOST: 'smtp.test.invalid',
    SMTP_PORT: '587',
    SMTP_FROM: 'noreply@test.invalid',
    ANNOUNCEMENT_WORKER_ENABLED: 'false',
    TRAINING_WORKER_ENABLED: 'false',
    ...overrides,
  };
  return {
    get(key) {
      return values[key];
    },
  };
}

async function expectError(fn, expectedStatus, label) {
  let caught = null;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(caught, `Expected error (${expectedStatus}) for: ${label}`);
  assert.equal(caught.status, expectedStatus, `Expected HTTP ${expectedStatus} for ${label}, got ${caught.status}`);
}

async function main() {
  process.env.DATABASE_URL = databaseUrl;
  const db = new PrismaService();
  await db.$connect();

  let passed = 0;
  const check = (name, cond = true) => {
    assert.ok(cond, name);
    passed++;
  };

  try {
    await db.tenantConfig.upsert({
      where: { id: 'default' },
      create: { id: 'default', maxActiveUsers: 500 },
      update: {},
    });
    await db.organization.upsert({
      where: { id: 'default-academic' },
      create: {
        id: 'default-academic',
        name: 'Academic Learning',
        modules: JSON.stringify(['certifications']),
      },
      update: {},
    });
    await db.organization.upsert({
      where: { id: 'private-org' },
      create: {
        id: 'private-org',
        name: 'Private Org',
        modules: JSON.stringify(['reminders']),
      },
      update: {},
    });
    await db.notificationSettings.upsert({
      where: { id: 'default' },
      create: { id: 'default', announcementPublished: true },
      update: { announcementPublished: true },
    });

    const rbac = new RbacService(db);
    const targets = new EnrollmentTargetsService();
    const realtime = new NotificationRealtimeService(db);
    const config = makeConfig();
    const announcements = new AnnouncementsService(db, rbac, targets, config, realtime);
    const completion = new CourseCompletionService(db);
    const dashboard = new LearnerDashboardService(db, completion);
    const adminLogs = new AdminLogsService(db, rbac);

    const rootUnit = await db.orgUnit.create({
      data: { code: 'FL13-ROOT', nameI18n: { en: 'Root' } },
    });
    const childUnit = await db.orgUnit.create({
      data: { code: 'FL13-CHILD', nameI18n: { en: 'Child' }, parentId: rootUnit.id },
    });
    const roleA = await db.role.create({
      data: { code: 'fl13-role-a', nameI18n: { en: 'Role A' }, level: 2, permissions: {} },
    });

    const admin = await db.user.create({
      data: {
        username: 'fl13-admin',
        email: 'fl13-admin@test.invalid',
        password: 'x',
        role: 'admin',
        memberships: { create: { organizationId: 'default-academic', role: 'admin', active: true } },
      },
    });
    const learner1 = await db.user.create({
      data: {
        username: 'fl13-l1',
        email: 'fl13-l1@test.invalid',
        password: 'x',
        orgUnitId: childUnit.id,
        userRoles: { create: { roleId: roleA.id } },
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    const learner2 = await db.user.create({
      data: {
        username: 'fl13-l2',
        email: 'fl13-l2@test.invalid',
        password: 'x',
        orgUnitId: childUnit.id,
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    const inactiveLearner = await db.user.create({
      data: {
        username: 'fl13-inactive',
        email: 'fl13-inactive@test.invalid',
        password: 'x',
        active: false,
        orgUnitId: childUnit.id,
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    const privateOnlyUser = await db.user.create({
      data: {
        username: 'fl13-priv',
        email: 'fl13-priv@test.invalid',
        password: 'x',
        orgUnitId: childUnit.id,
        memberships: { create: { organizationId: 'private-org', role: 'learner', active: true } },
      },
    });

    const reflectorWithMeta = new Reflector();
    reflectorWithMeta.getAllAndOverride = () => ({ module: 'announcement', action: 'create' });
    const strictGuard = new PermissionsGuard(reflectorWithMeta, rbac);
    await expectError(
      () =>
        strictGuard.canActivate({
          getHandler: () => () => undefined,
          getClass: () => class Dummy {},
          switchToHttp: () => ({ getRequest: () => ({ user: { id: learner1.id } }) }),
        }),
      403,
      'Learner denied announcement:create',
    );
    check('1. RBAC guard blocks unauthorized learner');

    await expectError(
      () =>
        announcements.create(admin.id, {
          title: 'Empty Custom',
          contentHtml: '<p>Body</p>',
          targetType: 'CUSTOM',
          targetOrgUnitIds: [],
          targetRoleIds: [],
          targetUserIds: [],
          publishNow: true,
        }),
      400,
      'Empty CUSTOM target rejected',
    );
    check('2. Empty CUSTOM target rejected without broadcast');

    const overlapping = await announcements.create(admin.id, {
      title: 'Overlapping Audience',
      contentHtml: '<p>Hello <script>alert(1)</script> world</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [rootUnit.id],
      targetRoleIds: [roleA.id],
      targetUserIds: [learner1.id, inactiveLearner.id, privateOnlyUser.id],
      publishNow: true,
      sendEmail: true,
    });
    assert.equal(overlapping.status, 'PUBLISHED');
    assert.equal(overlapping.contentHtml.includes('<script'), false);
    const overlapRows = await db.notification.findMany({
      where: { dedupeKey: { startsWith: `announcement:${overlapping.id}:` } },
    });
    assert.equal(overlapRows.length, 2);
    assert.deepEqual(
      overlapRows.map((r) => r.userId).sort(),
      [learner1.id, learner2.id].sort(),
    );
    check('3. Overlapping targets deduplicated and isolated to active default-academic members');

    const emittedEvents = [];
    const sub = realtime.subscribeForUser(learner1.id).subscribe((evt) => emittedEvents.push(evt));
    const badScheduled = await db.announcement.create({
      data: {
        title: 'Bad Scheduled',
        contentHtml: '<p>Bad</p>',
        targetType: 'CUSTOM',
        targetUserIds: ['non-existent-user-id'],
        status: 'SCHEDULED',
        scheduledAt: new Date(Date.now() - 2000),
      },
    });
    const goodScheduled = await db.announcement.create({
      data: {
        title: 'Good Scheduled',
        contentHtml: '<p>Good</p>',
        targetType: 'CUSTOM',
        targetUserIds: [learner1.id],
        status: 'SCHEDULED',
        scheduledAt: new Date(Date.now() - 1000),
      },
    });
    await Promise.all([announcements.syncScheduled(), announcements.syncScheduled()]);
    const goodAfter = await db.announcement.findUniqueOrThrow({ where: { id: goodScheduled.id } });
    const badAfter = await db.announcement.findUniqueOrThrow({ where: { id: badScheduled.id } });
    assert.equal(goodAfter.status, 'PUBLISHED');
    assert.equal(badAfter.status, 'SCHEDULED');
    const goodNotifs = await db.notification.findMany({
      where: { dedupeKey: { startsWith: `announcement:${goodScheduled.id}:` } },
    });
    assert.equal(goodNotifs.length, 1);
    assert.equal(emittedEvents.filter((e) => e.type === 'notification').length, 1);
    sub.unsubscribe();
    check('4. Concurrent syncScheduled publishes valid item once and isolates bad item');

    const rollbackEvents = [];
    const subRollback = realtime.subscribeForUser(learner1.id).subscribe((evt) => rollbackEvents.push(evt));
    await expectError(
      () =>
        announcements.create(admin.id, {
          title: 'Rollback Test',
          contentHtml: '<p>Rollback</p>',
          targetType: 'CUSTOM',
          targetUserIds: ['missing-user'],
          publishNow: true,
        }),
      400,
      'Invalid target rolls back',
    );
    assert.equal(rollbackEvents.length, 0);
    subRollback.unsubscribe();
    check('5. Rolled-back publication does not emit SSE event');

    const l1Notif = goodNotifs[0];
    const otherMark = await dashboard.markNotificationRead(learner2.id, l1Notif.id);
    assert.equal(otherMark.updated, 0);
    assert.equal((await db.notification.findUniqueOrThrow({ where: { id: l1Notif.id } })).readAt, null);
    await dashboard.markNotificationRead(learner1.id, l1Notif.id);
    const firstReadAt = (await db.notification.findUniqueOrThrow({ where: { id: l1Notif.id } })).readAt;
    assert.ok(firstReadAt);
    await new Promise((r) => setTimeout(r, 20));
    await dashboard.markNotificationRead(learner1.id, l1Notif.id);
    const secondReadAt = (await db.notification.findUniqueOrThrow({ where: { id: l1Notif.id } })).readAt;
    assert.equal(secondReadAt.getTime(), firstReadAt.getTime());
    check('6. Notification ownership and original readAt preserved');

    const expiredAnn = await announcements.create(admin.id, {
      title: 'Expired For Count',
      contentHtml: '<p>Expired</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner1.id],
      publishNow: true,
    });
    await db.announcement.update({
      where: { id: expiredAnn.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const dashBefore = await dashboard.getDashboard(learner1.id);
    const listBefore = await dashboard.getNotifications(learner1.id, {});
    assert.equal(dashBefore.unreadNotifications, listBefore.counts.totalUnread);
    assert.equal(dashBefore.unreadNotifications, 1);
    check('7. Dashboard unreadNotifications matches notifications totalUnread excluding expired');

    const worker1 = new NotificationsService(db, config);
    const worker2 = new NotificationsService(db, config);
    let sendCount = 0;
    const mockTransport = {
      verify: async () => true,
      close: () => undefined,
      sendMail: async (msg) => {
        sendCount++;
        await new Promise((r) => setTimeout(r, 30));
        return { response: `250 OK ${msg.to}` };
      },
    };
    worker1.transport = mockTransport;
    worker2.transport = mockTransport;
    await db.notification.updateMany({
      where: { organizationId: 'default-academic', emailStatus: 'pending' },
      data: { emailStatus: 'disabled' },
    });
    const raceEmail = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: learner1.id,
        recipient: learner1.email,
        kind: 'announcement',
        dedupeKey: `announcement:${overlapping.id}:race`,
        subject: 'Race Email',
        message: 'Body',
        emailStatus: 'pending',
        nextAttemptAt: new Date(0),
      },
    });
    await Promise.all([worker1.dispatch(), worker2.dispatch()]);
    assert.equal(sendCount, 1);
    const raceAfter = await db.notification.findUniqueOrThrow({ where: { id: raceEmail.id } });
    assert.equal(raceAfter.emailStatus, 'sent');
    assert.equal(raceAfter.attempts, 1);
    check('8. Concurrent email workers claim and send once');

    const permFailEmail = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: learner1.id,
        recipient: learner1.email,
        kind: 'announcement',
        dedupeKey: `announcement:${overlapping.id}:perm550`,
        subject: 'Perm 550',
        message: 'Body',
        emailStatus: 'pending',
        nextAttemptAt: new Date(0),
      },
    });
    worker1.transport = {
      verify: async () => true,
      close: () => undefined,
      sendMail: async () => {
        const err = new Error('550 User unknown');
        err.responseCode = 550;
        throw err;
      },
    };
    await worker1.dispatch();
    const permAfter = await db.notification.findUniqueOrThrow({ where: { id: permFailEmail.id } });
    assert.equal(permAfter.emailStatus, 'failed');
    assert.equal(permAfter.attempts, 1);
    assert.equal(permAfter.readAt, null);
    check('9. Permanent 5xx SMTP failure marks failed immediately and preserves in-app notification');

    await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: learner1.id,
        recipient: learner1.email,
        kind: 'announcement',
        dedupeKey: `announcement:${overlapping.id}:stale5`,
        subject: 'Stale Max Attempts',
        message: 'Body',
        emailStatus: 'sending',
        attempts: 5,
        lockedAt: new Date(Date.now() - 10 * 60_000),
      },
    });
    worker1.transport = mockTransport;
    await worker1.dispatch();
    const staleAfter = await db.notification.findUniqueOrThrow({
      where: { dedupeKey: `announcement:${overlapping.id}:stale5` },
    });
    assert.equal(staleAfter.emailStatus, 'failed');
    assert.equal(staleAfter.attempts, 5);
    assert.equal(staleAfter.lockedAt, null);
    check('10. Stale sending record at max attempts recovers to failed');

    await expectError(() => adminLogs.retry(raceEmail.id), 409, 'Cannot retry sent email');
    const privEmail = await db.notification.create({
      data: {
        organizationId: 'private-org',
        userId: privateOnlyUser.id,
        recipient: privateOnlyUser.email,
        kind: 'assigned',
        dedupeKey: 'priv:retry:1',
        subject: 'Priv Fail',
        message: 'Body',
        emailStatus: 'failed',
      },
    });
    await expectError(() => adminLogs.retry(privEmail.id), 404, 'Legacy private org email log isolated');
    const retried = await adminLogs.retry(permFailEmail.id);
    assert.equal(retried.emailStatus, 'pending');
    assert.equal(retried.attempts, 0);
    check('11. Email log retry enforces state and workspace isolation');

    const session = await db.authSession.create({
      data: {
        userId: learner1.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const ssePromise = firstValueFrom(
      realtime.subscribeForUser(learner1.id, session.id, 40).pipe(toArray()),
    );
    await new Promise((r) => setTimeout(r, 20));
    realtime.emitToUsers([learner1.id], { kind: 'announcement', subject: 'Live', preview: 'Hi' });
    await db.authSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    const sseEvents = await ssePromise;
    assert.ok(sseEvents.some((e) => e.type === 'notification'));
    assert.equal(sseEvents[sseEvents.length - 1].type, 'auth-error');
    check('12. Live SSE stream terminates with auth-error after AuthSession revocation');

    console.log(`FL-13 PostgreSQL verification passed (${passed} checks).`);
  } finally {
    await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
