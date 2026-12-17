import { expect, test } from "@playwright/test";

const liveUrl = process.env.FL17_LIVE_WEB_URL;
const username = process.env.FL17_LIVE_USERNAME;
const password = process.env.FL17_LIVE_PASSWORD;

test.describe("FL-17 V2 Phase 07 — Full-Stack Live Browser -> BFF -> NestJS -> PostgreSQL -> Worker", () => {
  test.skip(
    !liveUrl || !username || !password,
    "Requires FL17_LIVE_WEB_URL, FL17_LIVE_USERNAME, and FL17_LIVE_PASSWORD",
  );

  test("executes durable assignment policy/target edit and explicit ADMIN_MANUAL cancel/reactivate end-to-end", async ({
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
    await page.goto(`${liveUrl}/admin/courses`, {
      waitUntil: "domcontentloaded",
    });

    await page.getByRole("tab", { name: "Course assignments" }).click();
    const listTab = page.getByRole("tab", { name: /Assigned list \(1\)/i });
    await expect(listTab).toBeVisible({ timeout: 10_000 });
    await listTab.click();
    if ((await listTab.getAttribute("aria-selected")) !== "true") {
      await listTab.click();
    }

    await page.getByRole("button", { name: "Edit", exact: true }).first().click();
    await page.locator("#edit-assignment-policy").selectOption("SELF_ENROLL");
    await page.getByRole("button", { name: /Preview impact/i }).click();

    await expect(
      page.getByRole("button", { name: /Confirm update \(Retain enrollments\)/i }),
    ).toBeVisible({ timeout: 10_000 });
    await page
      .getByRole("button", { name: /Confirm update \(Retain enrollments\)/i })
      .click();

    await expect(
      page.getByText("COMPLETED", { exact: true }).first(),
    ).toBeVisible({
      timeout: 20_000,
    });
    await page.getByRole("button", { name: "Cancel" }).click();

    // Explicit Admin Enrollment Cancellation & Reactivation on Enrollments tab
    await page.getByRole("tab", { name: "Enrollments" }).click();
    await expect(
      page.getByRole("button", { name: /Cancel \(Admin\)/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Cancel \(Admin\)/i }).first().click();
    await page.locator("#admin-cancel-reason").fill("Phase 07 live verification");
    await page.getByRole("button", { name: /Confirm cancellation/i }).click();

    await expect(
      page.getByRole("button", { name: /Reactivate/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Reactivate/i }).first().click();
    await page
      .locator("#admin-reactivate-reason")
      .fill("Phase 07 live restore");
    await page.getByRole("button", { name: /Confirm reactivation/i }).click();

    await expect(
      page.getByRole("button", { name: /Cancel \(Admin\)/i }).first(),
    ).toBeVisible({ timeout: 10_000 });
  });
});
