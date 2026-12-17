import { expect, test } from "@playwright/test";

const liveUrl = process.env.FL17_LIVE_WEB_URL;
const username = process.env.FL17_LIVE_USERNAME;
const password = process.env.FL17_LIVE_PASSWORD;

test.describe("FL-17 V2 Phase 06 — Full-Stack Live Browser -> BFF -> NestJS -> PostgreSQL -> Worker", () => {
  test.skip(
    !liveUrl || !username || !password,
    "Requires FL17_LIVE_WEB_URL, FL17_LIVE_USERNAME, and FL17_LIVE_PASSWORD",
  );

  test("executes Smart Revoke end-to-end through Next.js BFF, NestJS, PostgreSQL, and background worker", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });

    const csrfRes = await page.request.get(`${liveUrl}/api/auth/csrf`);
    expect(csrfRes.status()).toBe(200);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    const loginRes = await page.request.post(
      `${liveUrl}/api/auth/callback/credentials`,
      {
        form: {
          csrfToken,
          username: username!,
          password: password!,
          callbackUrl: `${liveUrl}/admin/courses`,
          json: "true",
        },
      },
    );
    expect(loginRes.status()).toBe(200);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${liveUrl}/admin/courses`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Course assignments" }).click();
    const listTab = page.getByRole("tab", { name: /Assigned list \(1\)/i });
    await expect(listTab).toBeVisible({ timeout: 10_000 });
    await listTab.click();
    await page.getByRole("button", { name: /Delete/i }).first().click();

    await expect(
      page.locator('input[name="delete-action-mode"][value="DELETE_RULE_KEEP_ENROLLMENTS"]'),
    ).toBeChecked({ timeout: 10_000 });

    await page
      .locator('input[name="delete-action-mode"][value="DELETE_RULE_REVOKE_ELIGIBLE"]')
      .check();

    await page
      .getByRole("button", { name: /Confirm deletion & revoke access/i })
      .click();

    await expect(page.getByText("Completed", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
  });
});
