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
const { AuditService } = require(path.join(BACKEND_ROOT, 'dist/audit/audit.service'));
const { AnnouncementsService } = require(path.join(BACKEND_ROOT, 'dist/admin/announcements/announcements.service'));
const { NotificationRealtimeService } = require(path.join(BACKEND_ROOT, 'dist/learner/notification-realtime.service'));
const { NotificationsService, DELIVERY_UNCERTAIN_MARKER } = require(path.join(BACKEND_ROOT, 'dist/organizations/notifications.service'));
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
    set(key, val) {
      values[key] = val;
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
  assert.equal(caught.status, expectedStatus, `Expected HTTP ${expectedStatus} for ${label}, got ${caught.status} (${caught.message})`);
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
    const audit = new AuditService(db);
    const realtime = new NotificationRealtimeService(db);
    const config = makeConfig();
    const announcements = new AnnouncementsService(db, rbac, config, realtime, audit);
    const notifications = new NotificationsService(db, config, realtime);
    const completion = new CourseCompletionService(db);
    const dashboard = new LearnerDashboardService(db, completion);
    const adminLogs = new AdminLogsService(db, rbac, notifications, audit);

    const rootUnit = await db.orgUnit.create({
      data: { code: 'FL13-ROOT', nameI18n: { en: 'Root' } },
    });
    const childUnit = await db.orgUnit.create({
      data: { code: 'FL13-CHILD', nameI18n: { en: 'Child' }, parentId: rootUnit.id },
    });
    const otherUnit = await db.orgUnit.create({
      data: { code: 'FL13-OTHER', nameI18n: { en: 'Other' }, parentId: rootUnit.id },
    });
    const roleA = await db.role.create({
      data: { code: 'fl13-role-a', nameI18n: { en: 'Role A' }, level: 2, permissions: {} },
    });
    const sysAdminRole = await db.role.create({
      data: { code: 'fl13-sysadmin', nameI18n: { en: 'SysAdmin' }, level: 1, isSystemAdmin: true, permissions: {} },
    });
    const mgrRole = await db.role.create({
      data: {
        code: 'fl13-mgr',
        nameI18n: { en: 'Unit Manager' },
        level: 3,
        permissions: {
          announcement: { view: true, create: true, update: true, delete: true },
          email_log: { view: true },
        },
      },
    });
    const authorOnlyRole = await db.role.create({
      data: {
        code: 'fl13-author',
        nameI18n: { en: 'Author Only' },
        level: 4,
        permissions: { announcement: { view: true, create: true } },
      },
    });

    const admin = await db.user.create({
      data: {
        username: 'fl13-admin',
        email: 'fl13-admin@test.invalid',
        password: 'x',
        role: 'admin',
        canAccessConsole: true,
        userRoles: { create: { roleId: sysAdminRole.id } },
        memberships: { create: { organizationId: 'default-academic', role: 'admin', active: true } },
      },
    });
    const manager = await db.user.create({
      data: {
        username: 'fl13-mgr',
        email: 'fl13-mgr@test.invalid',
        password: 'x',
        canAccessConsole: true,
        orgUnitId: childUnit.id,
        userRoles: { create: { roleId: mgrRole.id } },
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    await db.orgUnit.update({
      where: { id: childUnit.id },
      data: { managerUserId: manager.id },
    });
    const authorOnly = await db.user.create({
      data: {
        username: 'fl13-author',
        email: 'fl13-author@test.invalid',
        password: 'x',
        canAccessConsole: true,
        orgUnitId: otherUnit.id,
        userRoles: { create: { roleId: authorOnlyRole.id } },
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    await db.orgUnit.update({
      where: { id: otherUnit.id },
      data: { managerUserId: authorOnly.id },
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
    const otherLearner = await db.user.create({
      data: {
        username: 'fl13-other-l',
        email: 'fl13-other-l@test.invalid',
        password: 'x',
        orgUnitId: otherUnit.id,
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

    await expectError(
      () =>
        announcements.create(admin.id, {
          title: 'Invalid User Target',
          contentHtml: '<p>Bad</p>',
          targetType: 'CUSTOM',
          targetUserIds: [inactiveLearner.id],
          publishNow: true,
        }),
      400,
      'Inactive targetUserId rejected',
    );
    await expectError(
      () =>
        announcements.create(admin.id, {
          title: 'Private Only User Target',
          contentHtml: '<p>Bad</p>',
          targetType: 'CUSTOM',
          targetUserIds: [privateOnlyUser.id],
          publishNow: true,
        }),
      400,
      'Non-academic targetUserId rejected',
    );

    const overlapping = await announcements.create(admin.id, {
      title: 'Overlapping Audience',
      contentHtml: '<p>Hello <script>alert(1)</script> world</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [rootUnit.id],
      targetRoleIds: [roleA.id],
      targetUserIds: [learner1.id],
      publishNow: true,
      sendEmail: true,
    });
    assert.equal(overlapping.status, 'PUBLISHED');
    assert.equal(overlapping.contentHtml.includes('<script'), false);
    const overlapRows = await db.notification.findMany({
      where: { dedupeKey: { startsWith: `announcement:${overlapping.id}:` } },
    });
    assert.equal(overlapRows.length, 5);
    assert.equal(overlapRows.some((r) => r.userId === inactiveLearner.id), false);
    assert.equal(overlapRows.some((r) => r.userId === privateOnlyUser.id), false);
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
        createdById: admin.id,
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
        createdById: admin.id,
      },
    });
    await Promise.all([announcements.syncScheduled(), announcements.syncScheduled()]);
    const goodAfter = await db.announcement.findUniqueOrThrow({ where: { id: goodScheduled.id } });
    const badAfter = await db.announcement.findUniqueOrThrow({ where: { id: badScheduled.id } });
    assert.equal(goodAfter.status, 'PUBLISHED');
    assert.equal(badAfter.status, 'UNPUBLISHED');
    const goodNotifs = await db.notification.findMany({
      where: { dedupeKey: { startsWith: `announcement:${goodScheduled.id}:` } },
    });
    assert.equal(goodNotifs.length, 1);
    assert.equal(emittedEvents.filter((e) => e.type === 'notification').length, 1);
    sub.unsubscribe();
    check('4. Concurrent syncScheduled publishes valid item once and rejects invalid item to UNPUBLISHED');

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
    assert.equal(
      rollbackEvents.filter((e) => e.type === 'notification').length,
      0,
    );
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

    const worker1 = new NotificationsService(db, config, realtime);
    const worker2 = new NotificationsService(db, config, realtime);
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
        dedupeKey: `announcement:${overlapping.id}:stale2`,
        subject: 'Stale <5 Attempts',
        message: 'Body',
        emailStatus: 'sending',
        attempts: 2,
        lockedAt: new Date(Date.now() - 10 * 60_000),
      },
    });
    worker1.transport = mockTransport;
    await worker1.dispatch();
    const staleAfter = await db.notification.findUniqueOrThrow({
      where: { dedupeKey: `announcement:${overlapping.id}:stale2` },
    });
    assert.equal(staleAfter.emailStatus, 'failed');
    assert.equal(staleAfter.attempts, 2);
    assert.equal(staleAfter.lockedAt, null);
    assert.ok(staleAfter.lastError.includes(DELIVERY_UNCERTAIN_MARKER));
    check('10. Stale sending record (<5 attempts) recovers to failed with DELIVERY_UNCERTAIN without auto-retry');

    await expectError(() => adminLogs.retry(admin.id, raceEmail.id), 409, 'Cannot retry sent email');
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
    await expectError(() => adminLogs.retry(admin.id, privEmail.id), 404, 'Legacy private org email log isolated');
    const retried = await adminLogs.retry(admin.id, permFailEmail.id);
    assert.equal(retried.emailStatus, 'pending');
    assert.equal(retried.attempts, 0);
    check('11. Email log retry enforces state, workspace isolation, and System Admin');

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
    realtime.emitLocalFallback([learner1.id], 'announcement');
    await new Promise((r) => setTimeout(r, 20));
    await db.authSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    const sseEvents = await ssePromise;
    const notifEvt = sseEvents.find((e) => e.type === 'notification');
    assert.ok(notifEvt);
    const parsedSse = JSON.parse(notifEvt.data);
    assert.equal(parsedSse.kind, 'announcement');
    assert.equal(parsedSse.subject, undefined);
    assert.equal(sseEvents[sseEvents.length - 1].type, 'auth-error');
    check('12. Live SSE emits minimal invalidation signal and terminates with auth-error on AuthSession revocation');

    const mgrTargetOpts = await announcements.targetOptions(manager.id);
    assert.equal(mgrTargetOpts.capabilities.canTargetAll, false);
    assert.equal(mgrTargetOpts.capabilities.canTargetRoles, false);
    assert.equal(mgrTargetOpts.roles.length, 0);
    assert.deepEqual(mgrTargetOpts.orgUnits.map((u) => u.id), [childUnit.id]);
    assert.equal(mgrTargetOpts.users.some((u) => u.id === otherLearner.id), false);

    await expectError(
      () => announcements.create(manager.id, { title: 'Global', contentHtml: '<p>x</p>', targetType: 'ALL' }),
      403,
      'Manager denied ALL target',
    );
    await expectError(
      () =>
        announcements.create(manager.id, {
          title: 'Mixed Role',
          contentHtml: '<p>x</p>',
          targetType: 'CUSTOM',
          targetOrgUnitIds: [childUnit.id],
          targetRoleIds: [roleA.id],
        }),
      403,
      'Manager denied mixed role target',
    );
    await expectError(
      () =>
        announcements.create(manager.id, {
          title: 'Out of Scope Unit',
          contentHtml: '<p>x</p>',
          targetType: 'CUSTOM',
          targetOrgUnitIds: [rootUnit.id],
        }),
      403,
      'Manager denied parent/out-of-scope unit',
    );
    await expectError(
      () =>
        announcements.create(authorOnly.id, {
          title: 'Author Publish',
          contentHtml: '<p>x</p>',
          targetType: 'CUSTOM',
          targetOrgUnitIds: [otherUnit.id],
          publishNow: true,
        }),
      403,
      'Author-only denied publishNow',
    );
    const authorDraft = await announcements.create(authorOnly.id, {
      title: 'Author Draft',
      contentHtml: '<p>x</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [otherUnit.id],
    });
    assert.equal(authorDraft.status, 'DRAFT');

    const mgrAnn = await announcements.create(manager.id, {
      title: 'Child Unit Ann',
      contentHtml: '<p>Scoped</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner1.id],
      publishNow: true,
      sendEmail: true,
    });
    const mgrList = await announcements.list(manager.id, { page: 1, pageSize: 20 });
    assert.equal(mgrList.items.some((i) => i.id === overlapping.id), false);
    assert.equal(mgrList.items.some((i) => i.id === mgrAnn.id), true);

    await db.user.update({ where: { id: learner1.id }, data: { orgUnitId: otherUnit.id } });
    await expectError(
      () => announcements.unpublish(manager.id, mgrAnn.id),
      403,
      'Transferred historical recipient blocks manager access',
    );
    await db.user.update({ where: { id: learner1.id }, data: { orgUnitId: childUnit.id } });
    check('13. D13-01 Scoped announcement authorization, author/publisher split, and transfer protection');

    const futureTime = new Date(Date.now() + 60_000).toISOString();
    const mgrSched = await announcements.create(manager.id, {
      title: 'Scheduled While Logged In',
      contentHtml: '<p>Sched</p>',
      targetType: 'CUSTOM',
      targetOrgUnitIds: [childUnit.id],
      scheduledAt: futureTime,
    });
    await db.announcement.update({
      where: { id: mgrSched.id },
      data: { scheduledAt: new Date(Date.now() - 1000) },
    });
    const lateLearner = await db.user.create({
      data: {
        username: 'fl13-late',
        email: 'fl13-late@test.invalid',
        password: 'x',
        orgUnitId: childUnit.id,
        memberships: { create: { organizationId: 'default-academic', role: 'learner', active: true } },
      },
    });
    await announcements.syncScheduled();
    const mgrSchedAfter = await db.announcement.findUniqueOrThrow({ where: { id: mgrSched.id } });
    assert.equal(mgrSchedAfter.status, 'PUBLISHED');
    const lateNotif = await db.notification.findUnique({
      where: { dedupeKey: `announcement:${mgrSched.id}:${lateLearner.id}` },
    });
    assert.ok(lateNotif);

    const revokedSched = await announcements.create(manager.id, {
      title: 'Revoked Authority Sched',
      contentHtml: '<p>Revoked</p>',
      targetType: 'CUSTOM',
      targetUserIds: [learner1.id],
      scheduledAt: new Date(Date.now() + 60_000).toISOString(),
    });
    await db.announcement.update({
      where: { id: revokedSched.id },
      data: { scheduledAt: new Date(Date.now() - 1000) },
    });
    await db.orgUnit.update({ where: { id: childUnit.id }, data: { managerUserId: null } });
    await announcements.syncScheduled();
    const revokedAfter = await db.announcement.findUniqueOrThrow({ where: { id: revokedSched.id } });
    assert.equal(revokedAfter.status, 'UNPUBLISHED');
    const rejAudit = await db.auditLog.findFirst({
      where: { resourceId: revokedSched.id, action: 'ANNOUNCEMENT.SCHEDULE_REJECTED' },
    });
    assert.ok(rejAudit);
    await db.orgUnit.update({ where: { id: childUnit.id }, data: { managerUserId: manager.id } });

    await announcements.unpublish(manager.id, mgrSched.id);
    const notifCountBeforeRepublish = await db.notification.count({
      where: { dedupeKey: { startsWith: `announcement:${mgrSched.id}:` } },
    });
    await announcements.publish(manager.id, mgrSched.id);
    const notifCountAfterRepublish = await db.notification.count({
      where: { dedupeKey: { startsWith: `announcement:${mgrSched.id}:` } },
    });
    assert.equal(notifCountAfterRepublish, notifCountBeforeRepublish);
    check('14. D13-02 Publication-time resolution, revoked authority rejection, and republish deduplication');

    const otherEmailLog = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: otherLearner.id,
        recipient: otherLearner.email,
        kind: 'announcement',
        dedupeKey: `announcement:${overlapping.id}:other`,
        subject: 'Other Unit Email',
        message: 'Body',
        emailStatus: 'failed',
      },
    });
    const mgrLogs = await adminLogs.list(manager.id, { page: 1, pageSize: 50 });
    assert.equal(mgrLogs.canRetry, false);
    assert.equal(mgrLogs.items.some((i) => i.id === otherEmailLog.id), false);
    const mgrCsv = await adminLogs.exportCsv(manager.id, { page: 1, pageSize: 50 });
    assert.equal(mgrCsv.includes(otherLearner.email), false);
    await expectError(
      () => adminLogs.retry(manager.id, permFailEmail.id),
      403,
      'Scoped email_log:view manager denied retry',
    );

    const cancelledEmail = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: learner1.id,
        recipient: learner1.email,
        kind: 'announcement',
        dedupeKey: `announcement:${mgrSched.id}:cancelled-test`,
        subject: 'Cancelled Email',
        message: 'Body',
        emailStatus: 'cancelled',
      },
    });
    await expectError(
      () => adminLogs.retry(admin.id, cancelledEmail.id),
      409,
      'Cancelled email cannot be retried',
    );
    check('15. D13-03 Email log scoping, CSV isolation, and System-Admin-only retry');

    config.set('EMAIL_ENABLED', 'false');
    await expectError(
      () => adminLogs.retry(admin.id, otherEmailLog.id),
      409,
      'Retry blocked when EMAIL_ENABLED=false',
    );
    await notifications.dispatch();
    const stillPending = await db.notification.findUniqueOrThrow({ where: { id: permFailEmail.id } });
    assert.equal(stillPending.emailStatus, 'pending');
    config.set('EMAIL_ENABLED', 'true');

    await expectError(
      () => adminLogs.retry(admin.id, staleAfter.id),
      409,
      'Uncertain delivery retry requires duplicate-risk acknowledgement',
    );
    const ackedRetry = await adminLogs.retry(admin.id, staleAfter.id, {
      acknowledgeDuplicateRisk: true,
    });
    assert.equal(ackedRetry.emailStatus, 'pending');
    assert.equal(ackedRetry.attempts, 0);
    const retryAudit = await db.auditLog.findFirst({
      where: { resourceId: staleAfter.id, action: 'EMAIL_LOG.RETRY' },
    });
    assert.ok(retryAudit);

    const dbFailEmail = await db.notification.create({
      data: {
        organizationId: 'default-academic',
        userId: learner1.id,
        recipient: learner1.email,
        kind: 'announcement',
        dedupeKey: `announcement:${overlapping.id}:dbfail`,
        subject: 'DB Fail After SMTP',
        message: 'Body',
        emailStatus: 'pending',
        nextAttemptAt: new Date(0),
      },
    });
    const origUpdateMany = db.notification.updateMany.bind(db.notification);
    let failNextSentUpdate = true;
    db.notification.updateMany = async (args) => {
      if (failNextSentUpdate && args?.data?.emailStatus === 'sent') {
        failNextSentUpdate = false;
        throw new Error('Simulated DB connection drop after SMTP acceptance');
      }
      return origUpdateMany(args);
    };
    await db.notification.updateMany({
      where: { id: { not: dbFailEmail.id }, emailStatus: 'pending' },
      data: { emailStatus: 'disabled' },
    });
    notifications.transport = mockTransport;
    await notifications.dispatch();
    db.notification.updateMany = origUpdateMany;
    const dbFailAfter = await db.notification.findUniqueOrThrow({ where: { id: dbFailEmail.id } });
    assert.equal(dbFailAfter.emailStatus, 'failed');
    assert.ok(dbFailAfter.lastError.includes(DELIVERY_UNCERTAIN_MARKER));
    check('16. D13-04 Email disable policy, uncertain-delivery acknowledgement, and DB-failure after SMTP acceptance');

    const memSession = await db.authSession.create({
      data: { userId: learner2.id, expiresAt: new Date(Date.now() + 60_000) },
    });
    const memSsePromise = firstValueFrom(
      realtime.subscribeForUser(learner2.id, memSession.id, 40).pipe(toArray()),
    );
    await new Promise((r) => setTimeout(r, 20));
    await db.membership.update({
      where: {
        organizationId_userId: { organizationId: 'default-academic', userId: learner2.id },
      },
      data: { active: false },
    });
    const memEvents = await memSsePromise;
    assert.equal(memEvents[memEvents.length - 1].type, 'auth-error');
    check('17. SSE terminates with auth-error when academic membership is deactivated');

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
