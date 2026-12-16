import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";
const labels = { vi: "Hiển thị mã QR", en: "Show QR code", "zh-TW": "顯示 QR 碼" };

for (const [locale, showQr] of Object.entries(labels)) {
  for (const width of [390, 1440]) {
    test.describe(`FL-25 ${locale} ${width}`, () => {
      test.use({ viewport: { width, height: 844 } });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(loc => localStorage.setItem("lets-learn-admin-locale", loc), locale);
        await page.route("**/api/auth/session", route => route.fulfill({ json: {
          user: { id: "operator", name: "Operator", role: "student" },
          accessToken: "test", expires: "2099-01-01T00:00:00Z",
        } }));
        await page.route("**/api/bff/**", route => route.fulfill({ json: { items: [], counts: { all: 0, unread: 0, totalUnread: 0 }, unreadCount: 0, pagination: { total: 0 } } }));
        await page.route("**/team-center/*scope", route => route.fulfill({
          json: { hasAccess: true, hasAttendanceAccess: true, hasDashboardAccess: false, hasCertificatesAccess: false },
        }));
      });

      test("S-25 refreshes QR and hides expired data on failure", async ({ page }) => {
        await page.clock.install();
        const now = Date.now();
        await page.route("**/team-center/attendance/sessions", route => route.fulfill({ json: [{
          id: "session", title: "Workshop", courseId: "course",
          course: { id: "course", title: "Training", code: "TR", deliveryMode: "OFFLINE" },
          status: "CHECK_IN_OPEN", startsAt: new Date(now - 60000), endsAt: new Date(now + 3600000),
          serverNow: new Date(now - 25000), requireCheckOut: true, proctorUserId: "operator",
        }] }));
        let requests = 0;
        await page.route("**/sessions/session/qr", route => ++requests === 2
          ? route.fulfill({ status: 500, json: {} })
          : route.fulfill({ json: { phase: "IN", serverNow: new Date(now + (requests - 1) * 45000), scanUrl: origin + "/attendance/scan?token=test",
            expiresAt: new Date(now + requests * 60000) } }));
        await page.goto(origin + "/team-center?attendanceCourse=course");
        await page.getByRole("button", { name: showQr }).click();
        const image = page.getByRole("img", { name: showQr });
        await expect(image).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.clock.fastForward(46000);
        await expect.poll(() => requests).toBe(2);
        await expect(image).toBeVisible();
        await page.clock.fastForward(16000);
        await expect(image).toBeHidden();
        await page.clock.fastForward(31000);
        await expect(image).toBeVisible();
        expect(requests).toBe(3);
      });

      test("S-26 retains ink on rotation and retry and clears stale errors", async ({ page }) => {
        await page.route("**/learner/attendance/resolve*", route => route.fulfill({ json: {
          session: { title: "Workshop", startsAt: new Date() },
          phase: "IN", requireLearnerSignature: true, status: "REGISTERED",
        } }));
        let attempts = 0;
        await page.route("**/learner/attendance/submit", route => route.fulfill({
          status: ++attempts === 1 ? 500 : 201, json: {},
        }));
        await page.goto(origin + "/attendance/scan?token=test");
        const canvas = page.locator("canvas");
        await expect(canvas).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const submit = page.locator("main section button").last();
        await expect(submit).toBeDisabled();
        async function draw() {
          await canvas.scrollIntoViewIfNeeded();
          const box = (await canvas.boundingBox())!;
          await page.mouse.move(box.x + 12, box.y + 20);
          await page.mouse.down();
          await page.mouse.move(box.x + 120, box.y + 80, { steps: 5 });
          await page.mouse.up();
        }
        await draw();
        const ink = () => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL());
        const before = await ink();
        await page.setViewportSize({ width: 844, height: width });
        expect(await ink()).toEqual(before);
        await submit.click();
        const error = page.locator("main section [role=alert]");
        await expect(error).toBeVisible();
        expect(await ink()).toEqual(before);
        if (width === 390) {
          await page.locator("main section button").first().click();
          await expect(submit).toBeDisabled();
          await draw();
          await expect(error).toBeHidden();
        }
        await submit.click();
        await expect(canvas).toBeHidden();
        expect(attempts).toBe(2);
      });
    });
  }
}
