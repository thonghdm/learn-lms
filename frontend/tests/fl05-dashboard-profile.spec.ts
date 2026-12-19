import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

function makeDashboard(userId: string, name: string, courseCount: number) {
  const courseHistory = Array.from({ length: courseCount }, (_, idx) => ({
    courseId: `${userId}-course-${idx + 1}`,
    title: `${name} Course ${idx + 1}`,
    code: `C-${idx + 1}`,
    imageUrl: null,
    progress: idx === 0 ? 100 : 40,
    status: idx === 0 ? "COMPLETED" : "IN_PROGRESS",
    enrolledAt: `2026-12-${String(10 - idx).padStart(2, "0")}T00:00:00Z`,
    nextLessonId: idx === 0 ? null : `l-${idx + 1}`,
    lessonCount: 4,
    completedLessonCount: idx === 0 ? 4 : 2,
    hasCertificate: idx === 0,
  }));
  return {
    learner: {
      id: userId,
      firstName: name,
      lastName: "User",
      username: userId,
      orgUnitNameI18n: null,
      roleNamesI18n: [],
    },
    todayFocus:
      courseCount > 0
        ? {
            type: "IN_PROGRESS",
            title: courseHistory[0].title,
            subtitle: "",
            href: `/courses/${courseHistory[0].courseId}`,
            courseId: courseHistory[0].courseId,
            progress: courseHistory[0].progress,
          }
        : {
            type: "ALL_CLEAR",
            title: "",
            subtitle: "",
            href: "/courses",
          },
    kpis: {
      totalStudyHours: courseCount,
      mandatoryTotal: 0,
      mandatoryCompleted: 0,
      mandatoryOverdue: 0,
      enrolledTotal: courseCount,
      completedTotal: courseCount > 0 ? 1 : 0,
    },
    mandatoryGroups: [],
    mandatoryByDue: [],
    courseHistory,
    skillDistribution: [],
    pendingHomework: [],
    assessments: [],
    unreadNotifications: 0,
  };
}

test("FL-05 isolates dashboard on account switch A -> B with late A response", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );

  let activeUser = "user-a";
  let activeToken = "token-user-a";
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: {
          id: activeUser,
          name: activeUser === "user-a" ? "Alice" : "Bob",
          role: "student",
        },
        accessToken: activeToken,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: { mbtiEnabled: true } }),
  );
  await page.route("**/api/bff/learner/notifications**", (route) =>
    route.fulfill({
      json: {
        items: [],
        pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 },
        counts: { all: 0, unread: 0, totalUnread: 0 },
      },
    }),
  );
  await page.route("**/api/bff/learner/my-courses**", (route) =>
    route.fulfill({
      json: {
        kind: "program",
        items: [],
        pagination: { page: 1, pageSize: 6, total: 0, totalPages: 1 },
        counts: {
          ALL: 0,
          IN_PROGRESS: 0,
          COMPLETED: 0,
          NOT_STARTED: 0,
          coursesTotal: 0,
          programsTotal: 0,
        },
      },
    }),
  );

  let releaseBob = () => {};
  const bobPending = new Promise<void>((resolve) => {
    releaseBob = resolve;
  });

  await page.route("**/api/bff/learner/dashboard", async (route) => {
    const owner = activeUser;
    if (owner === "user-b") {
      await bobPending;
    }
    await route.fulfill({
      json: makeDashboard(owner, owner === "user-a" ? "Alice" : "Bob", 1),
    });
  });

  await page.goto(origin + "/dashboard");
  await expect(page.getByText("Alice Course 1").first()).toBeVisible();

  activeToken = "token-user-a-refreshed";
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByText("Alice Course 1").first()).toBeVisible();

  const switched = page.waitForRequest("**/api/bff/learner/dashboard");
  activeUser = "user-b";
  activeToken = "token-user-b";
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await switched;

  await expect(page.getByText("Alice Course 1")).toHaveCount(0);
  releaseBob();
  await expect(page.getByText("Bob Course 1").first()).toBeVisible();
  await expect(page.getByText("Alice Course 1")).toHaveCount(0);
});

test("FL-05 desktop dashboard survives my-courses 500 error", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "user-1", name: "Learner One", role: "student" },
        accessToken: "token-1",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: { mbtiEnabled: true } }),
  );
  await page.route("**/api/bff/learner/notifications**", (route) =>
    route.fulfill({
      json: {
        items: [],
        pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 },
        counts: { all: 0, unread: 0, totalUnread: 0 },
      },
    }),
  );
  const dashboard = makeDashboard("user-1", "Learner", 2);
  dashboard.courseHistory[1] = {
    ...dashboard.courseHistory[1],
    progress: 100,
    status: "COMPLETED",
    completedLessonCount: 4,
  };
  delete (dashboard.courseHistory[1] as { hasCertificate?: boolean })
    .hasCertificate;
  await page.route("**/api/bff/learner/dashboard", (route) =>
    route.fulfill({ json: dashboard }),
  );
  let myCoursesShouldFail = true;
  await page.route("**/api/bff/learner/my-courses**", (route) => {
    if (myCoursesShouldFail) {
      return route.fulfill({
        status: 500,
        json: { message: "Programs unavailable" },
      });
    }
    return route.fulfill({
      json: {
        kind: "program",
        items: [
          {
            kind: "program",
            programId: "prog-1",
            title: "Program One",
            description: "",
            imageUrl: null,
            status: "IN_PROGRESS",
            progress: 50,
            courseCount: 2,
            completedCourseCount: 1,
            staged: false,
            completion: {
              requiredTotal: 2,
              requiredCompleted: 1,
              electiveRequired: 0,
              electiveCompleted: 0,
            },
          },
        ],
        pagination: { page: 1, pageSize: 6, total: 1, totalPages: 1 },
        counts: {
          ALL: 1,
          IN_PROGRESS: 1,
          COMPLETED: 0,
          NOT_STARTED: 0,
          coursesTotal: 2,
          programsTotal: 1,
        },
      },
    });
  });

  await page.goto(origin + "/dashboard");
  await expect(page.getByText("Learner Course 1").first()).toBeVisible();
  await expect(page.getByText("Learner Course 2").first()).toBeVisible();
  await expect(page.locator('a[href$="/certificate"]')).toHaveCount(1);
  await expect(
    page.locator('a[href="/courses/user-1-course-1/certificate"]'),
  ).toBeVisible();

  const programsTab = page.getByRole("button", { name: /programs/i });
  await expect(programsTab).not.toContainText("0");
  await programsTab.click();
  const retryButton = page.getByRole("button", { name: /retry|try again/i });
  await expect(retryButton).toBeVisible();
  await expect(page.getByText("Program One")).toHaveCount(0);

  myCoursesShouldFail = false;
  await retryButton.click();
  await expect(page.getByText("Program One")).toBeVisible();
  await expect(programsTab).toContainText("1");
});

for (const count of [0, 1, 3, 6]) {
  test(`FL-05 mobile dashboard displays ${Math.min(count, 3)} recent rows for ${count} courses`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() =>
      localStorage.setItem("lets-learn-admin-locale", "en"),
    );
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: { id: "mob-1", name: "Mobile Learner", role: "student" },
          accessToken: "token-mob",
          expires: "2099-01-01T00:00:00Z",
        },
      }),
    );
    await page.route("**/api/bff/site-settings/public", (route) =>
      route.fulfill({ json: { mbtiEnabled: true } }),
    );
    await page.route("**/api/bff/learner/notifications**", (route) =>
      route.fulfill({
        json: {
          items: [],
          pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 },
          counts: { all: 0, unread: 0, totalUnread: 0 },
        },
      }),
    );
    await page.route("**/api/bff/learner/dashboard", (route) =>
      route.fulfill({ json: makeDashboard("mob-1", "Mobile", count) }),
    );

    await page.goto(origin + "/dashboard");
    const main = page.locator("#main-content");
    const viewAll = main.locator('a[href="/dashboard/courses"]').first();
    await expect(viewAll).toBeVisible();

    const rows = main.locator("article h3 a[href^='/courses/mob-1-course-']");
    await expect(rows).toHaveCount(Math.min(count, 3));
  });
}

test("FL-05 profile lazy-loads overview, preserves failed draft, blocks whitespace names, and scopes notification prefs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );

  let activeUser = "prof-a";
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: {
          id: activeUser,
          name: activeUser === "prof-a" ? "Alice One" : "Bob Two",
          role: "student",
        },
        accessToken: `token-${activeUser}`,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: { mbtiEnabled: true } }),
  );
  await page.route("**/api/bff/learner/notifications**", (route) =>
    route.fulfill({
      json: {
        items: [],
        pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 },
        counts: { all: 0, unread: 0, totalUnread: 0 },
      },
    }),
  );
  await page.route("**/api/bff/personality/overview", (route) =>
    route.fulfill({
      json: {
        state: "NOT_STARTED",
        canStart: true,
        shareAggregates: false,
        latest: null,
        currentAttemptId: null,
      },
    }),
  );

  let enrollmentsCalls = 0;
  await page.route("**/api/bff/enrollments/my-courses", (route) => {
    enrollmentsCalls += 1;
    return route.fulfill({
      json: [
        {
          id: "enr-1",
          status: "ACTIVE",
          progress: 100,
          completed: false,
          completedLessonCount: 2,
          createdAt: "2026-01-01T00:00:00Z",
          course: {
            id: "course-1",
            title: "Gate Pending Course",
            description: "",
            price: 0,
            author: {
              id: "author-1",
              username: "teacher",
              firstName: "Teacher",
              lastName: "One",
            },
            lessons: [
              { id: "l-1", title: "L1", order: 1 },
              { id: "l-2", title: "L2", order: 2 },
            ],
          },
        },
      ],
    });
  });

  let putCalls = 0;
  let holdPut = false;
  let releasePut = () => {};
  await page.route("**/api/bff/users/profile", async (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({
        json: {
          id: activeUser,
          username: activeUser,
          email: `${activeUser}@example.test`,
          firstName: activeUser === "prof-a" ? "Alice" : "Bob",
          lastName: activeUser === "prof-a" ? "One" : "Two",
          phone: "0900000001",
          createdAt: "2026-01-01T00:00:00Z",
          mbtiType: null,
          orgUnit: null,
        },
      });
    }
    putCalls += 1;
    if (holdPut) {
      await new Promise<void>((resolve) => {
        releasePut = resolve;
      });
      return route.fulfill({
        json: {
          id: "prof-a",
          username: "prof-a",
          email: "prof-a@example.test",
          firstName: "Stale Alice",
          lastName: "One",
          phone: "0900000001",
          createdAt: "2026-01-01T00:00:00Z",
          mbtiType: null,
          orgUnit: null,
        },
      });
    }
    return route.fulfill({ status: 503, json: { message: "Unavailable" } });
  });

  await page.goto(origin + "/profile");
  const firstInput = page.locator("#profile-firstName");
  await expect(firstInput).toHaveValue("Alice");
  expect(enrollmentsCalls).toBe(0);

  await firstInput.fill("   ");
  await page.getByRole("button", { name: /save/i }).click();
  expect(putCalls).toBe(0);

  await firstInput.fill("Alice Draft");
  await page.getByRole("button", { name: /save/i }).click();
  await expect.poll(() => putCalls).toBe(1);
  await expect(firstInput).toHaveValue("Alice Draft");

  const realtimeSwitch = page.getByRole("switch").nth(1);
  await realtimeSwitch.click();
  const storedA = await page.evaluate(() =>
    localStorage.getItem("lets-learn:notification-prefs:prof-a"),
  );
  expect(storedA).not.toBeNull();

  await page.getByRole("tab", { name: /overview/i }).click();
  await expect.poll(() => enrollmentsCalls).toBe(1);
  await expect(page.getByText("Gate Pending Course")).toBeVisible();
  const completedCard = page.locator("dt", { hasText: /completed/i }).first().locator("..");
  await expect(completedCard.locator("dd")).toContainText("0");

  await page.getByRole("tab").first().click();
  holdPut = true;
  await page.locator("#profile-firstName").fill("Stale Alice");
  const putStarted = page.waitForRequest(
    (req) => req.url().includes("/api/bff/users/profile") && req.method() === "PUT",
  );
  await page.getByRole("button", { name: /save/i }).click();
  await putStarted;

  activeUser = "prof-b";
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.locator("#profile-firstName")).toHaveValue("Bob");
  releasePut();
  await expect(page.locator("#profile-firstName")).toHaveValue("Bob");
  const storedB = await page.evaluate(() =>
    localStorage.getItem("lets-learn:notification-prefs:prof-b"),
  );
  expect(storedB).toBeNull();
});
