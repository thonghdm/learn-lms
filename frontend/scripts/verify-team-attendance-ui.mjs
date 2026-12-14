import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const base = "http://localhost:3118";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxoAAAAASUVORK5CYII=",
  "base64",
);
const session = {
  id: "session",
  courseId: "course",
  title: "Safety workshop",
  location: "Room 1",
  startsAt: new Date(Date.now() - 60000).toISOString(),
  endsAt: new Date(Date.now() + 3600000).toISOString(),
  proctorUserId: "proctor",
  proctor: { id: "proctor", username: "Instructor" },
  course: {
    id: "course",
    title: "Safety course",
    code: "SAFE-101",
    learnerDisplayOrder: 1,
    deliveryMode: "OFFLINE",
  },
  requireLearnerSignature: true,
  requireCheckOut: true,
  status: "SCHEDULED",
  proctorSigned: false,
  capacity: 41,
  registeredCount: 2,
  remainingSeats: 39,
  checkedInCount: 0,
  checkedOutCount: 0,
  presentCount: 0,
  absentCount: 0,
  canStartCheckIn: true,
};
const nextSession = {
  ...session,
  id: "next-session",
  title: "Follow-up workshop",
  startsAt: new Date(Date.now() + 172800000).toISOString(),
  endsAt: new Date(Date.now() + 176400000).toISOString(),
  canStartCheckIn: false,
};
const otherCourseSession = {
  ...nextSession,
  id: "other-session",
  title: session.title,
  courseId: "other-course",
  course: {
    id: "other-course",
    title: "Đào tạo tại lớp",
    code: "CLASS-202",
    learnerDisplayOrder: 0,
    deliveryMode: "OFFLINE",
  },
};
const member = {
  id: "record",
  userId: "learner",
  status: "REGISTERED",
  learnerSigned: false,
  user: {
    id: "learner",
    username: "Learner",
    employeeCode: "E001",
    orgUnit: { nameI18n: { vi: "Đơn vị Bắc", en: "North", "zh-TW": "北區" } },
  },
};
async function run() {
  const server = spawn(
    process.execPath,
    [require.resolve("next/dist/bin/next"), "start", "-p", "3118"],
    { cwd: root, windowsHide: true, stdio: "pipe" },
  );
  let output = "";
  server.stdout.on("data", (x) => {
    output += x;
  });
  server.stderr.on("data", (x) => {
    output += x;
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
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    let authenticated = true,
      admin = false,
      legacy = false,
      submitted = false,
      qrRequests = 0;
    const pageErrors = [],
      signatures = [];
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
        json: authenticated
          ? {
              user: {
                id: "proctor",
                name: "Instructor",
                role: admin ? "admin" : "student",
              },
              accessToken: "fixture",
              expires: "2099-01-01T00:00:00Z",
            }
          : {},
      }),
    );
    await context.route("http://localhost:3001/**", async (route) => {
      const request = route.request(),
        url = new URL(request.url()),
        p = url.pathname,
        method = request.method();
      if (p === "/site-settings/public")
        return route.fulfill({ json: { showLegacyOrganizationsNav: legacy } });
      if (p === "/learner/notifications")
        return route.fulfill({
          json: { items: [], unreadCount: 0, pagination: { total: 0 } },
        });
      if (p === "/team-center/scope")
        return route.fulfill({
          json: {
            hasAccess: true,
            hasDashboardAccess: false,
            hasCertificatesAccess: false,
            hasAttendanceAccess: true,
            proctoredSessionCount: 1,
            canAccessConsole: admin,
            totalUnits: 0,
            totalEmployees: 0,
          },
        });
      if (p === "/team-center/attendance/sessions")
        return route.fulfill({
          json: [session, nextSession, otherCourseSession].map((item) => ({
            ...item,
            serverNow: new Date().toISOString(),
          })),
        });
      if (p.endsWith("/start-checkin")) {
        session.status = "CHECK_IN_OPEN";
        session.canStartCheckIn = false;
        return route.fulfill({ json: {} });
      }
      if (p.endsWith("/start-checkout")) {
        session.status = "CHECK_OUT_OPEN";
        return route.fulfill({ json: {} });
      }
      if (p.endsWith("/close")) {
        session.status = "CLOSED";
        return route.fulfill({ json: {} });
      }
      if (p.endsWith("/qr")) {
        qrRequests++;
        return route.fulfill({
          json: {
            token: "qr-token",
            phase: session.status === "CHECK_OUT_OPEN" ? "OUT" : "IN",
            scanUrl: base + "/attendance/scan?token=qr-token",
            expiresAt: new Date(Date.now() + 120000).toISOString(),
            refreshAfterSeconds: 45,
          },
        });
      }
      if (p.endsWith("/proctor-signature")) {
        if (method === "POST") {
          signatures.push(request.postDataBuffer());
          session.proctorSigned = true;
          return route.fulfill({ json: { signed: true } });
        }
        return route.fulfill({ contentType: "image/png", body: png });
      }
      if (p.endsWith("/roster")) {
        const matches =
          !url.searchParams.get("search") ||
          "learner e001 đơn vị bắc".includes(
            url.searchParams.get("search").toLowerCase(),
          );
        return route.fulfill({
          json: {
            summary: {
              expected: 2,
              present: member.status !== "REGISTERED" ? 1 : 0,
              absent: 0,
              checkedOut: 0,
            },
            sessionMeta: session,
            items: matches ? [member] : [],
            pagination: {
              page: 1,
              pageSize: 10,
              total: matches ? 1 : 0,
              totalPages: 1,
            },
          },
        });
      }
      if (p.endsWith("/roster/learner")) {
        const body = request.postDataJSON();
        member.status = body.status;
        return route.fulfill({ json: {} });
      }
      if (p === "/learner/attendance/resolve")
        return route.fulfill({
          json: {
            session,
            phase: "IN",
            requireLearnerSignature: true,
            status: submitted ? "CHECKED_IN" : "REGISTERED",
          },
        });
      if (p === "/learner/attendance/submit") {
        signatures.push(request.postDataBuffer());
        submitted = true;
        return route.fulfill({ json: { status: "CHECKED_IN" } });
      }
      if (p === "/admin/courses/course/sessions/options")
        return route.fulfill({
          json: {
            users: [
              { id: "proctor", username: "Instructor", employeeCode: "P001" },
              { id: "learner", username: "Learner", employeeCode: "E001" },
              ...Array.from({ length: 20 }, (_, i) => ({
                id: `staff-${i}`,
                username: `Staff ${i}`,
                employeeCode: `E${i + 2}`,
              })),
            ],
            units: [{ id: "north", code: "N", nameI18n: { vi: "Đơn vị Bắc" } }],
          },
        });
      if (p === "/admin/courses/course/sessions") {
        if (method === "POST") {
          session.title = request.postDataJSON().title;
          return route.fulfill({ json: session });
        }
        return route.fulfill({ json: [session] });
      }
      if (p === "/admin/courses/course")
        return route.fulfill({
          json: {
            id: "course",
            code: "C01",
            title: "Safety course",
            description: "Safety",
            deliveryMode: "OFFLINE",
            status: "PUBLISHED",
            tags: [],
            lessons: [],
            authorId: "proctor",
            homeworkEnabled: false,
            certificationEnabled: false,
            enrollmentMode: "PUBLIC",
            primaryLanguage: "vi",
            price: 0,
            updatedAt: "2026-12-10T00:00:00Z",
          },
        });
      if (p.includes("templates") || p.includes("/tags"))
        return route.fulfill({ json: [] });
      return route.fulfill({ json: {} });
    });
    const page = await context.newPage();
    await page.clock.install();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => pageErrors.push(e.message));
    const draw = async () => {
      const r = await page.locator("canvas").boundingBox();
      await page.mouse.move(r.x + 30, r.y + 50);
      await page.mouse.down();
      await page.mouse.move(r.x + 110, r.y + 80, { steps: 6 });
      await page.mouse.move(r.x + 200, r.y + 40, { steps: 6 });
      await page.mouse.up();
    };
    await page.goto(base + "/team-center");
    await expect(
      page.getByRole("heading", {
        name: "Điểm danh lớp trực tiếp",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Điểm danh", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Bảng điều khiển nhóm", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Tổ chức", exact: true }),
    ).toHaveCount(0);
    const courseSearch = page.getByRole("searchbox", {
      name: "Tìm theo tên hoặc mã khóa học",
    });
    await expect(
      page.getByRole("heading", { name: "Buổi học hôm nay" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /SAFE-101/ })).toHaveCount(1);
    await expect(
      page.getByRole("link", { name: /SAFE-101|CLASS-202/ }).first(),
    ).toHaveText(/CLASS-202/);
    await courseSearch.fill("dao tao");
    await expect(page.getByRole("link", { name: /SAFE-101/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /CLASS-202/ })).toBeVisible();
    await courseSearch.fill("SAFE-101");
    await page.getByRole("link", { name: /SAFE-101/ }).click();
    await expect(page).toHaveURL(/attendanceCourse=course/);
    await expect(
      page.getByRole("heading", { name: "Safety course", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Follow-up workshop" }),
    ).toBeVisible();
    await page
      .getByRole("link", { name: "Quay lại danh sách khóa học" })
      .click();
    await expect(courseSearch).toHaveValue("SAFE-101");
    await page
      .getByRole("button", { name: "Bắt đầu điểm danh", exact: true })
      .click();
    await expect(
      page.getByText("Đang điểm danh vào", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Hiển thị mã QR", exact: true })
      .click();
    await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
    await page.clock.fastForward(46000);
    await expect.poll(() => qrRequests).toBeGreaterThanOrEqual(2);
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Đóng", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Chữ ký người phụ trách", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Lưu", exact: true }),
    ).toBeDisabled();
    await draw();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.locator('[data-slot="badge"]').filter({ hasText: /^Đã ký$/ }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Danh sách điểm danh", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Cập nhật thủ công", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Lý do điểm danh thủ công", exact: true })
      .fill("Verified at classroom");
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(
      page.getByRole("cell", { name: "Có mặt", exact: true }),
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
      .getByRole("dialog")
      .getByRole("button", { name: "Đóng", exact: true })
      .first()
      .click();
    await page
      .getByRole("button", {
        name: "Kết thúc vào / Mở điểm danh ra",
        exact: true,
      })
      .click();
    await expect(
      page.getByText("Đang điểm danh ra", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Kết thúc điểm danh", exact: true })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Kết thúc điểm danh", exact: true })
      .click();
    await expect(
      page.getByText("Bạn không có buổi học cần điểm danh hôm nay."),
    ).toBeVisible();
    await page.getByRole("link", { name: /SAFE-101/ }).click();
    await expect(page).toHaveURL(/attendanceCourse=course/);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Safety course", exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Đã kết thúc", { exact: true })).toBeHidden();
    await page.getByText(/Lịch sử buổi học/).click();
    await expect(page.getByText("Đã kết thúc", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Hiển thị mã QR", exact: true }),
    ).toHaveCount(0);
    for (const [loc, label] of [
      ["en", "Classroom attendance"],
      ["zh-TW", "實體課程出勤"],
      ["vi", "Điểm danh lớp trực tiếp"],
    ]) {
      await page.evaluate((locale) => {
        localStorage.setItem("lets-learn-admin-locale", locale);
        dispatchEvent(new Event("lets-learn-locale-change"));
      }, loc);
      await expect(
        page.getByRole("heading", { name: label, exact: true }),
      ).toBeVisible();
    }
    legacy = true;
    await page.reload();
    await expect(
      page.getByRole("link", { name: "Tổ chức", exact: true }).first(),
    ).toBeVisible();
    session.status = "CHECK_IN_OPEN";
    await page.goto(base + "/attendance/scan?token=qr-token");
    await expect(
      page.getByRole("button", { name: "Xác nhận điểm danh vào", exact: true }),
    ).toBeDisabled();
    await expect(page.locator('[data-brand="v2"] canvas')).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    const canvas = page.locator("canvas");
    await canvas.scrollIntoViewIfNeeded();
    await draw();
    const ink = await canvas.evaluate((el) => el.toDataURL());
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(canvas).toBeVisible();
    assert.equal(await canvas.evaluate((el) => el.toDataURL()), ink);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole("button", { name: "Xóa chữ ký", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Xác nhận điểm danh vào", exact: true }),
    ).toBeDisabled();
    await canvas.scrollIntoViewIfNeeded();
    await draw();
    await page
      .getByRole("button", { name: "Xác nhận điểm danh vào", exact: true })
      .click();
    await expect(
      page.getByText("Điểm danh thành công", { exact: true }),
    ).toBeVisible();
    assert.equal(signatures.length, 2);
    assert.ok(signatures.every((s) => s.includes(Buffer.from("image/png"))));
    await page.setViewportSize({ width: 1440, height: 1000 });
    const captures = path.join(root, "test-results", "attendance");
    await fs.mkdir(captures, { recursive: true });
    await page.goto(base + "/team-center");
    await expect(
      page.getByRole("heading", { name: "Khóa học được phân công" }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(captures, "desktop-light.png"),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.waitForTimeout(350);
    await page.screenshot({
      path: path.join(captures, "mobile-dark.png"),
      fullPage: true,
      animations: "disabled",
    });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.setViewportSize({ width: 1440, height: 1000 });
    admin = true;
    session.status = "SCHEDULED";
    await page.goto(base + "/admin/courses/course");
    await page
      .getByRole("tab", { name: "Quản lý buổi học", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Tạo buổi học", exact: true })
      .click();
    await page
      .getByRole("textbox", { name: "Tên buổi học", exact: true })
      .fill("New classroom");
    await page.getByLabel(/^Bắt đầu/).fill("2026-12-10T10:00");
    await page.getByLabel(/^Kết thúc/).fill("2026-12-10T12:00");
    await page
      .getByRole("textbox", {
        name: "Tìm tên, tài khoản, mã nhân viên hoặc đơn vị",
        exact: true,
      })
      .fill("Instructor");
    await page
      .getByRole("radio", { name: "Instructor Instructor · P001", exact: true })
      .check();
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByText("New classroom", { exact: true }),
    ).toBeVisible();
    authenticated = false;
    await page.goto(base + "/attendance/scan?token=qr-token");
    await expect(page).toHaveURL(
      base + "/auth/signin?callbackUrl=%2Fattendance%2Fscan%3Ftoken%3Dqr-token",
    );
    assert.deepEqual(pageErrors, []);
    console.log(
      "[PASS] Proctor-only tabs, lifecycle/confirmation, QR rotation, signatures/clear/submit, roster search/manual, locales, nav flag, responsive dark/light, admin session creation, sign-in callback",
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
