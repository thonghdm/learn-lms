import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );
  const user = { id: "manager", username: "Mai", role: "student" };
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { user, accessToken: "test", expires: "2099-01-01T00:00:00Z" },
    }),
  );
  await page.route("**/api/bff/**", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route("**/team-center/scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: true,
        hasDashboardAccess: true,
        hasAttendanceAccess: true,
        hasCertificatesAccess: true,
        managedUnitIds: ["hq"],
        totalEmployees: 1,
        totalUnits: 1,
      },
    }),
  );
  await page.route("**/team-center/filters", (route) =>
    route.fulfill({ json: { units: [], courses: [] } }),
  );
  await page.route("**/team-center/reports/units*", async (route) => {
    const search = new URL(route.request().url()).searchParams.get("search");
    if (search === "old")
      await new Promise((resolve) => setTimeout(resolve, 1200));
    if (search === "denied") return route.fulfill({ status: 403, json: {} });
    const metrics = {
      completedEnrollments: 1,
      notCompletedEnrollments: 0,
      overdueEnrollments: 0,
      completionRate: 100,
      averageProgress: 100,
    };
    await route.fulfill({
      json: {
        summary: { ...metrics, distinctEmployees: 1, totalEnrollments: 1 },
        tree: [
          {
            ...metrics,
            id: "hq",
            code: search || "T031",
            nameI18n: {},
            children: [],
            employeeCount: 1,
            requiredEnrollments: 1,
          },
        ],
      },
    });
  });
});

test("latest result, export lock and revoked scope", async ({ page }) => {
  let exportsSent = 0;
  await page.route("**/units/export.csv*", async (route) => {
    exportsSent++;
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.fulfill({ contentType: "text/csv", body: "Unit" });
  });
  await page.goto(origin + "/team-center");
  const rows = page.locator("tbody");
  await expect(rows).toContainText("T031");
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    for (const dark of [false, true]) {
      await page.evaluate(
        (value) => document.documentElement.classList.toggle("dark", value),
        dark,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
  }
  const search = page.getByRole("main").getByRole("textbox").first();
  const csv = page.getByRole("button", { name: "Export unit statistics" });
  const old = page.waitForRequest(/units.*search=old/);
  await search.fill("old");
  await expect(csv).toBeDisabled();
  await old;
  await search.fill("latest");
  await expect(rows).toContainText("latest");
  const download = page.waitForEvent("download");
  await csv.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await download;
  expect(exportsSent).toBe(1);
  await expect(rows).toContainText("latest");
  await search.fill("denied");
  await expect(rows).toHaveCount(0);
  await expect(csv).toBeDisabled();
  for (const [locale, message] of [
    ["en", "Permission denied, or the target has equal or higher authority."],
    ["vi", "Bạn không đủ quyền hoặc vai trò đích ngang/cao hơn bạn."],
    ["zh-TW", "權限不足，或目標角色等級與您相同或更高。"],
  ]) {
    await page.evaluate((value) => {
      localStorage.setItem("lets-learn-admin-locale", value);
      window.dispatchEvent(new Event("lets-learn-locale-change"));
    }, locale);
    await expect(page.getByText(message)).toBeVisible();
  }
});

test("attendance pauses while hidden and off tab", async ({ page }) => {
  let requests = 0;
  await page.clock.install();
  await page.route("**/attendance/sessions", (route) => {
    requests++;
    return route.fulfill({ json: [] });
  });
  await page.goto(origin + "/team-center?tab=attendance");
  await expect.poll(() => requests).toBe(1);
  await page.clock.fastForward(31000);
  await expect.poll(() => requests).toBe(2);
  await page.evaluate(() =>
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    }),
  );
  await page.clock.fastForward(31000);
  expect(requests).toBe(2);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => requests).toBe(3);
  await page.getByRole("tab").first().click();
  await expect(page.locator("tbody")).toContainText("T031");
  await page.clock.fastForward(31000);
  expect(requests).toBe(3);
  await page.getByRole("tab", { name: "Unit statistics" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Repeat views" })).toBeFocused();
});

test("certificate conflict refreshes preview once", async ({ page }) => {
  await page.clock.install();
  let decisions = 0;
  const item = {
    id: "cert",
    user: { username: "Mai" },
    courseTitle: "Learning",
    createdAt: "2024-12-31T17:00:00Z",
    approvalStatus: "PENDING",
    canReview: true,
  };
  await page.route("**/team-center/certificates?*", (route) =>
    route.fulfill({
      json: {
        items: [item],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      },
    }),
  );
  await page.route("**/certificates/cert/preview", (route) =>
    route.fulfill({
      json: {
        approvalStatus: decisions ? "APPROVED" : "PENDING",
        values: {
          studentName: "Mai",
          courseTitle: "Learning",
          courseHours: null,
          certificateCode: "C1",
        },
      },
    }),
  );
  await page.route("**/certificates/cert/approve", (route) => {
    decisions++;
    return route.fulfill({ status: 409, json: {} });
  });
  await page.goto(origin + "/team-center");
  await expect(page.locator("tbody")).toContainText("T031");
  await page.getByRole("tablist").first().getByRole("tab").last().click();
  await expect(page.locator("tbody")).toContainText("2025");
  await page.locator("tbody button").first().click();
  const approve = page.getByRole("button", { name: "Issue certificate" });
  await expect(approve).toBeEnabled();
  const refreshed = page.waitForResponse("**/certificates/cert/preview");
  await approve.click();
  await refreshed;
  await expect(approve).toHaveCount(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(decisions).toBe(1);
  await page.route("**/certificates/cert/preview", (route) =>
    route.fulfill({ status: 403, json: {} }),
  );
  await page.clock.fastForward(31000);
  await expect(
    page.getByRole("dialog").getByText(/Permission denied/),
  ).toBeVisible();
});

test("scope refresh keeps transient data and removes manager tabs on revocation", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto(origin + "/team-center");
  const rows = page.locator("tbody");
  await expect(rows).toContainText("T031");
  await page.route("**/team-center/scope", (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  const failed = page.waitForResponse("**/team-center/scope");
  await page.clock.fastForward(31000);
  await failed;
  await expect(rows).toContainText("T031");
  await page.route("**/attendance/sessions", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/team-center/scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: true,
        hasDashboardAccess: false,
        hasAttendanceAccess: true,
        hasCertificatesAccess: false,
        managedUnitIds: [],
        totalEmployees: 0,
        totalUnits: 0,
      },
    }),
  );
  await page.clock.fastForward(31000);
  await expect(
    page.getByRole("heading", { name: "Classroom attendance" }),
  ).toBeVisible();
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("TC-R01 employee transfer with unchanged managedUnitIds refreshes active report and preserves filter", async ({
  page,
}) => {
  await page.clock.install();
  let totalEmployees = 2;
  let unitCode = "T031-before";
  let repeatViewsCalls = 0;
  let satisfactionCalls = 0;
  await page.route("**/team-center/scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: true,
        hasDashboardAccess: true,
        hasAttendanceAccess: false,
        hasCertificatesAccess: true,
        managedUnitIds: ["t031"],
        totalEmployees,
        totalUnits: 1,
      },
    }),
  );
  await page.route("**/team-center/reports/repeat-views*", (route) => {
    repeatViewsCalls++;
    return route.fulfill({ json: { summary: {}, items: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 } } });
  });
  await page.route("**/team-center/reports/satisfaction*", (route) => {
    satisfactionCalls++;
    return route.fulfill({ json: { summary: {}, privacy: {}, items: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 } } });
  });
  await page.route("**/team-center/reports/units*", (route) => {
    const metrics = {
      completedEnrollments: 1,
      notCompletedEnrollments: 0,
      overdueEnrollments: 0,
      completionRate: 100,
      averageProgress: 100,
    };
    return route.fulfill({
      json: {
        summary: { ...metrics, distinctEmployees: totalEmployees, totalEnrollments: totalEmployees },
        tree: [
          {
            ...metrics,
            id: "t031",
            code: unitCode,
            nameI18n: {},
            children: [],
            employeeCount: totalEmployees,
            requiredEnrollments: totalEmployees,
          },
        ],
      },
    });
  });

  await page.goto(origin + "/team-center");
  const rows = page.locator("tbody");
  await expect(rows).toContainText("T031-before");
  const search = page.getByRole("main").getByRole("textbox").first();
  const filteredReq = page.waitForRequest(/units.*search=alice/);
  await search.fill("alice");
  await filteredReq;

  totalEmployees = 1;
  unitCode = "T031-after";
  const refreshed = page.waitForRequest(/units.*search=alice/);
  await page.clock.fastForward(31000);
  await refreshed;
  await expect(rows).toContainText("T031-after");
  await expect(search).toHaveValue("alice");
  expect(repeatViewsCalls).toBe(0);
  expect(satisfactionCalls).toBe(0);

  unitCode = "T031-swap";
  await page.clock.fastForward(16000);
  const focusReq = page.waitForRequest(/units.*search=alice/);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await focusReq;
  await expect(rows).toContainText("T031-swap");
});

test("TC-R02 partial scope revocation reconciles filters, data and CSV export", async ({
  page,
}) => {
  await page.clock.install();
  let revoked = false;
  let lastExportUrl = "";
  await page.route("**/team-center/scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: true,
        hasDashboardAccess: true,
        hasAttendanceAccess: false,
        hasCertificatesAccess: true,
        managedUnitIds: revoked ? ["t031", "t032"] : ["t031", "t032", "t038"],
        totalEmployees: revoked ? 2 : 3,
        totalUnits: revoked ? 2 : 3,
      },
    }),
  );
  await page.route("**/team-center/filters", (route) =>
    route.fulfill({
      json: {
        units: (revoked ? ["T031", "T032"] : ["T031", "T032", "T038"]).map((code) => ({
          id: code.toLowerCase(),
          code,
          nameI18n: { en: code },
          type: "STORE",
          parentId: null,
        })),
        courses: [],
      },
    }),
  );
  await page.route("**/team-center/reports/units*", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/export.csv")) {
      lastExportUrl = url.toString();
      return route.fulfill({ contentType: "text/csv", body: "Unit" });
    }
    const unitCodes =
      url.searchParams.get("orgUnitId") === "t038" && !revoked
        ? ["T038"]
        : revoked
          ? ["T031", "T032"]
          : ["T031", "T032", "T038"];
    const metrics = {
      completedEnrollments: 1,
      notCompletedEnrollments: 0,
      overdueEnrollments: 0,
      completionRate: 100,
      averageProgress: 100,
    };
    return route.fulfill({
      json: {
        summary: { ...metrics, distinctEmployees: unitCodes.length, totalEnrollments: unitCodes.length },
        tree: unitCodes.map((code) => ({
          ...metrics,
          id: code.toLowerCase(),
          code,
          nameI18n: { en: code },
          children: [],
          employeeCount: 1,
          requiredEnrollments: 1,
        })),
      },
    });
  });

  await page.goto(origin + "/team-center");
  const rows = page.locator("tbody");
  await expect(rows).toContainText("T038");
  await page.getByRole("combobox", { name: "Unit" }).click();
  await page.getByRole("option", { name: "T038" }).click();
  await expect(rows).toContainText("T038");
  await expect(rows).not.toContainText("T031");

  revoked = true;
  await page.clock.fastForward(31000);
  await expect(rows).toContainText("T031");
  await expect(rows).not.toContainText("T038");
  await page.getByRole("combobox", { name: "Unit" }).click();
  await expect(page.getByRole("option", { name: "T038" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  const exportBtn = page.getByRole("button", { name: "Export unit statistics" });
  await expect(exportBtn).toBeEnabled();
  const exportReq = page.waitForRequest("**/units/export.csv*");
  await exportBtn.click();
  await exportReq;
  expect(lastExportUrl).not.toContain("orgUnitId=t038");
});

test("TC-R03 session token refresh preserves state while account switch and logout clear data", async ({
  page,
}) => {
  let currentSession: Record<string, unknown> = {
    user: { id: "mgr-a", username: "MgrA", role: "student" },
    accessToken: "tok-a1",
    expires: "2099-01-01T00:00:00Z",
  };
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: currentSession }),
  );
  await page.route("**/team-center/scope", (route) => {
    const auth = route.request().headers()["authorization"] ?? "";
    const isB = auth.includes("tok-b");
    return route.fulfill({
      json: {
        hasAccess: true,
        hasDashboardAccess: true,
        hasAttendanceAccess: false,
        hasCertificatesAccess: false,
        managedUnitIds: [isB ? "t038" : "t031"],
        totalEmployees: 1,
        totalUnits: 1,
      },
    });
  });
  await page.route("**/team-center/reports/units*", (route) => {
    const auth = route.request().headers()["authorization"] ?? "";
    const code = auth.includes("tok-b") ? "T038-B" : "T031-A";
    const metrics = {
      completedEnrollments: 1,
      notCompletedEnrollments: 0,
      overdueEnrollments: 0,
      completionRate: 100,
      averageProgress: 100,
    };
    return route.fulfill({
      json: {
        summary: { ...metrics, distinctEmployees: 1, totalEnrollments: 1 },
        tree: [
          {
            ...metrics,
            id: code.toLowerCase(),
            code,
            nameI18n: {},
            children: [],
            employeeCount: 1,
            requiredEnrollments: 1,
          },
        ],
      },
    });
  });

  await page.goto(origin + "/team-center");
  await expect(page.locator("tbody")).toContainText("T031-A");
  const search = page.getByRole("main").getByRole("textbox").first();
  await search.fill("keep-me");

  currentSession = {
    user: { id: "mgr-a", username: "MgrA", role: "student" },
    accessToken: "tok-a2",
    expires: "2099-01-01T00:00:00Z",
  };
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(search).toHaveValue("keep-me");
  await expect(page.locator("tbody")).toContainText("T031-A");

  currentSession = {
    user: { id: "mgr-b", username: "MgrB", role: "student" },
    accessToken: "tok-b",
    expires: "2099-01-01T00:00:00Z",
  };
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator("tbody")).toContainText("T038-B");
  await expect(page.locator("tbody")).not.toContainText("T031-A");
  await expect(page.getByRole("main").getByRole("textbox").first()).toHaveValue("");

  currentSession = {};
  await page.evaluate(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator("tbody")).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
});

test("D23-09 units search placeholder communicates employee search across locales", async ({
  page,
}) => {
  await page.goto(origin + "/team-center");
  const search = page.getByRole("main").getByRole("textbox").first();
  for (const [locale, placeholder] of [
    ["en", "Search by employee name, code, or email"],
    ["vi", "Tìm theo tên, mã nhân viên hoặc email"],
    ["zh-TW", "依員工姓名、編號或電子郵件搜尋"],
  ]) {
    await page.evaluate((value) => {
      localStorage.setItem("lets-learn-admin-locale", value);
      window.dispatchEvent(new Event("lets-learn-locale-change"));
    }, locale);
    await expect(search).toHaveAttribute("placeholder", placeholder);
  }
});
