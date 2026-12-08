import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Run after building with NEXT_BUILD_DIR=.next-verify. API contracts are mocked;
// real PostgreSQL HTTP behavior is covered by backend's isolated-schema suite.
const require = createRequire(import.meta.url);
const baseURL = "http://127.0.0.1:3217";
const server = spawn(
  process.execPath,
  [
    require.resolve("next/dist/bin/next"),
    "start",
    "-p",
    "3217",
    "--hostname",
    "127.0.0.1",
  ],
  {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, NEXT_BUILD_DIR: ".next-verify" },
    stdio: "pipe",
    windowsHide: true,
  },
);
let serverOutput = "";
server.stdout.on("data", (data) => {
  serverOutput += data;
});
server.stderr.on("data", (data) => {
  serverOutput += data;
});
const output = await mkdtemp(join(tmpdir(), "lms-org-transfer-ui-"));
let browser;
let checks = 0;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(serverOutput);
    try {
      if ((await fetch(baseURL)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (attempt === 99) throw new Error("Preview server did not start");
  }
  browser = await chromium.launch({
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  });
  const copy = {
    vi: [
      "Quản lý tổ chức",
      "Mở rộng",
      "Điều phối",
      "Điều phối nhân viên",
      "Đơn vị đích",
      "Tìm kiếm",
      "Xác nhận điều phối",
      "Phân bổ MBTI",
      "Nhân viên đã có lịch điều phối đang hiệu lực hoặc đã lên lịch trùng thời gian. Vui lòng chọn khoảng ngày khác.",
    ],
    en: [
      "Organization units",
      "Expand",
      "Transfer",
      "Transfer employee",
      "Destination unit",
      "Search",
      "Confirm transfer",
      "MBTI distribution",
      "This employee already has an active or scheduled transfer overlapping these dates. Please choose a different date range.",
    ],
    "zh-TW": [
      "組織管理",
      "展開",
      "調動",
      "調動員工",
      "目標組織",
      "搜尋",
      "確認調動",
      "MBTI 分布",
      "此員工已有生效中或已排程的調動與所選日期重疊，請選擇其他日期範圍。",
    ],
  };
  for (const [locale, labels] of Object.entries(copy)) {
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1000 },
        colorScheme: theme,
      });
      await context.addInitScript(
        ({ locale, theme }) => {
          localStorage.setItem("lets-learn-admin-locale", locale);
          localStorage.setItem("theme", theme);
        },
        { locale, theme },
      );
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const units = Array.from({ length: 25 }, (_, index) => ({
        id: randomUUID(),
        code: `T${String(index + 1).padStart(3, "0")}`,
        nameI18n: {
          vi: `Đơn vị ${index + 1}`,
          en: `Unit ${index + 1}`,
          "zh-TW": `組織 ${index + 1}`,
        },
        type: "DEPARTMENT",
        parentId: null,
        active: index !== 24,
        sortOrder: index,
        managerUserId: null,
        memberCount: index === 0 ? 1 : 0,
        manager: null,
        children: [],
      }));
      const source = units[0],
        destination = units[1];
      units[2].parentId = destination.id;
      destination.children = [units[2]];
      let currentUnit = source.id,
        memberReads = 0,
        rejectTransfer = true,
        posts = 0;
      const member = {
        id: randomUUID(),
        username: "employee",
        firstName: "An",
        lastName: "Nguyen",
        employeeCode: "EMP001",
        jobTitle: "Specialist",
        active: true,
        mbtiType: "INTJ",
        activeTransfer: null,
      };
      await page.route("**/api/auth/session", (route) =>
        route.fulfill({
          json: {
            user: {
              id: randomUUID(),
              name: "Admin",
              email: "ui@test.invalid",
              role: "admin",
            },
            accessToken: "ui-test-only",
            expires: "2099-01-01T00:00:00.000Z",
          },
        }),
      );
      await page.route("http://localhost:3001/**", async (route) => {
        const url = new URL(route.request().url());
        const headers = {
          "Access-Control-Allow-Origin": baseURL,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
        };
        if (route.request().method() === "OPTIONS")
          return route.fulfill({ status: 204, headers });
        if (url.pathname.endsWith("/transfers")) {
          posts++;
          if (rejectTransfer)
            return route.fulfill({
              status: 409,
              headers,
              json: {
                code: "TRANSFER_OVERLAP",
                message: "Overlapping transfer",
              },
            });
          currentUnit = destination.id;
          source.memberCount = 0;
          destination.memberCount = 1;
          return route.fulfill({
            status: 201,
            headers,
            json: { id: randomUUID(), status: "ACTIVE" },
          });
        }
        const members = url.pathname.match(/\/org-units\/([^/]+)\/members/);
        if (members) {
          memberReads++;
          return route.fulfill({
            headers,
            json: {
              orgUnitId: members[1],
              mbtiEnabled: true,
              mbtiSummary: {
                introvert: currentUnit === members[1] ? 1 : 0,
                extrovert: 0,
                unassessed: 0,
              },
              members: currentUnit === members[1] ? [member] : [],
            },
          });
        }
        if (url.pathname === "/admin/org-units")
          return route.fulfill({
            headers,
            json: {
              tree: units.filter((unit) => !unit.parentId),
              items: units,
              pagination: { page: 1, pageSize: 100, total: 25, totalPages: 1 },
            },
          });
        return route.fulfill({ headers, json: {} });
      });
      await page.goto(`${baseURL}/admin/org-units`);
      await expect(
        page.getByRole("heading", { name: labels[0], exact: true }),
      ).toBeVisible();
      checks++;
      await expect(page.locator("tbody > tr")).toHaveCount(20);
      checks++;
      await page.getByRole("button", { name: "2", exact: true }).click();
      await expect(page.locator("tbody > tr")).toHaveCount(5);
      checks++;
      await page.getByRole("button", { name: "1", exact: true }).click();
      expect(memberReads).toBe(0);
      checks++;
      const expand = page.locator(
        `button[aria-controls="members-${source.id}"]`,
      );
      await expand.click();
      await expect(page.getByText(labels[7], { exact: true })).toBeVisible();
      checks++;
      await expect(page.getByText("An Nguyen", { exact: true })).toBeVisible();
      checks++;
      expect(memberReads).toBe(1);
      checks++;
      await page
        .locator(`button[aria-controls="members-${source.id}"]`)
        .click();
      await expand.click();
      expect(memberReads).toBe(1);
      checks++;
      await page.getByRole("button", { name: labels[2], exact: true }).click();
      await expect(page.getByRole("dialog", { name: labels[3] })).toBeVisible();
      checks++;
      await page
        .getByRole("combobox", { name: labels[4], exact: true })
        .click();
      await expect(page.getByRole("option")).toHaveCount(23);
      checks++;
      await expect(
        page
          .getByRole("option")
          .filter({ hasText: source.nameI18n[locale] })
          .filter({ hasText: "T001" }),
      ).toHaveCount(0);
      checks++;
      await expect(
        page.getByRole("option").filter({ hasText: "T025" }),
      ).toHaveCount(0);
      checks++;
      await expect(
        page
          .getByRole("option")
          .filter({ hasText: `└ ${units[2].nameI18n[locale]}` }),
      ).toHaveCount(1);
      checks++;
      await expect(
        page.getByRole("option").filter({ hasText: "T023" }),
      ).toHaveCount(1);
      checks++;
      const search = page.getByRole("combobox", {
        name: labels[5],
        exact: true,
      });
      await search.fill("T002");
      const option = page
        .getByRole("option")
        .filter({ hasText: destination.nameI18n[locale] });
      await expect(option).toHaveCount(1);
      checks++;
      await option.click();
      await page.getByRole("button", { name: labels[6], exact: true }).click();
      await expect(
        page.getByRole("alert").filter({ hasText: labels[8] }),
      ).toBeVisible();
      checks++;
      rejectTransfer = false;
      await page.getByRole("button", { name: labels[6], exact: true }).click();
      await expect(page.getByRole("dialog", { name: labels[3] })).toHaveCount(
        0,
      );
      checks++;
      await expect(page.getByText("An Nguyen", { exact: true })).toHaveCount(0);
      checks++;
      expect(posts).toBe(2);
      checks++;
      await expect(
        page.locator(`button[aria-controls="members-${source.id}"]`),
      ).toHaveAttribute("aria-expanded", "true");
      checks++;
      await page.screenshot({
        path: join(output, `${locale}-${theme}.png`),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      checks++;
      await page
        .locator(`button[aria-controls="members-${destination.id}"]`)
        .click();
      await page.getByRole("button", { name: labels[2], exact: true }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      checks++;
      const bounds = await page.getByRole("dialog").boundingBox();
      expect(bounds.x >= 0 && bounds.x + bounds.width <= 390).toBe(true);
      checks++;
      await page.screenshot({
        path: join(output, `${locale}-${theme}-mobile.png`),
        fullPage: true,
      });
      expect(errors).toEqual([]);
      checks++;
      await context.close();
    }
  }
  console.log(JSON.stringify({ passed: true, checks, screenshots: output }));
} finally {
  await browser?.close();
  server.kill();
}
