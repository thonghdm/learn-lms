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
  myCoursesDefaultTab: "PROGRAMS",
  videoIdleTimeoutSeconds: 900,
  watermarkEnabled: false,
  watermarkStyle: "DIAGONAL_TILE",
  watermarkOpacity: "MEDIUM",
  watermarkFields: ["employeeCode", "fullName", "viewDate"],
  watermarkCustomText: null,
  watermarkImageUrl: null,
};

async function mockAdminSession(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem("lets-learn-admin-locale", "en");
  });
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "admin-1", name: "System Admin", role: "admin" },
        accessToken: "token-admin-1",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/team-center/nav-scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: false,
        hasDashboardAccess: false,
        hasCertificatesAccess: false,
        hasAttendanceAccess: false,
        canAccessConsole: true,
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
  await page.route("**/api/bff/settings/public", (route) =>
    route.fulfill({ json: BASE_PUBLIC_SETTINGS }),
  );
}

test.describe("Gate 1 — Browser Verification of Roles, Signup, Organizations, and LeaveDate", () => {
  test("blocks public signup and legacy /organizations routes in browser", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({ json: {} }),
    );
    await page.route("**/api/bff/settings/public", (route) =>
      route.fulfill({ json: BASE_PUBLIC_SETTINGS }),
    );

    await page.goto(`${origin}/auth/signup`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/hr|disabled|administrator/i).first()).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    await page.goto(`${origin}/organizations`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/disabled|academic/i).first()).toBeVisible();
  });

  test("creates a store manager role with enrollment_management (not course_assignment) and preserves leaveDate in Asia/Ho_Chi_Minh", async ({
    page,
  }) => {
    await mockAdminSession(page);

    const modules = {
      employee: ["view", "create", "update", "delete"],
      org_unit: ["view", "create", "update", "delete"],
      role: ["view", "create", "update", "delete"],
      course: ["view", "create", "update", "delete"],
      course_assignment: ["view", "create", "update", "delete"],
      enrollment_management: ["view", "create", "update", "delete"],
      course_homework: ["view", "update", "review", "delete"],
      quiz: ["view", "create", "update", "delete"],
      quiz_assignment: ["view", "create", "delete"],
      tag: ["view", "create", "update", "delete"],
      media: ["view", "create", "update", "delete"],
      site_settings: ["view", "update"],
      notification_settings: ["view", "update"],
      audit_log: ["view"],
      email_log: ["view"],
      certificate: ["view", "create", "delete"],
      announcement: ["view", "create", "update", "delete"],
      dashboard: ["view"],
      personality_question: ["view", "create", "update"],
      personality_assessment: ["view", "create", "update", "publish"],
      personality_report: ["view"],
      personality_settings: ["view", "update"],
    };

    let createdRolePayload: Record<string, unknown> | null = null;
    await page.route("**/api/bff/admin/roles**", async (route) => {
      const req = route.request();
      if (req.method() === "POST") {
        createdRolePayload = req.postDataJSON() as Record<string, unknown>;
        return route.fulfill({
          status: 201,
          json: {
            id: "role-new-1",
            ...createdRolePayload,
            isSystemAdmin: false,
            isDefault: false,
            userCount: 0,
            createdAt: "2026-12-17T00:00:00.000Z",
            updatedAt: "2026-12-17T00:00:00.000Z",
          },
        });
      }
      return route.fulfill({
        json: {
          items: [
            {
              id: "role-sys",
              code: "system_admin",
              nameI18n: { en: "System Admin", vi: "Quản trị viên", "zh-TW": "系統管理員" },
              level: 1,
              isSystemAdmin: true,
              isDefault: false,
              permissions: {},
              userCount: 1,
              createdAt: "2026-12-07T00:00:00.000Z",
              updatedAt: "2026-12-07T00:00:00.000Z",
            },
          ],
          modules,
        },
      });
    });

    await page.goto(`${origin}/admin/roles`, { waitUntil: "domcontentloaded" });
    await page.locator('a[href="/admin/roles/new"]').click();
    await page.locator('input').first().fill("Store Lead");
    await page.getByRole("button", { name: /store manager/i }).click();
    await page.locator('button[type="submit"]').click();

    await expect.poll(() => createdRolePayload).not.toBeNull();
    const perms = ((createdRolePayload as Record<string, unknown> | null)
      ?.permissions ?? {}) as Record<string, Record<string, boolean>>;
    expect(perms.enrollment_management).toEqual({
      view: true,
      create: true,
      update: true,
    });
    expect(perms.course_assignment).toBeUndefined();

    await page.route("**/api/bff/admin/org-units**", (route) =>
      route.fulfill({ json: { items: [] } }),
    );
    await page.route("**/api/bff/admin/users/user-legacy-1**", (route) =>
      route.fulfill({
        json: {
          id: "user-legacy-1",
          username: "legacy.emp",
          email: "legacy@example.com",
          firstName: "Legacy",
          lastName: "User",
          employeeCode: "EMP-001",
          jobTitle: "Staff",
          phone: "",
          orgUnitId: null,
          hireDate: null,
          birthDate: null,
          leaveDate: "2026-12-19T17:00:00.000Z",
          contentLanguage: "ALL",
          mbtiType: "",
          roles: [],
          canAccessConsole: false,
          active: true,
          notes: "",
        },
      }),
    );

    await page.goto(`${origin}/admin/users/user-legacy-1`, {
      waitUntil: "domcontentloaded",
    });
    const leaveInput = page.locator('input[type="date"]').nth(2);
    await expect(leaveInput).toHaveValue("2026-12-20");
  });
});
