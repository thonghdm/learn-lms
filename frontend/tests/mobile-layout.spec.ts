import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";
const user = {
  id: "b8e1edb1-526e-4fe1-a7a8-acd3141c923f",
  name: "Mai Nguyen",
  username: "mai",
  role: "student",
  createdAt: "2026-01-01T00:00:00Z",
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );
  await page.route("**/*", route => {
    const request = route.request();
    if (["fetch", "xhr"].includes(request.resourceType()) && new URL(request.url()).origin !== origin) {
      return route.fulfill({ json: {} });
    }
    return route.continue();
  });
  await page.route("**/api/auth/session", route =>
    route.fulfill({ json: { user, accessToken: "test", expires: "2099-01-01T00:00:00Z" } }),
  );
  await page.route("**/users/profile", route => route.fulfill({ json: user }));
  await page.route("**/enrollments/my-courses*", route => route.fulfill({ json: [] }));
  await page.route("**/learner/my-courses*", route =>
    route.fulfill({ json: { items: [], counts: { programsTotal: 0 } } }),
  );
  await page.route("**/learner/dashboard", route =>
    route.fulfill({
      json: {
        learner: { ...user, roleNamesI18n: [] },
        todayFocus: { type: "ALL_CLEAR", href: "/courses" },
        kpis: {
          totalStudyHours: 3, mandatoryTotal: 0, mandatoryCompleted: 0,
          mandatoryOverdue: 0, enrolledTotal: 4, completedTotal: 0,
        },
        mandatoryGroups: [], mandatoryByDue: [], assessments: [],
        pendingHomework: [], skillDistribution: [], unreadNotifications: 0,
        courseHistory: Array.from({ length: 4 }, (_, index) => ({
          courseId: "a2441b0d-6279-47a4-b463-cf94532b501" + index,
          title: "Course " + (index + 1),
          status: "IN_PROGRESS", progress: 50,
          enrolledAt: "2026-01-01T00:00:00Z",
          lessonCount: 4, completedLessonCount: 2,
        })),
      },
    }),
  );
});

for (const width of [390, 767, 768, 1280]) {
  test("learner layout at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const mobile = width < 768;
    await page.goto(origin + "/dashboard");
    await expect(page.getByText(mobile ? "Recent enrollments" : "Course history", { exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "Filter by learning status" })).toHaveCount(mobile ? 0 : 1);
    await expect(page.getByText("Study hours", { exact: true })).toHaveCSS("font-weight", "600");
    await expect(page.getByText(/Course 3$/)).toBeVisible();
    await expect(page.getByText(/Course 4$/)).toHaveCount(mobile ? 0 : 1);
    await page.goto(origin + "/profile");
    const main = page.getByRole("main");
    if (mobile) {
      await main.getByRole("button", { name: "Edit profile" }).click();
      await expect(main.locator('label[for^="profile-"]').first()).toHaveCSS("font-weight", "600");
      await main.getByRole("button", { name: "Back to account" }).click();
      await expect(main.getByRole("tablist")).toHaveCount(0);
    } else {
      await expect(main.getByRole("tab")).toHaveCount(3);
      await expect(main.getByRole("tab").first()).toHaveCSS("font-weight", "600");
      await expect(main.locator('label[for^="profile-"]').first()).toHaveCSS("font-weight", "600");
      await expect(main.getByRole("button", { name: "Back to account" })).toHaveCount(0);
    }
  });
}

test("switches the dashboard at the same breakpoint as mobile navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(origin + "/dashboard");
  const filters = page.getByRole("group", { name: "Filter by learning status" });
  await expect(filters).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await expect(page.getByText("Recent enrollments", { exact: true })).toBeVisible();
  await expect(filters).toHaveCount(0);
  await page.setViewportSize({ width: 768, height: 900 });
  await expect(filters).toBeVisible();
  await expect(page.getByText("Recent enrollments", { exact: true })).toHaveCount(0);
});

test("Phase 3 keeps the organization invitation usable across the mobile breakpoint", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED !== "true", "Disabled by BIZ-14");
  await page.goto(origin + "/organizations/join");
  const main = page.getByRole("main");
  await expect
    .poll(() =>
      page.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--primary")
          .trim()
          .toLowerCase(),
      ),
    )
    .toBe("#b02238");
  await expect(main.getByRole("heading").first()).toBeVisible();
  for (const width of [320, 360, 390, 767, 768, 767, 1024, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

for (const locale of ["vi", "en", "zh-TW"]) {
  test("Phase 4A keeps team reports and signatures within the viewport in " + locale, async ({ page }) => {
    await page.route("**/team-center/scope", route => route.fulfill({
      json: {
        hasAccess: true, hasDashboardAccess: true, hasAttendanceAccess: true,
        hasCertificatesAccess: true, totalEmployees: 3, totalUnits: 1,
      },
    }));
    await page.route("**/team-center/filters", route =>
      route.fulfill({ json: { units: [], courses: [] } }),
    );
    const metrics = {
      completedEnrollments: 1, notCompletedEnrollments: 2, overdueEnrollments: 1,
      completionRate: 33, averageProgress: 50,
    };
    await page.route("**/team-center/reports/units*", route => route.fulfill({
      json: {
        summary: { ...metrics, distinctEmployees: 3, totalEnrollments: 3 },
        tree: [{
          ...metrics, id: "hq", code: "HQ", nameI18n: {}, children: [],
          employeeCount: 3, requiredEnrollments: 3,
        }],
      },
    }));
    await page.route("**/learner/attendance/resolve*", route => route.fulfill({
      json: {
        session: { title: "Workshop", startsAt: "2026-12-10T00:00:00Z" },
        phase: "IN", requireLearnerSignature: true, status: "REGISTERED",
      },
    }));
    for (const [path, selector] of [["/team-center", "tbody tr"], ["/attendance/scan?token=test", "canvas"]]) {
      await page.goto(origin + path);
      await page.evaluate(loc => {
        localStorage.setItem("lets-learn-admin-locale", loc);
        window.dispatchEvent(new Event("lets-learn-locale-change"));
      }, locale);
      await expect(page.locator(selector).first()).toBeVisible();
      for (const dark of [false, true]) {
        await page.evaluate(on => document.documentElement.classList.toggle("dark", on), dark);
        for (const width of [320, 360, 390, 767, 768, 1024, 1280]) {
          await page.setViewportSize({ width, height: 850 });
          await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth),
            { message: [path, locale, dark, width].join(" ") }).toBe(width);
        }
      }
    }
  });
}
