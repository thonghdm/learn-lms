import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const baseRule = {
  id: "rule-1",
  courseId: "course-1",
  programId: null,
  targetType: "GROUP" as const,
  policy: "AUTO_ENROLL" as const,
  course: { id: "course-1", title: "Workplace Safety 101", code: "WS-101" },
  program: null,
  targets: {
    orgUnits: [
      {
        id: "unit-1",
        nameI18n: { en: "Operations", vi: "Vận hành", "zh-TW": "營運部" },
      },
    ],
    roles: [],
    users: [],
  },
  matchedUserCount: 12,
  dueAt: "2027-06-01T10:00:00.000Z",
  note: "Initial note",
  revision: 1,
};

test.describe("FL-17 V2 Release 1 — Assignment Metadata Editing UI (Mocked BFF)", () => {
  test("edits note & dueAt, blocks forbidden fields, handles 409 conflict without losing draft, and checks locales/viewports", async ({
    page,
  }) => {
    let currentRule = { ...baseRule };
    const patchPayloads: Record<string, unknown>[] = [];
    let return409 = false;

    await page.addInitScript(() => {
      localStorage.setItem("lets-learn-admin-locale", "en");
    });

    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "admin-1",
            name: "Admin User",
            email: "admin@test.invalid",
            role: "admin",
            isSystemAdmin: true,
          },
          expires: "2099-01-01T00:00:00.000Z",
        },
      }),
    );

    await page.route("**/api/bff/admin/overview/capabilities*", (route) =>
      route.fulfill({
        json: {
          canAccessConsole: true,
          isSystemAdmin: true,
          modules: {
            course: { view: true, create: true, update: true, delete: true },
            course_assignment: {
              view: true,
              create: true,
              update: true,
              delete: true,
            },
          },
        },
      }),
    );

    await page.route("**/api/bff/admin/courses*", (route) =>
      route.fulfill({
        json: {
          items: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
          counts: { DRAFT: 0, PUBLISHED: 0, ARCHIVED: 0, total: 0 },
          capabilities: { view: true, create: true, update: true, delete: true },
        },
      }),
    );

    await page.route("**/api/bff/admin/course-assignments/options*", (route) =>
      route.fulfill({
        json: { orgUnits: [], roles: [], users: [], courses: [] },
      }),
    );

    await page.route("**/api/bff/admin/org-units*", (route) =>
      route.fulfill({
        json: { tree: [], items: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 } },
      }),
    );

    await page.route("**/api/bff/admin/roles*", (route) =>
      route.fulfill({
        json: { items: [] },
      }),
    );

    await page.route("**/api/bff/admin/users?paginated=true*", (route) =>
      route.fulfill({
        json: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
      }),
    );

    await page.route("**/api/bff/admin/course-assignments?*", (route) =>
      route.fulfill({
        json: {
          items: [currentRule],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          capabilities: { view: true, create: true, update: true, delete: true },
        },
      }),
    );

    await page.route("**/api/bff/admin/course-assignments/rule-1", async (route) => {
      if (route.request().method() !== "PATCH") {
        return route.continue();
      }
      const body = JSON.parse(route.request().postData() ?? "{}");
      patchPayloads.push(body);
      if (return409) {
        return409 = false;
        currentRule = { ...currentRule, revision: 2 };
        return route.fulfill({
          status: 409,
          json: {
            code: "ASSIGNMENT_REVISION_CONFLICT",
            message: "Assignment rule was modified by another administrator.",
          },
        });
      }
      if (body.dueAt) {
        return route.fulfill({ status: 422, json: { message: "ASSIGNMENT_DEADLINE_LIMIT" } });
      }
      currentRule = {
        ...currentRule,
        note: body.note ?? null,
        dueAt: currentRule.dueAt,
        revision: currentRule.revision + 1,
      };
      return route.fulfill({ json: currentRule });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/admin/courses?tab=assignments`, {
      waitUntil: "networkidle",
    });

    await page.getByRole("tab", { name: "Course assignments" }).click();
    await page.getByRole("tab", { name: /Assigned list/i }).click();
    await expect(page.getByText("Workplace Safety 101")).toBeVisible();

    await page.getByRole("button", { name: "Edit" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("Workplace Safety 101")).toBeVisible();

    const dateInput = dialog.locator('input[type="datetime-local"]');
    const originalDate = await dateInput.inputValue();
    await dialog.locator('input[type="datetime-local"]').fill("2027-06-02T10:00");
    return409 = true;
    await dialog.getByLabel("Note").fill("Updated draft note");
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect(dialog.getByRole("alert")).toContainText("modified");
    await expect(dialog.getByLabel("Note")).toHaveValue("Updated draft note");

    await dialog.getByRole("button", { name: "Reload latest" }).click();
    await dialog.getByRole("button", { name: "Save changes" }).click();

    await expect(dialog.getByRole("alert")).toContainText("500");
    await dateInput.fill(originalDate);
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();
    expect(patchPayloads).toHaveLength(3);
    expect(patchPayloads[2]).toEqual({ expectedRevision: 2, note: "Updated draft note" });
    expect(patchPayloads[0].dueAt).toBeTruthy();
    expect(patchPayloads[1]).toMatchObject({
      expectedRevision: 2,
      note: "Updated draft note",
    });
    expect(patchPayloads[1]).not.toHaveProperty("courseId");
    expect(patchPayloads[1]).not.toHaveProperty("policy");
    expect(patchPayloads[1]).not.toHaveProperty("targetType");

    for (const width of [320, 390, 767, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }
  });

  test("renders en, vi and zh-TW in both themes without horizontal overflow", async ({
    page,
  }) => {
    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: {
            id: "admin-1",
            name: "Admin User",
            email: "admin@test.invalid",
            role: "admin",
            isSystemAdmin: true,
          },
          expires: "2099-01-01T00:00:00.000Z",
        },
      }),
    );
    await page.route("**/api/bff/admin/overview/capabilities*", (route) =>
      route.fulfill({
        json: {
          canAccessConsole: true,
          isSystemAdmin: true,
          modules: {
            course: { view: true, create: true, update: true, delete: true },
            course_assignment: {
              view: true,
              create: true,
              update: true,
              delete: true,
            },
          },
        },
      }),
    );
    await page.route("**/api/bff/admin/courses*", (route) =>
      route.fulfill({
        json: {
          items: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
          counts: { DRAFT: 0, PUBLISHED: 0, ARCHIVED: 0, total: 0 },
          capabilities: { view: true, create: true, update: true, delete: true },
        },
      }),
    );
    await page.route("**/api/bff/admin/course-assignments/options*", (route) =>
      route.fulfill({
        json: { orgUnits: [], roles: [], users: [], courses: [] },
      }),
    );

    await page.route("**/api/bff/admin/org-units*", (route) =>
      route.fulfill({
        json: { tree: [], items: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 } },
      }),
    );

    await page.route("**/api/bff/admin/roles*", (route) =>
      route.fulfill({
        json: { items: [] },
      }),
    );

    await page.route("**/api/bff/admin/users?paginated=true*", (route) =>
      route.fulfill({
        json: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } },
      }),
    );
    await page.route("**/api/bff/admin/course-assignments?*", (route) =>
      route.fulfill({
        json: {
          items: [baseRule],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
          capabilities: { view: true, create: true, update: true, delete: true },
        },
      }),
    );

    for (const [locale, expectedTitle, expectedSave] of [
      ["en", "Edit assignment", "Save changes"],
      ["vi", "Chỉnh sửa phân công", "Lưu thay đổi"],
      ["zh-TW", "編輯指派規則", "儲存變更"],
    ] as const) {
      await page.addInitScript((loc) => {
        localStorage.setItem("lets-learn-admin-locale", loc);
      }, locale);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${origin}/admin/courses?tab=assignments`, {
        waitUntil: "networkidle",
      });
      await page
        .getByRole("tab", { name: /Course assignments|Phân công|課程指派/i })
        .first()
        .click();
      await page
        .getByRole("tab", { name: /Assigned list|Danh sách đã phân công|已指派/i })
        .first()
        .click();
      await page.getByRole("button", { name: /Chỉnh sửa|編輯|^Edit$/ }).first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByText(expectedTitle)).toBeVisible();
      await expect(
        dialog.getByRole("button", { name: expectedSave }),
      ).toBeVisible();

      for (const dark of [false, true]) {
        await page.evaluate((value) => document.documentElement.classList.toggle("dark", value), dark);
        for (const width of [320, 390, 767, 768, 1440]) {
          await page.setViewportSize({ width, height: 800 });
          const overflow = await page.evaluate(
            () =>
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth,
          );
          expect(overflow).toBe(false);
        }
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });
});
