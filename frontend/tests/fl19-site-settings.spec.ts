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

async function mockCommonSession(
  page: Page,
  role: "admin" | "student" = "admin",
  userId = "user-1",
) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: {
          id: userId,
          name: "Test User",
          role,
        },
        accessToken: `token-${userId}`,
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

test("FL-19 read-only admin cannot edit or save site settings", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await mockCommonSession(page, "student", "readonly-admin");

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: BASE_PUBLIC_SETTINGS }),
  );
  await page.route("**/api/bff/admin/settings", (route) =>
    route.fulfill({
      json: {
        id: "default",
        ...BASE_PUBLIC_SETTINGS,
        autoIssueCertificates: true,
        updatedAt: "2026-12-15T10:00:00.000Z",
        capabilities: { update: false },
      },
    }),
  );

  await page.goto(`${origin}/admin/settings`);
  await expect(
    page.getByText("You have view-only access to site settings. Editing controls are disabled."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Save Settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset Defaults" })).toHaveCount(0);
  await expect(page.locator("#settings-site-name")).toBeDisabled();
});

test("FL-19 admin save, 409 conflict preservation, network ambiguous error, and reset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await mockCommonSession(page, "admin", "sys-admin");

  let current = {
    id: "default",
    ...BASE_PUBLIC_SETTINGS,
    autoIssueCertificates: false,
    updatedAt: "2026-12-15T10:00:00.000Z",
    capabilities: { update: true },
  };
  let patchMode: "conflict" | "abort" | "ok" = "conflict";
  const patchBodies: Record<string, unknown>[] = [];

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: current }),
  );
  await page.route("**/api/bff/admin/settings/reset-defaults", async (route) => {
    current = {
      ...current,
      ...BASE_PUBLIC_SETTINGS,
      autoIssueCertificates: false,
      updatedAt: "2026-12-15T10:10:00.000Z",
    };
    await route.fulfill({ json: current });
  });
  await page.route("**/api/bff/admin/settings", async (route) => {
    const req = route.request();
    if (req.method() === "GET") {
      await route.fulfill({ json: current });
      return;
    }
    if (req.method() === "PATCH") {
      const body = JSON.parse(req.postData() ?? "{}") as Record<string, unknown>;
      patchBodies.push(body);
      if (patchMode === "conflict") {
        await route.fulfill({
          status: 409,
          json: { code: "SITE_SETTINGS_CONFLICT", message: "Conflict" },
        });
        return;
      }
      if (patchMode === "abort") {
        await route.abort("failed");
        return;
      }
      current = {
        ...current,
        ...body,
        updatedAt: "2026-12-15T10:05:00.000Z",
      };
      await route.fulfill({ json: current });
    }
  });

  await page.goto(`${origin}/admin/settings`);
  const nameInput = page.locator("#settings-site-name");
  await expect(nameInput).toHaveValue("Let's Learn LMS");
  await nameInput.fill("Academy Alpha");

  await page.getByRole("button", { name: "Save Settings" }).click();
  await expect(
    page
      .locator("#main-content")
      .getByText("Site settings were updated in another session. Reload before saving."),
  ).toBeVisible();
  await expect(nameInput).toHaveValue("Academy Alpha");
  expect(patchBodies[0]?.expectedUpdatedAt).toBe("2026-12-15T10:00:00.000Z");

  patchMode = "abort";
  await page.getByRole("button", { name: "Save Settings" }).click();
  await expect(nameInput).toHaveValue("Academy Alpha");

  patchMode = "ok";
  await page.getByRole("button", { name: "Save Settings" }).click();
  await expect(page.getByRole("button", { name: "Save Settings" })).toBeDisabled();

  await page.getByRole("button", { name: "Reset Defaults" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Reset Defaults" })
    .click();
  await expect(nameInput).toHaveValue("Let's Learn LMS");
});

test("FL-19 preserves valid settings on fetch failure and syncs across tabs", async ({
  context,
}) => {
  const page1 = await context.newPage();
  const page2 = await context.newPage();
  await page1.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await page2.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));

  await mockCommonSession(page1, "admin", "sys-admin");
  await mockCommonSession(page2, "student", "learner-1");

  let publicPayload: Record<string, unknown> = {
    ...BASE_PUBLIC_SETTINGS,
    siteName: "Initial Brand",
  };
  let failPublic = false;

  for (const p of [page1, page2]) {
    await p.route("**/api/bff/site-settings/public", async (route) => {
      if (failPublic) {
        await route.fulfill({ status: 503, json: { message: "Unavailable" } });
        return;
      }
      await route.fulfill({ json: publicPayload });
    });
  }

  await page1.route("**/api/bff/admin/settings", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        json: {
          id: "default",
          ...publicPayload,
          autoIssueCertificates: true,
          updatedAt: "2026-12-15T10:00:00.000Z",
          capabilities: { update: true },
        },
      });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? "{}");
    publicPayload = { ...publicPayload, ...body };
    await route.fulfill({
      json: {
        id: "default",
        ...publicPayload,
        autoIssueCertificates: true,
        updatedAt: "2026-12-15T10:02:00.000Z",
      },
    });
  });

  await page2.route("**/api/bff/learner/catalog**", (route) =>
    route.fulfill({
      json: {
        kind: "course",
        items: [],
        pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1 },
        counts: { ALL: 0, coursesTotal: 0, programsTotal: 0 },
      },
    }),
  );

  await page2.goto(`${origin}/about`);
  await expect(page2.getByText("Initial Brand").first()).toBeVisible();

  await page1.goto(`${origin}/admin/settings`);
  await page1.locator("#settings-site-name").fill("Synced Brand");
  await page1.getByRole("button", { name: "Save Settings" }).click();

  await expect(page2.getByText("Synced Brand").first()).toBeVisible();
  failPublic = true;
  await page2.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page2.getByText("Synced Brand").first()).toBeVisible();
});

test("FL-19 syncs across tabs via storage fallback when BroadcastChannel is unavailable", async ({
  context,
}) => {
  const page1 = await context.newPage();
  const page2 = await context.newPage();
  for (const p of [page1, page2]) {
    await p.addInitScript(() => {
      localStorage.setItem("lets-learn-admin-locale", "en");
      delete (window as unknown as { BroadcastChannel?: unknown }).BroadcastChannel;
    });
  }

  await mockCommonSession(page1, "admin", "sys-admin");
  await mockCommonSession(page2, "student", "learner-1");

  let publicPayload: Record<string, unknown> = {
    ...BASE_PUBLIC_SETTINGS,
    siteName: "Storage Initial",
  };

  for (const p of [page1, page2]) {
    await p.route("**/api/bff/site-settings/public", (route) =>
      route.fulfill({ json: publicPayload }),
    );
  }
  await page1.route("**/api/bff/admin/settings", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        json: {
          id: "default",
          ...publicPayload,
          autoIssueCertificates: true,
          updatedAt: "2026-12-15T10:00:00.000Z",
          capabilities: { update: true },
        },
      });
      return;
    }
    const body = JSON.parse(route.request().postData() ?? "{}");
    publicPayload = { ...publicPayload, ...body };
    await route.fulfill({
      json: {
        id: "default",
        ...publicPayload,
        autoIssueCertificates: true,
        updatedAt: "2026-12-15T10:02:00.000Z",
      },
    });
  });

  await page2.goto(`${origin}/about`);
  await expect(page2.getByText("Storage Initial").first()).toBeVisible();

  await page1.goto(`${origin}/admin/settings`);
  await page1.locator("#settings-site-name").fill("Storage Synced");
  await page1.getByRole("button", { name: "Save Settings" }).click();

  await expect(page2.getByText("Storage Synced").first()).toBeVisible();
});

test("FL-19 My Courses respects myCoursesDefaultTab on desktop and mobile", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await mockCommonSession(page, "student", "learner-1");

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({
      json: { ...BASE_PUBLIC_SETTINGS, myCoursesDefaultTab: "PROGRAMS" },
    }),
  );

  const requestedKinds: string[] = [];
  await page.route("**/api/bff/learner/my-courses**", (route) => {
    const url = new URL(route.request().url());
    const kind = url.searchParams.get("kind") ?? "course";
    requestedKinds.push(kind);
    route.fulfill({
      json: {
        kind,
        items: [],
        pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1 },
        counts: {
          ALL: 0,
          IN_PROGRESS: 0,
          COMPLETED: 0,
          NOT_STARTED: 0,
          coursesTotal: 1,
          programsTotal: 2,
        },
      },
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${origin}/dashboard/courses`);
  await expect(page.getByRole("button", { name: /Programs/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(() => requestedKinds[0]).toBe("program");

  await page.getByRole("button", { name: /Courses/i }).click();
  await expect(page.getByRole("button", { name: /Courses/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.evaluate(() => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "lets-learn-site-settings-sync",
        newValue: JSON.stringify({
          id: "bg-sync-1",
          senderId: "other-tab",
          ts: Date.now(),
          settings: { myCoursesDefaultTab: "PROGRAMS" },
        }),
      }),
    );
  });
  await expect(page.getByRole("button", { name: /Courses/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dashboard/courses`);
  await expect(page.getByRole("button", { name: /Programs/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.unroute("**/api/bff/site-settings/public");
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ status: 503, json: { message: "Unavailable" } }),
  );
  await page.goto(`${origin}/dashboard/courses`);
  await expect(page.getByRole("button", { name: /Programs/i })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("FL-19 watermark hides broken image and B-018/B-019 locale & dynamic title work", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await mockCommonSession(page, "student", "learner-1");

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({
      json: {
        ...BASE_PUBLIC_SETTINGS,
        siteName: "Global Academy",
        watermarkEnabled: true,
        watermarkStyle: "CENTER",
        watermarkFields: ["employeeCode", "fullName", "image"],
        watermarkCustomText: "Confidential",
        watermarkImageUrl: "/images/missing-watermark.png",
      },
    }),
  );
  await page.route("**/images/missing-watermark.png", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("**/api/bff/users/profile", (route) =>
    route.fulfill({
      json: {
        id: "learner-1",
        username: "alice",
        firstName: "Alice",
        lastName: "Tran",
        employeeCode: "EMP-99",
      },
    }),
  );
  await page.route("**/api/bff/enrollments/c-1/status", (route) =>
    route.fulfill({ json: { isEnrolled: true, status: "ACTIVE" } }),
  );
  await page.route("**/api/bff/courses/c-1", (route) =>
    route.fulfill({
      json: {
        id: "c-1",
        title: "Security Basics",
        description: "Course desc",
        certificationEnabled: false,
        lessons: [
          {
            id: "l-1",
            title: "Lesson 1",
            content: "<p>Protected lesson content</p>",
            order: 1,
            locked: false,
          },
        ],
      },
    }),
  );
  await page.route("**/api/bff/progress/video/c-1", (route) =>
    route.fulfill({
      json: {
        overallProgress: 0,
        lessons: [{ id: "l-1", completed: false, watchTime: 0 }],
      },
    }),
  );
  await page.route("**/api/bff/courses/c-1/homework", (route) =>
    route.fulfill({ json: { homeworkEnabled: false, items: [] } }),
  );
  await page.route("**/api/bff/learner/courses/c-1/review", (route) =>
    route.fulfill({ json: null }),
  );
  await page.route("**/api/bff/learner/courses/c-1/survey", (route) =>
    route.fulfill({ json: null }),
  );

  await page.goto(`${origin}/courses/c-1/lessons/l-1`);
  await expect(page.getByText(/EMP-99 · Alice Tran · Confidential/)).toBeVisible();
  await expect(page.locator('img[src="/images/missing-watermark.png"]')).toHaveCount(0);

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await page.evaluate(() => {
    localStorage.setItem("lets-learn-admin-locale", "zh-TW");
    window.dispatchEvent(new Event("lets-learn-locale-change"));
  });
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");

  await page.evaluate(() => {
    localStorage.setItem("lets-learn-admin-locale", "vi");
    window.dispatchEvent(new Event("lets-learn-locale-change"));
  });
  await expect(page.locator("html")).toHaveAttribute("lang", "vi");
  await expect(page).toHaveTitle(/Global Academy/);
});

test("FL-19 broken IMAGE-only watermark hides cleanly without crashing lesson player", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => localStorage.setItem("lets-learn-admin-locale", "en"));
  await mockCommonSession(page, "student", "learner-1");

  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({
      json: {
        ...BASE_PUBLIC_SETTINGS,
        watermarkEnabled: true,
        watermarkStyle: "IMAGE",
        watermarkFields: ["image"],
        watermarkCustomText: null,
        watermarkImageUrl: "/images/broken-only.png",
      },
    }),
  );
  await page.route("**/images/broken-only.png", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("**/api/bff/users/profile", (route) =>
    route.fulfill({
      json: {
        id: "learner-1",
        username: "alice",
        firstName: "Alice",
        lastName: "Tran",
        employeeCode: "EMP-99",
      },
    }),
  );
  await page.route("**/api/bff/enrollments/c-1/status", (route) =>
    route.fulfill({ json: { isEnrolled: true, status: "ACTIVE" } }),
  );
  await page.route("**/api/bff/courses/c-1", (route) =>
    route.fulfill({
      json: {
        id: "c-1",
        title: "Security Basics",
        description: "Course desc",
        certificationEnabled: false,
        lessons: [
          {
            id: "l-1",
            title: "Lesson 1",
            content: "<p>Protected lesson content</p>",
            order: 1,
            locked: false,
          },
        ],
      },
    }),
  );
  await page.route("**/api/bff/progress/video/c-1", (route) =>
    route.fulfill({
      json: {
        overallProgress: 0,
        lessons: [{ id: "l-1", completed: false, watchTime: 0 }],
      },
    }),
  );
  await page.route("**/api/bff/courses/c-1/homework", (route) =>
    route.fulfill({ json: { homeworkEnabled: false, items: [] } }),
  );
  await page.route("**/api/bff/learner/courses/c-1/review", (route) =>
    route.fulfill({ json: null }),
  );
  await page.route("**/api/bff/learner/courses/c-1/survey", (route) =>
    route.fulfill({ json: null }),
  );

  await page.goto(`${origin}/courses/c-1/lessons/l-1`);
  await expect(page.getByText("Protected lesson content")).toBeVisible();
  await expect(page.locator('img[src="/images/broken-only.png"]')).toHaveCount(0);
});

test("V19-03 B-027 legacy lesson create and edit preserve UUID courseId, content field, and localization", async ({
  page,
}) => {
  await mockCommonSession(page, "admin", "admin-b027");
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: BASE_PUBLIC_SETTINGS }),
  );

  const courseUuid = "11111111-2222-4333-8444-555555555555";
  const lessonUuid = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const lessonsState: Array<{
    id: string;
    title: string;
    content: string | null;
    courseId: string;
    videoUrl: string | null;
    course: { id: string; title: string };
    createdAt: string;
  }> = [];
  let createdPayload: Record<string, unknown> | null = null;
  let updatedPayload: Record<string, unknown> | null = null;

  await page.route("**/api/bff/admin/courses", (route) =>
    route.fulfill({
      json: [{ id: courseUuid, title: "UUID Safety Course" }],
    }),
  );
  await page.route("**/api/bff/admin/lessons", async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      await route.fulfill({ json: lessonsState });
      return;
    }
    if (method === "POST") {
      createdPayload = route.request().postDataJSON() as Record<string, unknown>;
      const created = {
        id: lessonUuid,
        title: String(createdPayload.title),
        content: String(createdPayload.description),
        courseId: String(createdPayload.courseId),
        videoUrl: (createdPayload.videoUrl as string | undefined) ?? null,
        course: { id: courseUuid, title: "UUID Safety Course" },
        createdAt: "2026-12-15T10:00:00.000Z",
      };
      lessonsState.push(created);
      await route.fulfill({ status: 201, json: created });
      return;
    }
    await route.fallback();
  });
  await page.route(`**/api/bff/admin/lessons/${lessonUuid}`, async (route) => {
    if (route.request().method() === "PATCH") {
      updatedPayload = route.request().postDataJSON() as Record<string, unknown>;
      lessonsState[0] = {
        ...lessonsState[0],
        title: String(updatedPayload.title),
        content: String(updatedPayload.content),
        videoUrl: (updatedPayload.videoUrl as string | null) ?? null,
      };
      await route.fulfill({ status: 200, json: lessonsState[0] });
      return;
    }
    await route.fallback();
  });

  await page.goto(`${origin}/admin/lessons`);
  await page.getByRole("button", { name: "Add lesson" }).first().click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Add lesson").first()).toBeVisible();
  await dialog.getByLabel("Title").fill("UUID Lesson 1");
  await dialog.getByLabel("Description").fill("Initial UUID content");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "UUID Safety Course" }).click();
  await dialog.getByRole("button", { name: "Add lesson" }).click();

  await expect.poll(() => createdPayload).not.toBeNull();
  expect(createdPayload).toMatchObject({
    title: "UUID Lesson 1",
    description: "Initial UUID content",
    courseId: courseUuid,
  });
  expect(
    typeof (createdPayload as { courseId?: unknown } | null)?.courseId,
  ).toBe("string");

  await expect(page.getByText("UUID Lesson 1", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit UUID Lesson 1" }).click();

  const editDialog = page.getByRole("dialog");
  await expect(editDialog.getByText("Edit lesson")).toBeVisible();
  await expect(editDialog.getByLabel("Description")).toHaveValue(
    "Initial UUID content",
  );
  await editDialog.getByLabel("Title").fill("UUID Lesson 1 Edited");
  await editDialog.getByLabel("Description").fill("Updated content field");
  await editDialog.getByRole("button", { name: "Save" }).click();

  await expect.poll(() => updatedPayload).not.toBeNull();
  expect(updatedPayload).toEqual({
    title: "UUID Lesson 1 Edited",
    content: "Updated content field",
    videoUrl: null,
  });
  await expect(page.getByText("UUID Lesson 1 Edited", { exact: true })).toBeVisible();
  await expect(page.getByText("Updated content field")).toBeVisible();
});
