import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://127.0.0.1:3106";

async function signIn(page: Page, username: string, password: string) {
  await page.context().clearCookies();
  await page.goto(`${origin}/auth/signin`);
  await page.fill("#username", username);
  await page.fill("#password", password);
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith("/auth/signin"), {
      timeout: 15000,
    }),
    page.locator('button[type="submit"]').click(),
  ]);
}

test.describe("FL-20 Real Full-Stack Browser Smoke (No API Mocks)", () => {
  test("1,4,5,6: System Admin sees telemetry, reconciles completion across dashboard/progress/units, filters audit by business date, and downloads real CSV", async ({
    page,
  }) => {
    await signIn(page, "smoke-sysadmin", "SmokePass123!");
    await page.goto(`${origin}/admin`);

    await expect(page.getByText("50%")).toBeVisible({ timeout: 15000 });
    await expect(page.locator('main a[href="/admin/audit-logs"]')).toBeVisible();
    await expect(page.locator('main a[href*="AUTH.LOGIN_FAILED"]')).toBeVisible();

    await page.getByRole("button", { name: /Làm mới|Refresh|重新整理/i }).click();
    await expect(page.getByText("50%")).toBeVisible();

    await expect(
      page.getByRole("cell", { name: "smoke-learner-a", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: "smoke-learner-b", exact: true }),
    ).toBeVisible();

    await page.getByRole("tab", { name: /^(Đơn vị|Units|單位)$/i }).click();
    await expect(page.getByText(/Smoke A/).first()).toBeVisible();
    await expect(page.getByText(/Smoke B/).first()).toBeVisible();

    await page.goto(`${origin}/admin/audit-logs`);
    await page.fill("#audit-start-date", "2026-12-16");
    await page.fill("#audit-end-date", "2026-12-16");
    await page.locator('button[type="submit"]').click();

    await expect(
      page.getByRole("cell", { name: "SMOKE.AT_MIDNIGHT", exact: true }),
    ).toBeVisible({
      timeout: 15000,
    });
    await expect(
      page.getByRole("cell", { name: "SMOKE.BEFORE_MIDNIGHT", exact: true }),
    ).toHaveCount(0);

    const exportBtn = page.getByRole("button", { name: /CSV/i });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBtn.click(),
    ]);
    expect(download.suggestedFilename()).toBe("audit-logs.csv");
    const filePath = await download.path();
    const csv = readFileSync(filePath!, "utf8");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Business Time (Asia/Ho_Chi_Minh)");
    expect(csv).toContain("SMOKE.AT_MIDNIGHT");
    expect(csv).not.toContain("SMOKE.BEFORE_MIDNIGHT");
  });

  test("2,3: Scoped manager sees scoped KPIs without telemetry cards and exports scoped progress CSV through BFF", async ({
    page,
  }) => {
    await signIn(page, "smoke-mgr", "SmokePass123!");
    await page.goto(`${origin}/admin`);

    await expect(page.getByText("100%").first()).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator('main a[href="/admin/audit-logs"]')).toHaveCount(0);
    await expect(page.locator('main a[href*="AUTH.LOGIN_FAILED"]')).toHaveCount(0);

    await expect(
      page.getByRole("cell", { name: "smoke-learner-a", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("smoke-learner-b")).toHaveCount(0);

    const exportBtn = page.getByRole("button", { name: /CSV/i });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBtn.click(),
    ]);
    expect(download.suggestedFilename()).toBe("progress.csv");
    const filePath = await download.path();
    const csv = readFileSync(filePath!, "utf8");
    expect(csv).toContain("smoke-learner-a");
    expect(csv).not.toContain("smoke-learner-b");
  });
});
