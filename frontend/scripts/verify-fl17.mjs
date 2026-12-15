import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
const require = createRequire(import.meta.url);
const base = "http://localhost:3177";
const server = spawn(
  process.execPath,
  [
    require.resolve("next/dist/bin/next"),
    process.argv.includes("--dev") ? "dev" : "start",
    "-p",
    "3177",
    "-H",
    "127.0.0.1",
  ],
  {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      NEXTAUTH_URL: base,
      NEXTAUTH_SECRET: randomUUID(),
      INTERNAL_API_KEY: randomUUID(),
    },
  },
);
let browser;
try {
  for (let i = 0; i < 60; i++) {
    if (server.exitCode !== null) throw new Error("Server stopped");
    if (await fetch(base + "/favicon.ico").catch(() => null)) break;
    await delay(250);
  }
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => console.error(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("lets-learn-admin-locale", "en");
    localStorage.setItem(
      "lets-learn:notification-prefs",
      JSON.stringify({
        realtimeEnabled: false,
        soundEnabled: false,
        toastEnabled: false,
      }),
    );
  });
  const courses = ["Alpha", "Beta"].map((title, index) => ({
    id: String(index),
    title,
    status: "PUBLISHED",
    tags: [],
    lessonCount: 1,
  }));
  const program = {
    id: "p",
    title: "Fixture",
    courses: courses.map((course, order) => ({
      course,
      order,
      isRequired: order === 0,
      courseId: course.id,
    })),
    status: "PUBLISHED",
    enrollmentMode: "PUBLIC",
    electiveCreditsRequired: 1,
    updatedAt: new Date().toISOString(),
    requiredCount: 1,
    electiveCount: 1,
    totalCourses: 2,
  };
  const capabilities = { create: true, update: true, delete: true };
  const pagination = { total: 1, totalPages: 1, page: 1, pageSize: 10 };
  const writes = [];
  let reads = 0;
  let waitingForProgram = false;
  const programResponse = Promise.withResolvers();
  const secondPage = Promise.withResolvers();
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({
      json: {
        user: { id: "test", name: "Test", role: "student" },
        accessToken: "fixture",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route(/\/api\/bff\/|localhost:3001\//, async (r) => {
    const req = r.request();
    const path = new URL(req.url()).pathname.replace("/api/bff", "");
    if (
      path.startsWith("/admin/") &&
      ["POST", "PATCH"].includes(req.method())
    ) {
      writes.push(req.postDataJSON());
      await delay(260);
      return r.abort();
    }
    if (path.includes("notifications"))
      return r.fulfill({
        json: {
          counts: { totalUnread: 0, all: 0, unread: 0 },
          items: [],
          pagination,
        },
      });
    if (path === "/team-center/scope")
      return r.fulfill({ json: { canAccessConsole: true } });
    if (path === "/admin/courses") return r.fulfill({ status: 403, json: {} });
    if (path === "/admin/programs/course-options")
      return r.fulfill({ json: courses });
    if (path === "/admin/programs")
      return r.fulfill({
        json: {
          items: [program],
          capabilities,
          pagination,
          counts: { PUBLISHED: 1, total: 1, DRAFT: 0, ARCHIVED: 0 },
        },
      });
    const params = new URL(req.url()).searchParams;
    if (
      path === "/admin/course-assignments/options" &&
      params.get("type") === "program"
    ) {
      waitingForProgram = true;
      await programResponse.promise;
      return r.fulfill({
        json: { programs: [program], users: [], roles: [], orgUnits: [] },
      });
    }
    if (path === "/admin/course-assignments/options")
      return r.fulfill({
        json: {
          courses,
          users: [
            {
              id: "student",
              username: "FixtureUser",
              firstName: "Case",
              lastName: "Student",
              orgUnitPathIds: [],
              roleIds: [],
            },
          ],
          roles: [],
          orgUnits: [],
        },
      });
    if (path === "/admin/course-assignments") {
      reads++;
      const number = Number(params.get("page") || 1);
      if (number === 2) await secondPage.promise;
      const item = {
        id: String(number),
        course: courses[number - 1],
        targetType: "GROUP",
        targets: { orgUnits: [], roles: [], users: [] },
        matchedUserCount: 2,
        policy: "AUTO_ENROLL",
      };
      return r.fulfill({
        json: {
          items: [item],
          capabilities,
          pagination: { page: number, totalPages: 2, total: 11, pageSize: 10 },
        },
      });
    }
    return r.fulfill({ json: {} });
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto(base + "/admin/courses?tab=programs");
  await button("Fixture").click();
  const quota = page.locator("#program-elective-quota");
  await expect(quota).toHaveValue("1");
  await quota.fill("501");
  expect(await quota.evaluate((el) => el.validity.rangeOverflow)).toBe(true);
  await page.locator('[role="dialog"] button[type="submit"]').click();
  expect(writes.length).toBe(0);
  await quota.fill("1");
  await page.locator("button.cursor-grab").first().press("ArrowDown");
  const submitTwice = () =>
    page
      .locator('form button[type="submit"]:visible')
      .last()
      .evaluate((el) => {
        el.form.requestSubmit();
        el.form.requestSubmit();
      });
  await submitTwice();
  await expect(
    page.getByText(/outcome could not be confirmed/i).first(),
  ).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0].courses.map((c) => c.courseId)).toEqual(["1", "0"]);
  expect(writes[0].electiveCreditsRequired).toBe(1);
  console.log("Program validation, quota, reorder and uncertain submit passed");
  await page.goto(base + "/admin/courses?tab=course-assignments");
  await button("Select courses to assign").click();
  await page.getByRole("button", { name: /Alpha/ }).first().click();
  await button("Individual").click();
  await button("Group").click();
  await button("Individual").click();
  await page.getByRole("button", { name: /FixtureUser/ }).click();
  await page.getByRole("radio", { name: /Open for self-enrollment/ }).click();
  const before = reads;
  await submitTwice();
  await expect(
    page.getByText(/outcome could not be confirmed/i).first(),
  ).toBeVisible();
  await expect.poll(() => reads).toBeGreaterThan(before);
  expect(writes).toHaveLength(2);
  expect(writes[1]).toMatchObject({
    courseIds: ["0"],
    targetType: "INDIVIDUAL",
    userIds: ["student"],
    policy: "SELF_ENROLL",
  });
  expect(writes[1]).not.toHaveProperty("roleIds");
  console.log("Target switching, policy, double submit and refresh passed");
  await page.getByRole("tab", { name: /Assigned list/ }).click();
  const next = page.getByRole("button", { name: /^Next( page)?$/ });
  await next.click();
  await expect(next).toBeDisabled();
  await expect(
    page.getByRole("row").filter({ hasText: "Alpha" }),
  ).toBeVisible();
  secondPage.resolve();
  await expect(page.getByRole("row").filter({ hasText: "Beta" })).toBeVisible();
  console.log("Slow pagination passed");
  await page
    .getByRole("tab", { name: "Program assignments", exact: true })
    .click();
  await expect.poll(() => waitingForProgram).toBe(true);
  await page
    .getByRole("tab", { name: "Course assignments", exact: true })
    .click();
  await button("Select courses to assign").click();
  programResponse.resolve();
  await expect(
    page.getByRole("button", { name: /Alpha/ }).first(),
  ).toBeVisible();
  await expect(button("Select programs to assign")).toHaveCount(0);
  console.log("Target options stayed scoped after tab change");
} finally {
  await browser?.close();
  server.kill();
}
