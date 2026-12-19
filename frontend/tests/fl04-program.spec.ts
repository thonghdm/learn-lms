import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";
const course = {
  kind: "course", title: "Shared fixture", courseId: "shared", mandatory: true,
  status: "IN_PROGRESS", progress: 50, lessonCount: 2, completedLessonCount: 1,
  enrolled: true, nextLessonId: "second", isRequired: true, enrollmentMode: "PUBLIC",
};
const program = {
  kind: "program", title: "Path fixture", programId: "path", staged: true,
  progress: 0, courseCount: 2, enrolledCourseCount: 1, completedCourseCount: 0,
  completion: { targetTotal: 2, targetCompleted: 0, requiredTotal: 2, requiredCompleted: 0 },
  enrollmentMode: "PUBLIC",
};

for (const width of [390, 767, 768, 1280]) {
  test(`FL-04 library and staged detail at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
    await page.route("**/api/auth/session", route => route.fulfill({
      json: { user: { id: "student", name: "Learner", role: "student" }, expires: "2099-01-01T00:00:00Z" },
    }));
    await page.route("**/api/bff/**", route => route.fulfill({ json: {} }));
    await page.route("**/api/bff/site-settings/public", route => route.fulfill({
      json: { myCoursesDefaultTab: "COURSES" },
    }));
    await page.route("**/learner/my-courses*", route => {
      const params = new URL(route.request().url()).searchParams;
      if (params.get("q") === "missing") {
        return route.fulfill({ status: 503, json: {} });
      }
      const kind = params.get("kind");
      return route.fulfill({ json: {
        kind, items: [kind === "program" ? { ...program, waiting: "APPROVAL" } : course],
        counts: { ALL: 1, IN_PROGRESS: 1, COMPLETED: 0, NOT_STARTED: 0, coursesTotal: 1, programsTotal: 1 },
        pagination: { page: 1, totalPages: 1, pageSize: 12, total: 1 },
      } });
    });
    let writes = 0;
    await page.route("**/learner/programs/path/enroll", async route => {
      writes++;
      await route.abort();
    });
    await page.route("**/learner/programs/path", route => route.fulfill({ json: {
      ...program, id: "path", courses: [
        course,
        { ...course, title: "Blocked fixture", courseId: "blocked", locked: true,
          lockedByCourseTitle: course.title, enrolled: writes > 0, nextLessonId: null },
      ],
      enrolled: writes > 0, enrolledCourseCount: writes ? 2 : 1,
    } }));
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    await page.goto(origin + "/dashboard/courses");
    const main = page.locator("#main-content");
    await expect(main.getByText(/Mandatory/).filter({ visible: true })).toBeVisible();
    await expect(main.locator('a[href="/courses/shared/lessons/second"]:visible').first()).toBeVisible();
    expect(await overflow()).toBe(false);
    if (width === 1280) {
      const search = main.getByRole("textbox");
      await search.fill("missing");
      await expect(main.getByRole("button", { name: /retry|try again/i })).toBeVisible();
      await expect(main.getByText(course.title)).toHaveCount(0);
      await search.fill("");
      await expect(main.getByText(course.title).filter({ visible: true })).toBeVisible();
    }
    await main.getByRole("button", { name: /^Programs/ }).click();
    await expect(main.getByText("Pending approval").filter({ visible: true })).toBeVisible();
    await main.locator('a[href="/programs/path"]:visible').first().click();
    await expect(page.getByRole("heading", { name: "Blocked fixture" })).toBeVisible();
    await expect(page.locator('a[href^="/courses/blocked"]')).toHaveCount(0);
    expect(await overflow()).toBe(false);
    if (width === 768) {
      const button = page.getByRole("button", { name: "Enroll in program" });
      await button.evaluate((element: HTMLButtonElement) => { element.click(); element.click(); });
      await expect(button).toHaveCount(0);
      expect(writes).toBe(1);
    }
  });
}

test("FL-04 admin locks the program row until pin settles", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await page.route("**/api/auth/session", route => route.fulfill({
    json: { user: { id: "admin", name: "Admin", role: "admin" }, expires: "2099-01-01T00:00:00Z" },
  }));
  await page.route("**/api/bff/**", route => route.fulfill({ json: {} }));
  await page.route("**/admin/programs?*", route => route.fulfill({ json: {
    items: [{ ...program, id: "path", status: "PUBLISHED", enrollmentMode: "PUBLIC", courses: [],
      requiredCount: 0, electiveCount: 0, totalCourses: 0, updatedAt: "2026-12-01T00:00:00Z" }],
    counts: { total: 1, DRAFT: 0, PUBLISHED: 1, ARCHIVED: 0 },
    pagination: { page: 1, totalPages: 1, pageSize: 10, total: 1 },
    capabilities: { create: true, update: true, delete: true },
  } }));
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/admin/programs/path/pin", async route => {
    await pending;
    await route.fulfill({ json: {} });
  });
  await page.goto(origin + "/admin/courses?tab=programs");
  const duplicate = page.getByRole("button", { name: "Duplicate Path fixture" });
  await expect(duplicate).toBeEnabled();
  await page.getByRole("button", { name: "Pin Path fixture" }).click();
  try {
    await expect(duplicate).toBeDisabled();
    await expect(page.getByRole("button", { name: "Edit Path fixture" })).toBeDisabled();
  } finally {
    release();
  }
  await expect(duplicate).toBeEnabled();
});

test("P04-02 isolates My Courses during an account switch with a late response", async ({ page }) => {
  let account = "alice";
  const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>(done => { resolve = done; });
    return { promise, resolve };
  };
  const late = deferred();
  const current = deferred();
  const sent = deferred();
  await page.route("**/api/auth/session", route => route.fulfill({
    json: { user: { id: account, name: account, role: "student" }, expires: "2099-01-01T00:00:00Z" },
  }));
  await page.route("**/api/bff/**", route => route.fulfill({ json: {} }));
  await page.route("**/api/bff/site-settings/public", route => route.fulfill({
    json: { myCoursesDefaultTab: "COURSES" },
  }));
  await page.route("**/learner/my-courses*", async route => {
    const owner = account;
    const delayed = owner === "alice" && new URL(route.request().url()).searchParams.get("q") === "slow";
    if (delayed) await late.promise;
    if (owner === "bob") await current.promise;
    await route.fulfill({ json: {
      kind: "course",
      items: [{ ...course, courseId: owner, title: delayed ? "Late Alice" : "Private " + owner }],
      counts: { ALL: 1, IN_PROGRESS: 1, COMPLETED: 0, NOT_STARTED: 0, coursesTotal: 1, programsTotal: 0 },
      pagination: { page: 1, totalPages: 1, pageSize: 12, total: 1 },
    } });
    if (delayed) sent.resolve();
  });
  await page.goto(origin + "/dashboard/courses");
  const main = page.locator("#main-content");
  await expect(main.getByText("Private alice").filter({ visible: true })).toBeVisible();
  const outstanding = page.waitForRequest(request => request.url().includes("my-courses") &&
    new URL(request.url()).searchParams.get("q") === "slow");
  await main.getByRole("textbox").fill("slow");
  const previous = await outstanding;
  await expect(main.getByText("Private alice").filter({ visible: true })).toBeVisible();
  const switched = page.waitForRequest("**/learner/my-courses*");
  account = "bob";
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await switched;
  const stale = main.locator('a[href*="/courses/alice/"]');
  await expect(stale).toHaveCount(0);
  current.resolve();
  const bob = main.getByText("Private bob").filter({ visible: true });
  await expect(bob).toBeVisible();
  late.resolve();
  await sent.promise;
  expect(previous.failure()).not.toBeNull();
  await expect(stale).toHaveCount(0);
  await expect(main.getByText(/Private alice|Late Alice/)).toHaveCount(0);
  await expect(bob).toBeVisible();
});
