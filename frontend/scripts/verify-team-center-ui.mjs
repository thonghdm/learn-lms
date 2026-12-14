// Browser interaction checks against the production frontend with deterministic API contracts.
// Live authorization/data assertions are in backend/scripts/verify-team-center-phase1.cjs.
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const port = 3117;
const base = `http://localhost:${port}`;
const unitName = { vi: "Trụ sở", en: "Head office", "zh-TW": "總部" };
const metric = {
  employeeCount: 3,
  requiredEnrollments: 3,
  completedEnrollments: 1,
  notCompletedEnrollments: 2,
  completionRate: 33,
  overdueEnrollments: 1,
  averageProgress: 50,
};
const direct = {
  ...metric,
  id: "hq::direct",
  orgUnitId: "hq",
  code: "HQ",
  nameI18n: unitName,
  depth: 1,
  isDirectRow: true,
  children: [],
};
const tree = [
  { ...direct, id: "hq", depth: 0, isDirectRow: false, children: [direct] },
];
const employee = { id: "staff", username: "Staff", employeeCode: "E01" };
const now = "2026-12-10T00:00:00.000Z";
const cert = {
  id: "cert",
  userId: "staff",
  user: employee,
  courseTitle: "Course A",
  source: "COURSE",
  approvalStatus: "PENDING",
  createdAt: now,
  issuedAt: null,
  canReview: true,
  isSelf: false,
};
const pagination = { page: 1, pageSize: 10, total: 21, totalPages: 3 };

async function run() {
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-p", String(port)],
    { cwd: root, windowsHide: true, stdio: "pipe" },
  );
  let output = "";
  server.stdout.on("data", (c) => {
    output += c;
  });
  server.stderr.on("data", (c) => {
    output += c;
  });
  let browser;
  try {
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(base)).ok) break;
      } catch {}
      if (i > 100 || server.exitCode !== null) throw new Error(output);
      await new Promise((r) => setTimeout(r, 300));
    }
    browser = await chromium.launch({
      channel: process.env.TEAM_UI_BROWSER || "chrome",
    });
    const context = await browser.newContext();
    let hasAccess = true,
      authenticated = true,
      failReport = false;
    let certificates = [
      cert,
      {
        ...cert,
        id: "self",
        userId: "manager",
        user: { ...employee, id: "manager", username: "Manager" },
        canReview: false,
        isSelf: true,
      },
    ];
    const requests = [],
      errors = [];
    await context.addInitScript(() => {
      localStorage.setItem(
        "lets-learn:notification-prefs",
        JSON.stringify({
          realtimeEnabled: false,
          soundEnabled: false,
          toastEnabled: false,
        }),
      );
    });
    await context.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: authenticated
          ? {
              user: { id: "manager", name: "Manager", role: "student" },
              accessToken: "test-token",
              expires: "2099-01-01T00:00:00Z",
            }
          : {},
      }),
    );
    await context.route("http://localhost:3001/**", async (route) => {
      const req = route.request(),
        u = new URL(req.url()),
        p = u.pathname;
      requests.push(p + u.search);
      if (p === "/site-settings/public") return route.fulfill({ json: {} });
      if (p === "/learner/notifications")
        return route.fulfill({
          json: { items: [], unreadCount: 0, pagination },
        });
      if (p === "/team-center/scope")
        return route.fulfill({
          json: {
            hasAccess,
            hasDashboardAccess: hasAccess,
            hasCertificatesAccess: hasAccess,
            hasAttendanceAccess: false,
            canAccessConsole: false,
            proctoredSessionCount: 0,
            totalUnits: 1,
            totalEmployees: 3,
            managedRootUnits: [],
            managedUnitIds: ["hq"],
          },
        });
      if (p === "/team-center/filters")
        return route.fulfill({
          json: {
            units: [
              { id: "hq", code: "HQ", nameI18n: unitName },
              ...Array.from({ length: 40 }, (_, i) => ({
                id: `unit-${i}`,
                code: `U${i}`,
                nameI18n: {
                  vi: `Đơn vị ${i}`,
                  en: `Unit ${i}`,
                  "zh-TW": `單位 ${i}`,
                },
              })),
            ],
            courses: [
              { id: "course", title: "Course A" },
              ...Array.from({ length: 30 }, (_, i) => ({
                id: `course-${i}`,
                title: `Course ${i}`,
              })),
            ],
          },
        });
      if (p.endsWith("/export.csv"))
        return route.fulfill({
          contentType: "text/csv",
          body: "\ufeffUnit,Employees\r\nHQ,3",
        });
      if (p === "/team-center/reports/units")
        return failReport
          ? route.fulfill({ status: 500, json: {} })
          : route.fulfill({
              json: {
                summary: {
                  ...metric,
                  distinctEmployees: 3,
                  totalEnrollments: 3,
                },
                tree,
              },
            });
      if (p === "/team-center/reports/repeat-views")
        return route.fulfill({
          json: {
            items: [
              {
                id: "view",
                ...employee,
                username: "Staff",
                courseTitle: "Course A",
                chapterTitle: "Lesson 1",
                viewCount: 3,
                watchTime: 60,
                completed: false,
                orgUnitName: unitName,
              },
            ],
            summary: { total: 1, totalViews: 3 },
            pagination: {
              ...pagination,
              page: Number(u.searchParams.get("page") || 1),
              pageSize: Number(u.searchParams.get("pageSize") || 10),
            },
          },
        });
      if (p === "/team-center/reports/satisfaction")
        return route.fulfill({
          json: {
            items: [
              {
                id: "review",
                anonymous: true,
                courseTitle: "Course A",
                rating: 5,
                comment: "Useful",
                submittedAt: now,
              },
            ],
            summary: { averageRating: 5, npsScore: 100, totalResponses: 1 },
            pagination,
          },
        });
      if (p === "/team-center/certificates") {
        const status = u.searchParams.get("status");
        const search = u.searchParams.get("search");
        const items = certificates.filter(
          (c) =>
            (!status || status === "ALL" || c.approvalStatus === status) &&
            (!search || c.user.username.includes(search)),
        );
        return route.fulfill({
          json: {
            items,
            counts: { PENDING: items.length, APPROVED: 0, REJECTED: 0 },
            pagination: { ...pagination, total: items.length, totalPages: 1 },
          },
        });
      }
      if (p.endsWith("/preview")) {
        const c = certificates.find((c) => p.includes("/" + c.id + "/"));
        return route.fulfill({
          json: {
            template: null,
            approvalStatus: c.approvalStatus,
            values: {
              studentName: c.user.username,
              courseTitle: c.courseTitle,
              certificateCode: c.id,
              issuedAt: c.issuedAt,
              expiresAt: null,
              employeeCode: "E01",
              orgUnitNameI18n: unitName,
              courseHours: null,
            },
          },
        });
      }
      if (req.method() === "POST" && /\/(approve|reject)$/.test(p)) {
        const c = certificates.find((c) => p.includes("/" + c.id + "/"));
        c.approvalStatus = p.endsWith("/approve") ? "APPROVED" : "REJECTED";
        c.canReview = false;
        return route.fulfill({ json: {} });
      }
      return route.fulfill({ json: {} });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/team-center");
    await expect(
      page.getByRole("heading", { name: "Trung tâm nhóm", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Trung tâm nhóm", exact: true }).first(),
    ).toBeVisible();
    const unitRow = page.locator('[data-brand="v2"] tbody tr').first();
    await expect(unitRow).toBeVisible();
    for (const dark of [true, false]) {
      await page.evaluate(on => document.documentElement.classList.toggle("dark", on), dark);
      const hoverColor = await unitRow.evaluate(row => {
        const sample = document.createElement("span");
        sample.style.backgroundColor = "var(--surface-hover)";
        row.ownerDocument.body.append(sample);
        const color = getComputedStyle(sample).backgroundColor;
        sample.remove();
        return color;
      });
      await unitRow.hover();
      await expect(unitRow).toHaveCSS("background-color", hoverColor);
      await expect(unitRow).toHaveCSS("translate", "none");
      await expect(unitRow).toHaveCSS("transform", "none");
      await page.mouse.move(0, 0);
      await expect(unitRow).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    }
    const reports = page.getByRole("tablist").last();
    await reports.getByRole("tab").first().press("ArrowRight");
    await expect(reports.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");
    await reports.getByRole("tab").nth(1).press("ArrowLeft");
    await expect(reports.getByRole("tab").first()).toHaveAttribute("aria-selected", "true");
    await page
      .getByRole("button", { name: "Mở rộng đơn vị: Trụ sở", exact: true })
      .click();
    await expect(
      page.getByText("Trụ sở (trực thuộc)", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Thu gọn đơn vị: Trụ sở", exact: true })
      .click();
    await expect(
      page.getByText("Trụ sở (trực thuộc)", { exact: true }),
    ).toHaveCount(0);
    const exerciseLongSelect = async (label, term, option) => {
      const trigger = page.getByRole("combobox", { name: label, exact: true });
      await trigger.click();
      const searchBox = page.getByRole("combobox", {
        name: "Tìm kiếm",
        exact: true,
      });
      await expect(searchBox).toBeFocused();
      const list = page.getByRole("listbox");
      assert.ok(
        await list.evaluate(
          (el) =>
            el.scrollHeight > el.clientHeight &&
            getComputedStyle(el).overflowY === "auto",
        ),
        "Long dropdown must have an internal scrollbar",
      );
      await list.hover();
      await page.mouse.wheel(0, 700);
      await expect
        .poll(() => list.evaluate((el) => el.scrollTop))
        .toBeGreaterThan(0);
      assert.ok(
        await searchBox.isVisible(),
        "Search remains above the scrolling options",
      );
      const captures = path.join(root, "test-results", "team-center");
      await fs.mkdir(captures, { recursive: true });
      await page.screenshot({
        path: path.join(
          captures,
          label === "Đơn vị" ? "dropdown-desktop.png" : "dropdown-mobile.png",
        ),
        animations: "disabled",
      });
      await searchBox.fill("no-match-in-fixture");
      await expect(page.getByRole("option")).toHaveCount(0);
      await searchBox.fill(term);
      await expect(
        page.getByRole("option", { name: option, exact: true }),
      ).toBeVisible();
      await searchBox.press("Enter");
      await expect(trigger).toBeFocused();
      await expect(trigger).toContainText(option);
      await trigger.click();
      await expect(searchBox).toHaveValue("");
      await searchBox.press("Escape");
      await expect(trigger).toBeFocused();
    };
    await exerciseLongSelect("Đơn vị", "ĐƠN VỊ 39", "Đơn vị 39");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await exerciseLongSelect("Khóa học", "Course 29", "Course 29");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole("combobox", { name: "Đơn vị", exact: true }).click();
    await page.getByRole("option", { name: "Trụ sở", exact: true }).click();
    await expect
      .poll(() =>
        requests.some((p) => p.includes("reports/units?orgUnitId=hq")),
      )
      .toBe(true);
    const downloadWait = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Xuất thống kê theo đơn vị" })
      .click();
    const file = await (await downloadWait).path();
    assert.deepEqual(
      [...(await fs.readFile(file)).subarray(0, 3)],
      [239, 187, 191],
    );
    await page.getByRole("tab", { name: "Thống kê xem", exact: true }).click();
    await expect(
      page.getByRole("cell", { name: "Lesson 1", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Sau", exact: true }).click();
    await expect
      .poll(() =>
        requests.some(
          (p) => p.includes("repeat-views?") && p.includes("page=2"),
        ),
      )
      .toBe(true);
    await page
      .getByRole("spinbutton", { name: "Số lượt xem tối thiểu" })
      .fill("4");
    await expect
      .poll(() => requests.some((p) => p.includes("minViews=4")))
      .toBe(true);
    await page
      .getByRole("tab", { name: "Mức độ hài lòng sau khóa học", exact: true })
      .click();
    await expect(
      page.getByRole("cell", { name: "Ẩn danh", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("tab", { name: "Chứng chỉ nhân viên", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Cấp chứng chỉ", exact: true }),
    ).toBeDisabled();
    await page
      .getByRole("button", { name: "Xem & Duyệt", exact: true })
      .click();
    await expect(page.locator("[data-certificate-paper]")).toBeVisible();
    await page
      .getByLabel("Ghi chú duyệt", { exact: true })
      .fill("Approved in browser test");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Cấp chứng chỉ", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByRole("cell", { name: "Đã cấp", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("textbox", {
        name: "Tìm nhân viên hoặc khóa học",
        exact: true,
      })
      .fill("missing");
    await expect(
      page.getByText("Chưa có dữ liệu phù hợp", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("textbox", {
        name: "Tìm nhân viên hoặc khóa học",
        exact: true,
      })
      .fill("");
    await expect(
      page.getByRole("cell", { name: "Đã cấp", exact: true }),
    ).toBeVisible();
    for (const [locale, title] of [
      ["en", "Team center"],
      ["zh-TW", "團隊中心"],
      ["vi", "Trung tâm nhóm"],
    ]) {
      await page.evaluate((loc) => {
        localStorage.setItem("lets-learn-admin-locale", loc);
        window.dispatchEvent(new Event("lets-learn-locale-change"));
      }, locale);
      await expect(
        page.getByRole("heading", { name: title, exact: true }),
      ).toBeVisible();
    }
    const captures = path.join(root, "test-results", "team-center");
    await fs.mkdir(captures, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({
      path: path.join(captures, "desktop-light.png"),
      fullPage: true,
    });
    await page.evaluate(() => {
      document.documentElement.classList.add("dark");
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => scrollTo(0, 0));
    await page.waitForTimeout(350); // Allow color transitions to finish before visual inspection.
    await page.screenshot({
      path: path.join(captures, "mobile-dark.png"),
      fullPage: true,
      animations: "disabled",
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "No horizontal page overflow",
    );
    failReport = true;
    await page
      .getByRole("tab", { name: "Bảng điều khiển nhóm", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Thử lại", exact: true }),
    ).toBeVisible();
    failReport = false;
    await page.getByRole("button", { name: "Thử lại", exact: true }).click();
    await expect(page.locator('[data-slot="error-state"]')).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Mở rộng đơn vị: Trụ sở", exact: true }),
    ).toBeVisible();
    hasAccess = false;
    await page.reload();
    await expect(
      page.getByText("Bạn chưa quản lý đơn vị nào", { exact: true }),
    ).toBeVisible();
    // A new browser context drops the nav cache, as signing out/reloading the app would.
    await page.setViewportSize({ width: 1440, height: 1000 });
    await expect(
      page.getByRole("link", { name: "Trung tâm nhóm", exact: true }),
    ).toHaveCount(0);
    authenticated = false;
    await page.reload();
    await expect(
      page.getByRole("link", { name: "Đăng nhập", exact: true }).last(),
    ).toHaveAttribute("href", "/auth/signin?callbackUrl=%2Fteam-center");
    assert.deepEqual(errors, []);
    console.log(
      "[PASS] Searchable/scrollable long dropdowns (desktop/mobile/keyboard), tree, filters, CSV BOM, reports, pagination, review dialog, empty/error/retry, locales, light/dark, mobile, access/sign-in, no page errors",
    );
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
