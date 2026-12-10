import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url),
  root = fileURLToPath(new URL("..", import.meta.url)),
  base = "http://localhost:3120";
const out = path.join(root, "test-results/offline-course-admin");
const longOnlineTitle =
  "Python for Everyday Automation (Copy) (Copy) (Copy) — Advanced Workflows for Business Operations";

const course = {
  id: "course",
  code: "OFF-001",
  title: "Đào tạo an toàn / 安全培訓",
  description: "<p>Đào tạo thực hành tại lớp.</p>",
  deliveryMode: "OFFLINE",
  status: "PUBLISHED",
  tags: [],
  lessons: [],
  authorId: "admin",
  homeworkEnabled: false,
  certificationEnabled: false,
  requireAttendanceForCompletion: true,
  enrollmentMode: "PUBLIC",
  primaryLanguage: "vi",
  price: 0,
  trainingHours: null,
  _count: { lessons: 0, offlineSessions: 1, enrollments: 24, assignments: 0 },
  updatedAt: "2026-12-10T00:00:00Z",
};
const session = {
  id: "session",
  courseId: "course",
  title: "Đào tạo hội nhập — Đợt 1",
  location: "Phòng đào tạo 2",
  note: "Giảng viên: Nguyễn An",
  startsAt: new Date(Date.now() - 60000).toISOString(),
  endsAt: new Date(Date.now() + 3600000).toISOString(),
  proctorUserId: "proctor",
  proctor: {
    id: "proctor",
    username: "Instructor",
    firstName: "Trần",
    lastName: "Kiệt",
  },
  course: { id: course.id, title: course.title, deliveryMode: "OFFLINE" },
  requireLearnerSignature: true,
  requireCheckOut: true,
  status: "CHECK_IN_OPEN",
  proctorSigned: true,
  proctorSignedAt: new Date().toISOString(),
  capacity: 100,
  registeredCount: 40,
  remainingSeats: 60,
  checkedInCount: 1,
  checkedOutCount: 0,
  presentCount: 1,
  absentCount: 0,
  canStartCheckIn: false,
};
const rows = Array.from({ length: 40 }, (_, i) => ({
  id: `record-${i}`,
  userId: `learner-${i}`,
  status: i === 0 ? "CHECKED_IN" : "REGISTERED",
  learnerSigned: i === 0,
  checkedInAt: i === 0 ? session.startsAt : null,
  checkedOutAt: null,
  user: {
    id: `learner-${i}`,
    username: `learner${i}`,
    firstName: i === 0 ? "Nguyễn Hải 安全" : `Học viên ${i}`,
    lastName: null,
    employeeCode: `E${String(i).padStart(3, "0")}`,
    orgUnit: {
      nameI18n: { vi: "Trụ sở chính", en: "Head office", "zh-TW": "總部" },
    },
  },
}));
const units = Array.from({ length: 30 }, (_, i) => ({
  id: `unit-${i}`,
  code: `U${i}`,
  nameI18n: {
    vi: i === 29 ? "Cửa hàng T029" : `Đơn vị ${i}`,
    en: `Unit ${i}`,
    "zh-TW": `單位 ${i}`,
  },
}));
const users = units.flatMap((u, i) =>
  Array.from({ length: 3 }, (_, j) => ({
    id: `staff-${i}-${j}`,
    username: `staff${i}${j}`,
    firstName: `Nhân viên ${i}`,
    lastName: String(j),
    employeeCode: `NV${i}${j}`,
    orgUnitId: u.id,
    orgUnit: u,
    isEnrolled: j === 0,
  })),
);
users.push({
  id: "proctor",
  username: "Instructor",
  firstName: "Trần",
  lastName: "Kiệt",
  employeeCode: "P001",
  orgUnitId: null,
  isEnrolled: false,
});
const summary = { expected: 40, present: 1, absent: 0, checkedOut: 0 };
async function run() {
  await fs.mkdir(out, { recursive: true });
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-p", "3120"],
    { cwd: root, windowsHide: true, stdio: "pipe" },
  );
  let output = "",
    browser;
  server.stdout.on("data", (x) => (output += x));
  server.stderr.on("data", (x) => (output += x));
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
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    const patches = [];
    const errors = [],
      saved = [],
      created = [],
      unhandled = [];
    let readOnly = false;
    const signaturePage = await context.newPage();
    const signature = Buffer.from(
      await signaturePage.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 320;
        canvas.height = 100;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "white";
        ctx.fillRect(0, 0, 320, 100);
        ctx.strokeStyle = "#172554";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(25, 70);
        ctx.bezierCurveTo(110, -25, 60, 125, 190, 40);
        ctx.bezierCurveTo(90, 80, 240, 10, 280, 65);
        ctx.stroke();
        return canvas.toDataURL("image/png").split(",")[1];
      }),
      "base64",
    );
    await signaturePage.close();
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
    await context.route("**/api/auth/session", (r) =>
      r.fulfill({
        json: {
          user: {
            id: readOnly ? "proctor" : "admin",
            name: "Admin",
            role: readOnly ? "student" : "admin",
          },
          accessToken: "fixture",
          expires: "2099-01-01T00:00:00Z",
        },
      }),
    );
    await context.route("http://localhost:3001/**", async (route) => {
      const req = route.request(),
        url = new URL(req.url()),
        p = url.pathname,
        method = req.method();
      if (p === "/site-settings/public") return route.fulfill({ json: {} });
      if (p === "/team-center/scope")
        return route.fulfill({
          json: {
            hasAccess: true,
            hasDashboardAccess: true,
            canAccessConsole: true,
          },
        });
      if (p === "/learner/notifications")
        return route.fulfill({ json: { items: [], unreadCount: 0 } });
      if (p === "/admin/courses")
        return route.fulfill({
          json: {
            items: [
              course,
              {
                ...course,
                id: "online",
                code: null,
                title: longOnlineTitle,
                deliveryMode: "ONLINE",
                _count: { ...course._count, lessons: 5, offlineSessions: 0 },
              },
            ],
            pagination: { page: 1, pageSize: 10, total: 2, totalPages: 1 },
            counts: { all: 2, published: 2, draft: 0, archived: 0 },
          },
        });
      if (p === "/admin/users") return route.fulfill({ json: [] });
      if (p === "/admin/courses/course") {
        if (method === "PATCH") {
          saved.push(req.postDataJSON());
          Object.assign(course, req.postDataJSON(), {
            updatedAt: new Date().toISOString(),
          });
        }
        return route.fulfill({ json: course });
      }
      if (p === "/admin/courses/course/sessions/options")
        return route.fulfill({
          json: {
            users,
            units,
            permissions: {
              create: !readOnly,
              update: !readOnly,
              delete: !readOnly,
            },
          },
        });
      if (p === "/admin/courses/course/sessions") {
        if (method === "POST") {
          created.push(req.postDataJSON());
        }
        return route.fulfill({
          json:
            method === "POST"
              ? { ...session, ...req.postDataJSON() }
              : [session],
        });
      }
      if (p.endsWith("/attendance-sheet"))
        return route.fulfill({
          json: {
            summary,
            sessionMeta: session,
            items: rows,
            pagination: { page: 1, pageSize: 100, total: 40, totalPages: 1 },
          },
        });
      if (p.endsWith("/signature") || p.endsWith("/proctor-signature"))
        return route.fulfill({ contentType: "image/png", body: signature });
      if (p.endsWith("/roster")) {
        if (method === "POST") return route.fulfill({ json: {} });
        const search = (url.searchParams.get("search") || "").toLowerCase(),
          filter = url.searchParams.get("filter"),
          page = Number(url.searchParams.get("page") || 1),
          size = Number(url.searchParams.get("pageSize") || 10);
        const filtered = rows.filter(
          (r) =>
            (!search ||
              JSON.stringify(r.user).toLowerCase().includes(search)) &&
            (filter !== "PRESENT" || r.status === "CHECKED_IN"),
        );
        return route.fulfill({
          json: {
            summary,
            sessionMeta: session,
            items: filtered.slice((page - 1) * size, page * size),
            pagination: {
              page,
              pageSize: size,
              total: filtered.length,
              totalPages: Math.ceil(filtered.length / size),
            },
          },
        });
      }
      if (method === "PATCH" && p.includes("/roster/")) {
        patches.push({ path: p, ...req.postDataJSON() });
        const row = rows.find((r) => p.endsWith(r.userId));
        Object.assign(row, req.postDataJSON());
        return route.fulfill({ json: {} });
      }
      if (p.endsWith("/qr"))
        return route.fulfill({
          json: {
            scanUrl: base + "/attendance/scan?token=test",
            phase: "IN",
            expiresAt: new Date(Date.now() + 90000).toISOString(),
          },
        });
      if (p.includes("templates") || p.endsWith("/tags"))
        return route.fulfill({ json: [] });
      if (p === "/admin/dashboard") return route.fulfill({ json: {} });
      unhandled.push(`${method} ${p}`);
      return route.fulfill({ json: {} });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/admin/courses");
    const table = page.getByRole("table");
    await expect(
      table.getByRole("columnheader", { name: "Loại khóa học" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: "Lượt đăng ký" }),
    ).toBeVisible();
    await expect(
      table.getByRole("columnheader", { name: /^(Phương thức tạo|Cập nhật)$/ }),
    ).toHaveCount(0);
    const offlineRow = table.getByRole("row").filter({ hasText: course.title });
    await expect(offlineRow.getByText(course.code, { exact: true })).toBeVisible();
    await expect(table.getByRole("img")).toHaveCount(0);
    const onlineRow = table
      .getByRole("row")
      .filter({ hasText: longOnlineTitle });
    await expect(
      offlineRow.getByRole("cell", { name: "Trực tiếp", exact: true }),
    ).toBeVisible();
    await expect(
      onlineRow.getByRole("cell", { name: "Trực tuyến", exact: true }),
    ).toBeVisible();
    await expect(
      offlineRow.getByRole("cell", { name: "24", exact: true }),
    ).toBeVisible();
    await expect(
      offlineRow.getByRole("cell", { name: "1 buổi", exact: true }),
    ).toBeVisible();
    await expect(
      onlineRow.getByRole("cell", { name: "5 chương", exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: path.join(out, "course-list-desktop.png") });
    const onlineTitle = onlineRow.getByRole("button", {
      name: longOnlineTitle,
      exact: true,
    });
    const checkTitleFits = async () => {
      await expect(onlineTitle).toHaveJSProperty("title", longOnlineTitle);
      assert.ok(
        await onlineTitle.locator("span").evaluate((label) => {
          const cell = label.closest("td");
          return (
            label.scrollWidth <= label.clientWidth &&
            label.getBoundingClientRect().right <= cell.getBoundingClientRect().right &&
            getComputedStyle(label).whiteSpace === "normal"
          );
        }),
      );
    };
    await checkTitleFits();
    await page.setViewportSize({ width: 390, height: 844 });
    await checkTitleFits();
    await expect(
      offlineRow
        .locator('[data-slot="badge"]:visible')
        .filter({ hasText: /^Trực tiếp$/ }),
    ).toBeVisible();
    await expect(
      offlineRow.getByText("24 học viên", { exact: true }),
    ).toBeVisible();
    await expect(
      offlineRow
        .getByText("Đã xuất bản", { exact: true })
        .filter({ visible: true }),
    ).toBeVisible();
    await page.screenshot({ path: path.join(out, "course-list-mobile.png") });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(base + "/admin/courses/course");
    await expect(
      page.getByRole("heading", { name: "Thông tin khóa học", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("spinbutton", { name: "Số giờ học", exact: true })
      .fill("3.5");
    await expect(
      page.getByRole("combobox", { name: "Ngôn ngữ chính", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Lưu thay đổi", exact: true })
      .click();
    await expect.poll(() => saved.length).toBe(1);
    assert.equal(saved[0].trainingHours, 3.5);
    assert.equal(saved[0].primaryLanguage, "vi");
    await expect(
      page.getByRole("spinbutton", { name: "Số giờ học", exact: true }),
    ).toHaveValue("3.5");
    await page.screenshot({
      path: path.join(out, "basic-desktop.png"),
      fullPage: true,
    });
    await page
      .getByRole("tab", { name: "Quản lý buổi học", exact: true })
      .click();
    await expect(page.getByText(session.title, { exact: true })).toBeVisible();
    await page
      .getByRole("textbox", {
        name: "Tìm buổi học, địa điểm hoặc người phụ trách",
        exact: true,
      })
      .fill("không tồn tại");
    await expect(page.getByText(session.title, { exact: true })).toHaveCount(0);
    await page
      .getByRole("textbox", {
        name: "Tìm buổi học, địa điểm hoặc người phụ trách",
        exact: true,
      })
      .fill("Kiệt");
    await expect(page.getByText(session.title, { exact: true })).toBeVisible();
    await page.evaluate(() => {
      localStorage.setItem("theme", "dark");
    });
    await page.reload();
    await page
      .getByRole("tab", { name: "Quản lý buổi học", exact: true })
      .click();
    await page.screenshot({
      path: path.join(out, "sessions-dark.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Tạo buổi học", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("textbox", { name: "Tên buổi học", exact: true })
      .fill("Buổi học mới");
    await dialog.getByLabel(/^Bắt đầu/).fill("2026-12-10T10:00");
    await dialog.getByLabel(/^Kết thúc/).fill("2026-12-10T09:00");
    const picker = dialog
      .locator('[aria-label="Người phụ trách"]')
      .filter({ has: page.locator("details") });
    assert.ok(await picker.evaluate((e) => e.scrollHeight > e.clientHeight));
    await picker.hover();
    await page.mouse.wheel(0, 500);
    await expect
      .poll(() => picker.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(0);
    const search = dialog.getByRole("textbox", {
      name: "Tìm tên, tài khoản, mã nhân viên hoặc đơn vị",
      exact: true,
    });
    await search.fill("Cửa hàng T029");
    await expect(dialog.getByRole("radio")).toHaveCount(3);
    await search.fill("NV292");
    await expect(dialog.getByRole("radio")).toHaveCount(1);
    await dialog.getByRole("radio").check();
    await search.fill("không tồn tại");
    await expect(
      dialog.getByText("Không tìm thấy nhân viên", { exact: true }),
    ).toBeVisible();
    await search.fill("");
    await expect(
      dialog.getByText("Đã chọn: Nhân viên 29 2", { exact: true }),
    ).toBeVisible();
    await dialog
      .getByRole("textbox", { name: "Ghi chú buổi học", exact: true })
      .fill("Mang máy tính và tài liệu.");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(
      page.getByText("Thời gian kết thúc phải sau thời gian bắt đầu.", {
        exact: true,
      }),
    ).toBeVisible();
    assert.equal(created.length, 0);
    await dialog.getByLabel(/^Kết thúc/).fill("2026-12-10T12:00");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: path.join(out, "form-mobile-dark.png"),
      fullPage: true,
    });
    assert.ok(await dialog.evaluate((e) => e.scrollHeight > e.clientHeight));
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    assert.equal(created[0].proctorUserId, "staff-29-2");
    assert.equal(created[0].note, "Mang máy tính và tài liệu.");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page
      .getByRole("button", { name: "Hiển thị mã QR", exact: true })
      .click();
    await expect(dialog.locator("img")).toBeVisible();
    await dialog
      .getByRole("button", { name: "Đóng", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", { name: "Danh sách điểm danh", exact: true })
      .click();
    await dialog.getByRole("textbox").fill("Nguyễn Hải");
    await expect(
      dialog.getByText("Nguyễn Hải 安全", { exact: true }),
    ).toBeVisible();
    await expect(dialog.getByText("Học viên 9", { exact: true })).toHaveCount(
      0,
    );
    await dialog
      .getByRole("button", { name: "Cập nhật thủ công", exact: true })
      .click();
    await dialog
      .getByRole("textbox", { name: "Lý do điểm danh thủ công", exact: true })
      .fill("Confirmed identity at reception");
    await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect.poll(() => patches.length).toBe(1);
    assert.equal(
      patches[0].path,
      "/admin/courses/course/sessions/session/roster/learner-0",
    );
    assert.equal(patches[0].note, "Confirmed identity at reception");
    await dialog
      .getByRole("button", { name: "Xem trước bảng điểm danh", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "In / lưu PDF", exact: true }),
    ).toBeEnabled();
    await expect(
      dialog.getByText("Học viên 39", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(out, "attendance-preview.png"),
      fullPage: true,
    });
    await page.emulateMedia({ media: "print" });
    assert.deepEqual(
      await page.evaluate(() => ({
        scheme: getComputedStyle(document.documentElement).colorScheme,
        background: getComputedStyle(document.documentElement).backgroundColor,
      })),
      { scheme: "light", background: "rgb(255, 255, 255)" },
    );
    await page.pdf({
      path: path.join(out, "attendance-sheet.pdf"),
      preferCSSPageSize: true,
      printBackground: true,
    });
    await page.emulateMedia({ media: "print" });
    assert.equal(
      (await page
        .locator("body > div")
        .filter({
          has: page.getByRole("heading", {
            name: "BẢNG ĐIỂM DANH",
            exact: true,
          }),
        })
        .count()) > 0,
      true,
    );
    await page.emulateMedia({ media: "screen" });
    await dialog
      .getByRole("button", { name: "Đóng", exact: true })
      .first()
      .click();
    for (const [locale, heading] of [
      ["en", "Training setup"],
      ["zh-TW", "培訓設定"],
    ]) {
      await page.evaluate((locale) => {
        localStorage.setItem("lets-learn-admin-locale", locale);
        dispatchEvent(new Event("lets-learn-locale-change"));
      }, locale);
      await page.reload();
      await expect(
        page.getByRole("heading", { name: heading, exact: true }),
      ).toBeVisible();
    }
    await page.evaluate(() => {
      localStorage.setItem("lets-learn-admin-locale", "vi");
    });
    readOnly = true;
    await page.reload();
    await page
      .getByRole("tab", { name: "Quản lý buổi học", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Tạo buổi học", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Hiển thị mã QR", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Danh sách điểm danh", exact: true })
      .click();
    await expect(
      dialog.getByRole("button", { name: "Cập nhật thủ công", exact: true }),
    ).toHaveCount(0);
    await dialog
      .getByRole("button", { name: "Đóng", exact: true })
      .first()
      .click();
    await page.getByRole("button", { name: "Đã ký", exact: true }).click();
    await expect(dialog.locator("img")).toBeVisible();
    await expect(dialog.locator("canvas")).toHaveCount(0);
    await dialog
      .getByRole("button", { name: "Đóng", exact: true })
      .first()
      .click();
    readOnly = false;
    course.deliveryMode = "ONLINE";
    await page.reload();
    await expect(
      page.getByRole("tab", { name: "Quản lý buổi học", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("spinbutton", { name: "Số giờ học", exact: true }),
    ).toHaveCount(0);
    assert.deepEqual(errors, []);
    assert.deepEqual(unhandled, []);
    console.log(
      "[PASS] OFFLINE settings persistence, grouped proctor search/scroll/selection, date validation, notes, mobile dialogs, admin QR/roster, full 40-row PDF with signatures, three locales, ONLINE regression",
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
