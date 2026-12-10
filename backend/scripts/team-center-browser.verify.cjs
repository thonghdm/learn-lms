// Optional full-stack browser verification, using a real isolated Nest/PostgreSQL API.
// Only NextAuth's session transport is stubbed; all LMS API calls use real signed JWTs.
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

module.exports = async function verifyAttendanceBrowser({
  db,
  apiBase,
  jwt,
  proctor,
  learner,
}) {
  const frontend = path.resolve(__dirname, '../../frontend');
  const { chromium, expect } = require(
    require.resolve('@playwright/test', { paths: [frontend] }),
  );
  const uiBase = 'http://localhost:3119';
  const previousFrontendUrl = process.env.FRONTEND_URL;
  process.env.FRONTEND_URL = uiBase;
  const server = spawn(
    process.execPath,
    [
      require.resolve('next/dist/bin/next', { paths: [frontend] }),
      'start',
      '-p',
      '3119',
    ],
    { cwd: frontend, windowsHide: true, stdio: 'pipe' },
  );
  let log = '';
  server.stdout.on('data', (x) => {
    log += x;
  });
  server.stderr.on('data', (x) => {
    log += x;
  });
  let browser;
  try {
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(uiBase)).ok) break;
      } catch {}
      if (i > 100 || server.exitCode !== null) throw new Error(log);
      await new Promise((r) => setTimeout(r, 300));
    }
    const course = await db.course.create({
      data: {
        title: 'Browser offline course',
        deliveryMode: 'OFFLINE',
        requireAttendanceForCompletion: true,
        certificationEnabled: true,
        price: 0,
        authorId: proctor.id,
        organizationId: 'default-academic',
        status: 'PUBLISHED',
        isPublic: true,
      },
    });
    const session = await db.offlineSession.create({
      data: {
        title: 'Browser classroom',
        courseId: course.id,
        proctorUserId: proctor.id,
        startsAt: new Date(Date.now() - 60000),
        endsAt: new Date(Date.now() + 3600000),
        qrSecret: 'browser-fixture-secret',
        requireLearnerSignature: true,
        requireCheckOut: true,
      },
    });
    await db.enrollment.create({
      data: { userId: learner.id, courseId: course.id },
    });
    const registration = await fetch(
      `${apiBase}/learner/offline-sessions/${session.id}/register`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${jwt.sign({ sub: learner.id })}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      },
    );
    assert.equal(registration.status, 201);
    browser = await chromium.launch({
      channel: process.env.TEAM_UI_BROWSER || 'chrome',
    });
    const context = await browser.newContext();
    let actor = proctor,
      token;
    await context.addInitScript(() => {
      localStorage.setItem(
        'lets-learn:notification-prefs',
        JSON.stringify({
          realtimeEnabled: false,
          soundEnabled: false,
          toastEnabled: false,
        }),
      );
    });
    await context.route('**/api/auth/session', (route) =>
      route.fulfill({
        json: {
          user: { id: actor.id, name: actor.username, role: 'student' },
          accessToken: jwt.sign({ sub: actor.id }),
          expires: '2099-01-01T00:00:00Z',
        },
      }),
    );
    await context.route('http://localhost:3001/**', async (route) => {
      const request = route.request(),
        u = new URL(request.url());
      if (request.method() === 'OPTIONS')
        return route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': uiBase,
            'access-control-allow-credentials': 'true',
            'access-control-allow-headers': 'authorization,content-type',
            'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
          },
        });
      const response = await route.fetch({
        url: apiBase + u.pathname + u.search,
      });
      if (
        u.pathname === `/team-center/attendance/sessions/${session.id}/qr` &&
        response.ok()
      ) {
        const qr = await response.json();
        assert.ok(qr.scanUrl.startsWith(uiBase + '/attendance/scan?'));
        token = qr.token;
      }
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          'access-control-allow-origin': uiBase,
          'access-control-allow-credentials': 'true',
        },
      });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const card = () =>
      page.locator('article').filter({
        has: page.getByRole('heading', {
          name: 'Browser classroom',
          exact: true,
        }),
      });
    await page.goto(uiBase + '/team-center');
    await card()
      .getByRole('button', { name: 'Bắt đầu điểm danh', exact: true })
      .click();
    await card()
      .getByRole('button', { name: 'Hiển thị mã QR', exact: true })
      .click();
    await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
    await expect.poll(() => token).toBeTruthy();
    actor = learner;
    await page.goto(
      uiBase + '/attendance/scan?' + new URLSearchParams({ token }),
    );
    const canvas = page.locator('canvas');
    await expect(canvas).toBeVisible();
    const r = await canvas.boundingBox();
    await page.mouse.move(r.x + 20, r.y + 40);
    await page.mouse.down();
    await page.mouse.move(r.x + 150, r.y + 90, { steps: 8 });
    await page.mouse.up();
    await page
      .getByRole('button', { name: 'Xác nhận điểm danh vào', exact: true })
      .click();
    await expect(
      page.getByText('Điểm danh thành công', { exact: true }),
    ).toBeVisible();
    const record = () =>
      db.offlineAttendance.findUniqueOrThrow({
        where: {
          sessionId_userId: { sessionId: session.id, userId: learner.id },
        },
      });
    assert.equal((await record()).status, 'CHECKED_IN');
    assert.ok((await record()).learnerSignatureKey);
    assert.equal(
      await db.certificate.count({
        where: { userId: learner.id, courseId: course.id },
      }),
      0,
    );
    actor = proctor;
    token = null;
    await page.goto(uiBase + '/team-center');
    await card()
      .getByRole('button', {
        name: 'Kết thúc vào / Mở điểm danh ra',
        exact: true,
      })
      .click();
    await card()
      .getByRole('button', { name: 'Hiển thị mã QR', exact: true })
      .click();
    await expect.poll(() => token).toBeTruthy();
    actor = learner;
    await page.goto(
      uiBase + '/attendance/scan?' + new URLSearchParams({ token }),
    );
    await page
      .getByRole('button', { name: 'Xác nhận điểm danh ra', exact: true })
      .click();
    await expect(
      page.getByText('Điểm danh thành công', { exact: true }),
    ).toBeVisible();
    assert.equal((await record()).status, 'CHECKED_OUT');
    const certificate = await db.certificate.findFirst({
      where: { userId: learner.id, courseId: course.id },
    });
    assert.equal(certificate.approvalStatus, 'PENDING');
    assert.deepEqual(errors, []);
    console.log(
      '[PASS] Full-stack browser: real QR/signature/check-in/check-out/DB/candidate certificate (NextAuth session stub only)',
    );
  } finally {
    if (browser) await browser.close();
    server.kill();
    if (previousFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = previousFrontendUrl;
  }
};
