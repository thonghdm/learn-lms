import { expect, test, type Page } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const BASE_PUBLIC_SETTINGS = {
  siteName: "Let's Learn LMS",
  companySubdomain: null,
  showLogo: true,
  showLegacyOrganizationsNav: false,
  logoUrl: null,
  defaultCourseCoverUrl: null,
  defaultProgramCoverUrl: null,
  mbtiEnabled: true,
  myCoursesDefaultTab: "COURSES",
  videoIdleTimeoutSeconds: 900,
  watermarkEnabled: false,
  watermarkStyle: "DIAGONAL_TILE",
  watermarkOpacity: "MEDIUM",
  watermarkFields: ["employeeCode", "fullName", "viewDate"],
  watermarkCustomText: null,
  watermarkImageUrl: null,
};

function makeSession(timeZone = "America/New_York") {
  return {
    id: "session-1",
    courseId: "fl24-course",
    title: "Safety Workshop",
    location: "Room 201",
    note: null,
    startsAt: "2027-05-10T13:00:00.000Z",
    endsAt: "2027-05-10T15:00:00.000Z",
    proctorUserId: "proctor-1",
    proctor: {
      id: "proctor-1",
      username: "proctor1",
      firstName: "Tran",
      lastName: "Kiet",
    },
    course: {
      id: "fl24-course",
      title: "Offline Safety Course",
      deliveryMode: "OFFLINE",
      timezone: timeZone,
    },
    requireLearnerSignature: false,
    requireCheckOut: false,
    status: "SCHEDULED",
    proctorSigned: true,
    capacity: 10,
    registeredCount: 1,
    remainingSeats: 9,
    myStatus: null,
    checkedInCount: 0,
    checkedOutCount: 0,
    presentCount: 0,
    absentCount: 0,
    canStartCheckIn: false,
    expired: false,
  };
}

async function mockCommonSession(
  page: Page,
  role: "admin" | "student" = "admin",
  userId = "user-1",
) {
  await page.route("**/api/bff/admin/surveys/templates", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: {
          id: userId,
          name: "FL24 Test User",
          role,
        },
        accessToken: `token-${userId}`,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: BASE_PUBLIC_SETTINGS }),
  );
  await page.route("**/api/bff/team-center/nav-scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: false,
        hasDashboardAccess: false,
        hasCertificatesAccess: false,
        hasAttendanceAccess: false,
        canAccessConsole: role === "admin",
      },
    }),
  );
  await page.route("**/api/bff/learner/notifications**", (route) =>
    route.fulfill({
      json: {
        items: [],
        counts: { all: 0, unread: 0, totalUnread: 0 },
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
      },
    }),
  );
}

test.describe("FL-24 Offline Sessions UI (Mocked BFF)", () => {
  test("Learner S-10 formats course timezone and handles ambiguous timeout without auto-retry", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("lets-learn-admin-locale", "en"),
    );
    await mockCommonSession(page, "student", "learner-1");

    let currentZone = "America/New_York";
    let sessionListRequests = 0;
    let registerRequests = 0;

    await page.route(
      "**/api/bff/learner/courses/fl24-course/sessions",
      async (route) => {
        sessionListRequests++;
        await route.fulfill({ json: [makeSession(currentZone)] });
      },
    );
    await page.route(
      "**/api/bff/learner/offline-sessions/session-1/register",
      async (route) => {
        registerRequests++;
        await route.abort("timedout");
      },
    );

    await page.goto(`${origin}/courses/fl24-course`);
    await expect(page.getByText("Safety Workshop")).toBeVisible();
    await expect(page.getByText(/9:00 AM/)).toBeVisible();

    const listRequestsBeforeClick = sessionListRequests;
    await page.getByRole("button", { name: "Register" }).click();

    await expect(
      page.getByText(
        "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
      ),
    ).toBeVisible();
    expect(registerRequests).toBe(1);
    await expect
      .poll(() => sessionListRequests)
      .toBeGreaterThan(listRequestsBeforeClick);

    currentZone = "Asia/Ho_Chi_Minh";
    await page.reload();
    await expect(page.getByText(/8:00 PM/)).toBeVisible();
  });

  test("Admin S-31 preserves data on background 500, pauses polling when hidden, guards roster timeout, and aborts sheet signatures on close", async ({
    page,
  }) => {
    await page.clock.install();
    await page.addInitScript(() =>
      localStorage.setItem("lets-learn-admin-locale", "en"),
    );
    await mockCommonSession(page, "admin", "admin-1");

    await page.route("**/api/bff/admin/courses/fl24-course", (route) =>
      route.fulfill({
        json: {
          id: "fl24-course",
          code: "FL24-001",
          title: "Offline Safety Course",
          description: "<p>Classroom training</p>",
          deliveryMode: "OFFLINE",
          status: "PUBLISHED",
          isPublic: true,
          enrollmentMode: "PUBLIC",
          primaryLanguage: "en",
          price: 0,
          trainingHours: null,
          lessons: [],
          tags: [],
          _count: { lessons: 0, offlineSessions: 1, enrollments: 2, assignments: 0 },
          updatedAt: "2026-12-10T00:00:00.000Z",
          structureProtected: false,
        },
      }),
    );

    let sessionPollCount = 0;
    let failNextSessionPoll = false;
    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions",
      async (route) => {
        sessionPollCount++;
        if (failNextSessionPoll) {
          return route.fulfill({ status: 500, json: { message: "Server error" } });
        }
        return route.fulfill({ json: [makeSession("Asia/Ho_Chi_Minh")] });
      },
    );

    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions/options",
      (route) =>
        route.fulfill({
          json: {
            permissions: { create: true, update: true, delete: true },
            users: [
              {
                id: "learner-1",
                username: "learner1",
                firstName: "Nguyen",
                lastName: "An",
                employeeCode: "E001",
                orgUnitId: "unit-1",
                orgUnit: {
                  id: "unit-1",
                  nameI18n: { en: "Operations", vi: "Vận hành", "zh-TW": "營運部" },
                },
                isEnrolled: true,
              },
            ],
            units: [
              {
                id: "unit-1",
                code: "OPS",
                nameI18n: { en: "Operations", vi: "Vận hành", "zh-TW": "營運部" },
                parentId: null,
              },
            ],
          },
        }),
    );

    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions/session-1/attendance-sheet",
      (route) =>
        route.fulfill({
          json: {
            sessionMeta: {
              id: "session-1",
              title: "Safety Workshop",
              courseTitle: "Offline Safety Course",
              startsAt: "2027-05-10T13:00:00.000Z",
              endsAt: "2027-05-10T15:00:00.000Z",
              timezone: "Asia/Ho_Chi_Minh",
              location: "Room 201",
              proctorName: "Tran Kiet",
              proctorSigned: true,
            },
            summary: {
              expected: 0,
              present: 0,
              checkedIn: 0,
              checkedOut: 0,
              absent: 0,
            },
            items: [],
          },
        }),
    );

    let rosterRequests = 0;
    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions/session-1/roster",
      async (route) => {
        rosterRequests++;
        await route.abort("timedout");
      },
    );

    let releaseSignature!: () => void;
    const signaturePending = new Promise<void>((resolve) => {
      releaseSignature = resolve;
    });
    const failedSignatureUrls: string[] = [];
    page.on("requestfailed", (req) => {
      if (req.url().includes("proctor-signature")) {
        failedSignatureUrls.push(req.url());
      }
    });
    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions/session-1/proctor-signature",
      async (route) => {
        await signaturePending;
        await route.abort("aborted").catch(() => {});
      },
    );

    await page.goto(`${origin}/admin/courses/fl24-course`);
    await page.getByRole("tab", { name: "Session management" }).click();
    await expect(page.getByText("Safety Workshop")).toBeVisible();

    failNextSessionPoll = true;
    const countBeforeBgError = sessionPollCount;
    await page.clock.runFor(31_000);
    await expect.poll(() => sessionPollCount).toBeGreaterThan(countBeforeBgError);
    await expect(page.getByText("Safety Workshop")).toBeVisible();

    failNextSessionPoll = false;
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const countWhileHidden = sessionPollCount;
    await page.clock.runFor(35_000);
    expect(sessionPollCount).toBe(countWhileHidden);

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => false,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });

    await page.getByRole("button", { name: "Assign learners" }).click();
    await expect(page.getByText("Nguyen An")).toBeVisible();
    await page.getByText("Nguyen An").click();
    await page.getByRole("button", { name: "Assign to session (1)" }).click();

    await expect(
      page.getByText(
        "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
      ),
    ).toBeVisible();
    expect(rosterRequests).toBe(1);
    await page.keyboard.press("Escape");

    const signatureRequest = page.waitForRequest((req) => req.url().includes("proctor-signature"));
    await page.getByRole("button", { name: "Preview attendance sheet" }).click();
    await signatureRequest;
    await page.keyboard.press("Escape");
    releaseSignature();
    await expect.poll(() => failedSignatureUrls.length).toBeGreaterThan(0);
  });

  test("renders cleanly across 390px/1440px viewports and vi/zh-TW/en locales", async ({
    page,
  }) => {
    await mockCommonSession(page, "admin", "admin-1");
    await page.route("**/api/bff/admin/courses/fl24-course", (route) =>
      route.fulfill({
        json: {
          id: "fl24-course",
          code: "FL24-001",
          title: "Offline Safety Course",
          description: "<p>Classroom training</p>",
          deliveryMode: "OFFLINE",
          status: "PUBLISHED",
          isPublic: true,
          enrollmentMode: "PUBLIC",
          primaryLanguage: "en",
          price: 0,
          trainingHours: null,
          lessons: [],
          tags: [],
          _count: { lessons: 0, offlineSessions: 1, enrollments: 0, assignments: 0 },
          updatedAt: "2026-12-10T00:00:00.000Z",
          structureProtected: false,
        },
      }),
    );
    await page.route("**/api/bff/admin/courses/fl24-course/sessions", (route) =>
      route.fulfill({ json: [makeSession("Asia/Ho_Chi_Minh")] }),
    );
    await page.route(
      "**/api/bff/admin/courses/fl24-course/sessions/options",
      (route) =>
        route.fulfill({
          json: {
            permissions: { create: true, update: true, delete: true },
            users: [],
            units: [],
          },
        }),
    );

    const localeTabLabels: Array<[string, string]> = [
      ["en", "Session management"],
      ["vi", "Quản lý buổi học"],
      ["zh-TW", "堂次管理"],
    ];

    for (const [locale, tabLabel] of localeTabLabels) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await page.goto(`${origin}/admin/courses/fl24-course`);
        await page.evaluate((loc) => {
          localStorage.setItem("lets-learn-admin-locale", loc);
          window.dispatchEvent(new Event("lets-learn-locale-change"));
        }, locale);
        await page.getByRole("tab", { name: tabLabel }).click();
        await expect(page.getByText("Safety Workshop")).toBeVisible();
        const scrollWidth = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(scrollWidth).toBeLessThanOrEqual(width);
      }
    }
  });
});
