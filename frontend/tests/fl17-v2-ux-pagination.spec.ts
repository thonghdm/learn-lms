import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const baseRule = {
  id: "rule-1",
  courseId: "course-1",
  programId: null,
  targetType: "GROUP" as const,
  policy: "AUTO_ENROLL" as const,
  course: { id: "course-1", title: "Data Analysis Essentials", code: "DA-101" },
  program: null,
  targets: {
    orgUnits: [
      {
        id: "unit-1",
        nameI18n: { en: "Marketing", vi: "Marketing", "zh-TW": "行銷部" },
      },
    ],
    roles: [],
    users: [],
  },
  matchedUserCount: 2,
  dueAt: "2026-12-26T09:32:00.000Z",
  note: "",
  revision: 1,
};

function makeSevenItemPreview() {
  return {
    previewId: "prev-7",
    ruleId: "rule-1",
    actionType: "EDIT" as const,
    ruleRevision: 1,
    previewHash: "hash-7",
    proposedPayloadHash: "payload-7",
    proposedPayload: { action: "EDIT" },
    summary: {
      ruleId: "rule-1",
      ruleRevision: 1,
      actionType: "EDIT" as const,
      targetContentType: "COURSE" as const,
      targetContentId: "course-1",
      targetContentTitle: "Data Analysis Essentials",
      audience: {
        currentEligibleUsers: 2,
        proposedEligibleUsers: 7,
        addedUsers: 5,
        removedUsers: 0,
        unchangedUsers: 2,
      },
      courses: {
        totalCoveredCourses: 1,
        publishedCourses: 1,
        draftCourses: 0,
        archivedCourses: 0,
        addedCourseIds: [],
        removedCourseIds: [],
      },
      pairs: {
        totalAffectedPairs: 7,
        uniqueAffectedEmployees: 7,
        existingActiveEnrollments: 2,
        potentialNewGrants: 5,
        potentiallyRevocable: 0,
        protectedByOtherValidSource: 0,
        protectedByLegacyUnknown: 0,
        protectedByLearning: 0,
        excludedAdminManual: 0,
        effectiveDeadlineChanges: 2,
        affectedPendingRequests: 0,
        unchangedPairs: 0,
      },
      protectionBreakdown: {
        COMPLETED_OR_CERTIFIED: 0,
        OFFLINE_ACTIVE_OR_ATTENDED: 0,
        OFFLINE_REGISTERED_SEAT: 0,
        ACTIVE_ASSESSMENT_TIMER: 0,
        ASSESSMENT_ATTEMPT: 0,
        HOMEWORK_SUBMISSION: 0,
        IN_PROGRESS_LEARNING: 0,
        OTHER_ACTIVE_SOURCE: 0,
        LEGACY_UNKNOWN: 2,
        ADMIN_MANUAL_EXCLUDED: 0,
      },
      sourceBreakdown: {
        COURSE_ASSIGNMENT: 0,
        PROGRAM_ASSIGNMENT: 0,
        APPROVAL_REQUEST: 0,
        SELF_ENROLLMENT: 0,
        ADMIN_MANUAL: 0,
        MANUAL_RETENTION: 0,
        LEGACY_UNKNOWN: 2,
      },
      offlineImpact: {
        registeredSeatPairs: 0,
        activeOrAttendedPairs: 0,
        totalAffectedSessions: 0,
      },
      requiredConfirmPermissions: ["course_assignment:update", "course_assignment:create"],
    },
    totalPairs: 7,
    expiresAt: "2099-01-01T00:00:00.000Z",
    validatedAt: null,
    createdAt: "2026-12-17T00:00:00.000Z",
    executionEnabled: true,
  };
}

function makeSevenItems() {
  return [
    {
      userId: "u-1",
      courseId: "course-1",
      user: {
        id: "u-1",
        username: "dungpq",
        firstName: "Dũng",
        lastName: "Phạm Quốc",
        employeeCode: "NV-MKT-002",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-2",
      courseId: "course-1",
      user: {
        id: "u-2",
        username: "annv",
        firstName: "An",
        lastName: "Nguyễn Văn",
        employeeCode: "NV-OFF-001",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-3",
      courseId: "course-1",
      user: {
        id: "u-3",
        username: "thongh",
        firstName: "Thong",
        lastName: "Hoang",
        employeeCode: null,
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-4",
      courseId: "course-1",
      user: {
        id: "u-4",
        username: "minhad",
        firstName: "Minh",
        lastName: "Admin",
        employeeCode: "DEMO-0001",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "DEADLINE_CHANGE",
      primaryProtectionCategory: "LEGACY_UNKNOWN",
      protectionReasons: ["LEGACY_UNKNOWN"],
      validOtherSources: [],
      currentDueAt: "2026-12-20T09:32:00.000Z",
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-5",
      courseId: "course-1",
      user: {
        id: "u-5",
        username: "langv",
        firstName: "Lan",
        lastName: "Giang Vien",
        employeeCode: "DEMO-0002",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-6",
      courseId: "course-1",
      user: {
        id: "u-6",
        username: "chivh",
        firstName: "Chi",
        lastName: "Van Hanh",
        employeeCode: "DEMO-0006",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "DEADLINE_CHANGE",
      primaryProtectionCategory: "LEGACY_UNKNOWN",
      protectionReasons: ["LEGACY_UNKNOWN"],
      validOtherSources: [],
      currentDueAt: "2026-12-20T09:32:00.000Z",
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
    {
      userId: "u-7",
      courseId: "course-1",
      user: {
        id: "u-7",
        username: "chilm",
        firstName: "Chi",
        lastName: "Lê Minh",
        employeeCode: "NV-MKT-001",
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: "2026-12-26T09:32:00.000Z",
      effectiveDeadlineChanged: true,
      pendingRequestIds: [],
      offlineSessionIds: [],
    },
  ];
}

test.describe("FL-17 V2 — Business UX Refinement & Pagination Regression", () => {
  test("renders Vietnamese business copy, accurate 7-of-7 pagination, counter consistency, and zero raw enums across viewports", async ({
    page,
  }) => {
    const items = makeSevenItems();

    await page.addInitScript(() => {
      localStorage.setItem("lets-learn-admin-locale", "vi");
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
        json: { orgUnits: [], roles: [], users: [], courses: [], programs: [] },
      }),
    );

    await page.route("**/api/bff/admin/org-units*", (route) =>
      route.fulfill({
        json: { tree: [], items: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 } },
      }),
    );

    await page.route("**/api/bff/admin/roles*", (route) =>
      route.fulfill({ json: { items: [] } }),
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

    await page.route("**/api/bff/admin/course-assignments/rule-1/edit-preview", (route) =>
      route.fulfill({ json: makeSevenItemPreview() }),
    );

    await page.route("**/api/bff/admin/assignment-previews/*/items*", (route) => {
      const url = new URL(route.request().url());
      const search = (url.searchParams.get("search") ?? "").trim().toLowerCase();
      const outcome = url.searchParams.get("outcome") ?? "";
      const pageNum = Number(url.searchParams.get("page") ?? "1");
      const pageSize = Number(url.searchParams.get("pageSize") ?? "10");

      const filtered = items.filter((row) => {
        if (outcome && row.pairOutcome !== outcome) return false;
        if (!search) return true;
        const full = `${row.user.firstName} ${row.user.lastName} ${row.user.employeeCode ?? ""} ${row.course.title}`.toLowerCase();
        return full.includes(search);
      });

      const start = (pageNum - 1) * pageSize;
      const paged = filtered.slice(start, start + pageSize);
      return route.fulfill({
        json: {
          items: paged,
          pagination: {
            page: pageNum,
            pageSize,
            total: filtered.length,
            totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
          },
        },
      });
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/admin/courses`, { waitUntil: "networkidle" });

    await page.getByRole("tab", { name: "Phân công khóa học" }).click();
    await page.getByRole("tab", { name: /Danh sách đã phân công/i }).click();
    await page.getByRole("button", { name: "Chỉnh sửa" }).first().click();
    await page.getByRole("button", { name: /Xem trước thay đổi/i }).click();

    await expect(page.getByText("Xem trước thay đổi phân công")).toBeVisible();
    await expect(page.getByText("Đối tượng đào tạo")).toBeVisible();
    await expect(page.getByText("Trước thay đổi", { exact: true })).toBeVisible();
    await expect(page.getByText("Sau thay đổi", { exact: true })).toBeVisible();
    await expect(page.getByText("Loại khỏi phân công")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Danh sách lượt học bị ảnh hưởng" }),
    ).toBeVisible();
    await expect(page.getByText(/Hiển thị 1–7 trên 7 lượt học/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Trước", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Sau", exact: true })).toBeDisabled();
    await expect(page.getByText("Chưa chọn")).toHaveCount(0);
    await expect(page.getByText(/Quyền học từ dữ liệu cũ: 2/i)).toBeVisible();
    await expect(page.getByText("Gia hạn").first()).toBeVisible();

    const dialogText = await page.getByRole("dialog").innerText();
    for (const forbiddenEnum of [
      "LEGACY_UNKNOWN",
      "ADMIN_MANUAL",
      "REVOKE_ELIGIBLE",
      "MANUAL_RETENTION",
      "OTHER_ACTIVE_SOURCE",
      "SMART_REVOKE",
    ]) {
      expect(dialogText).not.toContain(forbiddenEnum);
    }

    await page.getByPlaceholder("Tìm theo tên, tài khoản, mã NV hoặc khóa học").fill("no-match-xyz");
    await expect(page.getByText(/Không có lượt học nào phù hợp với điều kiện tìm kiếm hoặc bộ lọc/i)).toBeVisible();
    await page.getByPlaceholder("Tìm theo tên, tài khoản, mã NV hoặc khóa học").fill("");
    await expect(page.getByText(/Hiển thị 1–7 trên 7 lượt học/i)).toBeVisible();

    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const darkOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(darkOverflow).toBe(false);
  });

  test("prevents stale pagination responses from overwriting newer page state", async ({
    page,
  }) => {
    const all24 = Array.from({ length: 24 }, (_, idx) => ({
      userId: `u-${String(idx + 1).padStart(2, "0")}`,
      courseId: "course-1",
      user: {
        id: `u-${String(idx + 1).padStart(2, "0")}`,
        username: `user${idx + 1}`,
        firstName: `User`,
        lastName: `#${String(idx + 1).padStart(2, "0")}`,
        employeeCode: `EMP-${String(idx + 1).padStart(3, "0")}`,
        orgUnit: null,
      },
      course: { id: "course-1", code: "DA-101", title: "Data Analysis Essentials" },
      pairOutcome: "POTENTIAL_NEW_GRANT",
      primaryProtectionCategory: null,
      protectionReasons: [],
      validOtherSources: [],
      currentDueAt: null,
      proposedDueAt: null,
      effectiveDeadlineChanged: false,
      pendingRequestIds: [],
      offlineSessionIds: [],
    }));

    await page.addInitScript(() => {
      localStorage.setItem("lets-learn-admin-locale", "en");
    });

    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: { id: "admin-1", name: "Admin", email: "a@test.invalid", role: "admin", isSystemAdmin: true },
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
            course_assignment: { view: true, create: true, update: true, delete: true },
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
      route.fulfill({ json: { orgUnits: [], roles: [], users: [], courses: [], programs: [] } }),
    );
    await page.route("**/api/bff/admin/org-units*", (route) =>
      route.fulfill({ json: { tree: [], items: [], pagination: { page: 1, pageSize: 1, total: 0, totalPages: 1 } } }),
    );
    await page.route("**/api/bff/admin/roles*", (route) => route.fulfill({ json: { items: [] } }));
    await page.route("**/api/bff/admin/users?paginated=true*", (route) =>
      route.fulfill({ json: { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 } } }),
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
    await page.route("**/api/bff/admin/course-assignments/rule-1/delete-preview", (route) =>
      route.fulfill({ json: makeSevenItemPreview() }),
    );

    let firstPageCallCount = 0;
    await page.route("**/api/bff/admin/assignment-previews/*/items*", async (route) => {
      const url = new URL(route.request().url());
      const pageNum = Number(url.searchParams.get("page") ?? "1");
      const pageSize = Number(url.searchParams.get("pageSize") ?? "10");
      if (pageNum === 1) {
        firstPageCallCount += 1;
        if (firstPageCallCount === 2) {
          await new Promise((r) => setTimeout(r, 350));
        }
      }
      const start = (pageNum - 1) * pageSize;
      return route.fulfill({
        json: {
          items: all24.slice(start, start + pageSize),
          pagination: { page: pageNum, pageSize, total: 24, totalPages: 3 },
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}/admin/courses`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Course assignments" }).click();
    await page.getByRole("tab", { name: /Assigned list/i }).click();
    await page.getByRole("button", { name: /^Delete$/i }).first().click();

    await expect(page.getByText(/Showing 1–10 of 24 enrollments/i)).toBeVisible();
    await page.getByRole("button", { name: "2", exact: true }).click();
    await expect(page.getByText(/Showing 11–20 of 24 enrollments/i)).toBeVisible();
    await expect(page.getByText("User #11")).toBeVisible();
  });
});
