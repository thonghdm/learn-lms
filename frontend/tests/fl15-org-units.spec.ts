import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const unitsTree = [
  {
    id: "unit-hq",
    code: "HQ",
    nameI18n: { en: "Headquarters", vi: "Trụ sở chính", "zh-TW": "總部" },
    type: "DEPARTMENT",
    parentId: null,
    address: null,
    phone: null,
    active: true,
    sortOrder: 0,
    managerUserId: null,
    manager: null,
    memberCount: 1,
    children: [
      {
        id: "unit-sales",
        code: "SALES",
        nameI18n: { en: "Sales Team", vi: "Phòng Kinh doanh", "zh-TW": "業務部" },
        type: "BRANCH",
        parentId: "unit-hq",
        address: null,
        phone: null,
        active: true,
        sortOrder: 1,
        managerUserId: null,
        manager: null,
        memberCount: 1,
        children: [],
      },
    ],
  },
];

function makeOrgUnitsResponse(tree = unitsTree) {
  const flat = tree.flatMap((u) => [u, ...(u.children ?? [])]);
  return {
    tree,
    items: flat,
    pagination: { page: 1, pageSize: 100, total: flat.length, totalPages: 1 },
  };
}

test.describe("FL-15 OrgUnits & Transfer UI", () => {
  test("supports tree search, member expansion, transfer validation, duplicate-submit guard, timeout recovery, and mobile layout", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() =>
      localStorage.setItem("lets-learn-admin-locale", "en"),
    );

    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "admin-1",
            name: "Admin",
            role: "admin",
            isSystemAdmin: true,
            canAccessConsole: true,
          },
          accessToken: "token-admin",
          expires: "2099-01-01T00:00:00Z",
        },
      }),
    );

    await page.route("**/api/bff/site-settings/public", (route) =>
      route.fulfill({ json: { mbtiEnabled: true } }),
    );
    await page.route("**/api/bff/admin/roles**", (route) =>
      route.fulfill({ json: { items: [], modules: {} } }),
    );
    await page.route("**/api/bff/team-center/scope", (route) =>
      route.fulfill({
        json: {
          hasAccess: false,
          canAccessConsole: true,
          hasDashboardAccess: false,
          hasAttendanceAccess: false,
          hasCertificatesAccess: false,
          proctoredSessionCount: 0,
          managedRootUnits: [],
          managedUnitIds: [],
          totalUnits: 0,
          totalEmployees: 0,
        },
      }),
    );

    await page.route("**/api/bff/admin/org-units?**", async (route) => {
      const url = new URL(route.request().url());
      const search = url.searchParams.get("search") ?? "";
      if (search === "HQ") {
        await new Promise((r) => setTimeout(r, 250));
        return route.fulfill({ json: makeOrgUnitsResponse([unitsTree[0]]) });
      }
      if (search === "SALES") {
        return route.fulfill({
          json: makeOrgUnitsResponse([
            {
              ...unitsTree[0],
              children: unitsTree[0].children,
            },
          ]),
        });
      }
      return route.fulfill({ json: makeOrgUnitsResponse() });
    });

    await page.route("**/api/bff/admin/org-units/*/members**", async (route) => {
      const url = route.request().url();
      const isSales = url.includes("unit-sales");
      return route.fulfill({
        json: {
          orgUnitId: isSales ? "unit-sales" : "unit-hq",
          mbtiEnabled: true,
          mbtiSummary: { introvert: 1, extrovert: 0, unassessed: 0 },
          members: [
            {
              id: isSales ? "emp-sales" : "emp-hq",
              username: isSales ? "sales1" : "hq1",
              firstName: isSales ? "Bob" : "Alice",
              lastName: "Tester",
              employeeCode: isSales ? "EMP-2" : "EMP-1",
              jobTitle: "Specialist",
              mbtiType: "INTJ",
              active: true,
              activeTransfer: null,
              scheduledTransfer: null,
            },
          ],
        },
      });
    });

    let transferPosts = 0;
    let simulateTimeout = true;
    await page.route("**/api/bff/admin/org-units/transfers", async (route) => {
      transferPosts++;
      if (simulateTimeout) {
        await new Promise((r) => setTimeout(r, 150));
        return route.abort("timedout");
      }
      await new Promise((r) => setTimeout(r, 150));
      return route.fulfill({
        status: 201,
        json: { id: "tr-1", status: "SCHEDULED" },
      });
    });

    await page.goto(`${origin}/admin/org-units`, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("Headquarters").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Sales Team")).toBeVisible();

    const searchInput = page.getByRole("textbox").first();
    await searchInput.fill("HQ");
    await searchInput.fill("SALES");
    await expect(page.getByText("Sales Team")).toBeVisible();
    await searchInput.fill("");

    await page.getByRole("button", { name: /Headquarters/i }).first().click();
    await expect(page.getByText("Alice Tester")).toBeVisible();

    await page.getByRole("button", { name: /Transfer/i }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.getByRole("combobox").click();
    await page.getByRole("option", { name: /Sales Team/i }).click();

    const confirmBtn = page.getByRole("button", { name: /Confirm/i });
    await confirmBtn.click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 10_000 });
    expect(transferPosts).toBe(1);

    simulateTimeout = false;
    await confirmBtn.evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await expect(page.getByRole("dialog")).toBeHidden({ timeout: 10_000 });
    expect(transferPosts).toBe(2);

    await page.setViewportSize({ width: 375, height: 812 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(overflow).toBe(false);
  });
});
