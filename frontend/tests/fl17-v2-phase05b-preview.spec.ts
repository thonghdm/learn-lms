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

function makePreview(actionType: "EDIT" | "DELETE", hash: string) {
  return {
    previewId: `prev-${actionType.toLowerCase()}`,
    ruleId: "rule-1",
    actionType,
    ruleRevision: 1,
    previewHash: hash,
    proposedPayloadHash: "payload-hash-1",
    proposedPayload: { action: actionType },
    summary: {
      ruleId: "rule-1",
      ruleRevision: 1,
      actionType,
      targetContentType: "COURSE",
      targetContentId: "course-1",
      targetContentTitle: "Workplace Safety 101",
      audience: {
        currentEligibleUsers: 12,
        proposedEligibleUsers: actionType === "DELETE" ? 0 : 12,
        addedUsers: 0,
        removedUsers: actionType === "DELETE" ? 12 : 0,
        unchangedUsers: actionType === "DELETE" ? 0 : 12,
      },
      courses: {
        totalCoveredCourses: 1,
        publishedCourses: 1,
        draftCourses: 0,
        archivedCourses: 0,
        addedCourseIds: [],
        removedCourseIds: actionType === "DELETE" ? ["course-1"] : [],
      },
      pairs: {
        totalAffectedPairs: 12,
        uniqueAffectedEmployees: 12,
        existingActiveEnrollments: 10,
        potentialNewGrants: 0,
        potentiallyRevocable: 4,
        protectedByOtherValidSource: 2,
        protectedByLegacyUnknown: 1,
        protectedByLearning: 3,
        excludedAdminManual: 1,
        effectiveDeadlineChanges: actionType === "EDIT" ? 10 : 0,
        affectedPendingRequests: 1,
        unchangedPairs: 0,
      },
      protectionBreakdown: {
        COMPLETED_OR_CERTIFIED: 1,
        OFFLINE_ACTIVE_OR_ATTENDED: 1,
        OFFLINE_REGISTERED_SEAT: 1,
        ACTIVE_ASSESSMENT_TIMER: 0,
        ASSESSMENT_ATTEMPT: 0,
        HOMEWORK_SUBMISSION: 0,
        IN_PROGRESS_LEARNING: 0,
        OTHER_ACTIVE_SOURCE: 2,
        LEGACY_UNKNOWN: 1,
        ADMIN_MANUAL_EXCLUDED: 1,
      },
      sourceBreakdown: {
        COURSE_ASSIGNMENT: 0,
        PROGRAM_ASSIGNMENT: 0,
        APPROVAL_REQUEST: 1,
        SELF_ENROLLMENT: 1,
        ADMIN_MANUAL: 0,
        MANUAL_RETENTION: 0,
        LEGACY_UNKNOWN: 1,
      },
      offlineImpact: {
        registeredSeatPairs: 1,
        activeOrAttendedPairs: 1,
        totalAffectedSessions: 2,
      },
      requiredConfirmPermissions:
        actionType === "DELETE"
          ? ["course_assignment:delete"]
          : ["course_assignment:update"],
    },
    totalPairs: 12,
    expiresAt: "2099-01-01T00:00:00.000Z",
    validatedAt: null,
    createdAt: "2026-12-17T00:00:00.000Z",
    executionEnabled: false,
  };
}

test.describe("FL-17 V2 Phase 05B — Assignment Diff Preview UI (Mocked BFF)", () => {
  test("Edit & Delete previews, PREVIEW_STALE recovery, draft preservation, 3 locales, light/dark, 320px-1440px", async ({
    page,
  }) => {
    let returnStaleOnValidate = false;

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
        json: { orgUnits: [], roles: [], users: [], courses: [], programs: [] },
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

    await page.route(
      "**/api/bff/admin/course-assignments/rule-1/edit-preview",
      (route) => route.fulfill({ json: makePreview("EDIT", "hash-edit-1") }),
    );

    await page.route(
      "**/api/bff/admin/course-assignments/rule-1/delete-preview",
      (route) => route.fulfill({ json: makePreview("DELETE", "hash-del-1") }),
    );

    await page.route("**/api/bff/admin/assignment-previews/*/items*", (route) =>
      route.fulfill({
        json: {
          items: [
            {
              userId: "u-1",
              courseId: "course-1",
              user: {
                id: "u-1",
                username: "jdoe",
                firstName: "Jane",
                lastName: "Doe",
                employeeCode: "EMP-001",
                orgUnit: null,
              },
              course: { id: "course-1", code: "WS-101", title: "Workplace Safety 101" },
              pairOutcome: "REVOKE_CANDIDATE",
              primaryProtectionCategory: null,
              protectionReasons: [],
              validOtherSources: [],
              currentDueAt: "2027-06-01T10:00:00.000Z",
              proposedDueAt: null,
              effectiveDeadlineChanged: true,
              pendingRequestIds: [],
              offlineSessionIds: [],
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        },
      }),
    );

    await page.route(
      "**/api/bff/admin/assignment-previews/*/validate",
      (route) => {
        if (returnStaleOnValidate) {
          return route.fulfill({
            status: 409,
            json: {
              code: "PREVIEW_STALE",
              reason: "OUTCOME_DRIFT",
              message: "Stale preview",
              refreshedPreview: makePreview("EDIT", "hash-edit-2"),
            },
          });
        }
        return route.fulfill({
          json: {
            valid: true,
            previewId: "prev-edit",
            previewHash: "hash-edit-1",
            ruleRevision: 1,
            validatedAt: "2026-12-17T01:00:00.000Z",
          },
        });
      },
    );

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${origin}/admin/courses`, { waitUntil: "networkidle" });

    await page.getByRole("tab", { name: "Course assignments" }).click();
    await page.getByRole("tab", { name: /Assigned list/i }).click();
    await expect(page.getByText("Workplace Safety 101")).toBeVisible();

    await page.getByRole("button", { name: "Edit" }).click();
    await page.locator("#edit-assignment-note").fill("Draft note preserved");
    await page.locator("#edit-assignment-policy").selectOption("SELF_ENROLL");

    await page.getByRole("button", { name: /Preview impact/i }).click();
    await expect(page.getByText("Edit Assignment Impact Preview")).toBeVisible();
    await expect(page.getByText(/Offline seat warning:/i)).toBeVisible();
    await expect(page.getByText("Jane Doe")).toBeVisible();

    returnStaleOnValidate = true;
    await page.getByRole("button", { name: /Validate preview snapshot/i }).click();
    await expect(page.getByText(/This preview is stale/i)).toBeVisible();

    await page.getByRole("button", { name: /Back to edit/i }).click();
    await expect(page.locator("#edit-assignment-note")).toHaveValue(
      "Draft note preserved",
    );
    await page.getByRole("button", { name: /Cancel/i }).click();

    await page.getByRole("button", { name: /^Delete$/i }).click();
    await expect(
      page.getByText("Delete Assignment Impact Preview"),
    ).toBeVisible();
    await expect(
      page.getByText(/Destructive Smart Revoke execution is not enabled/i),
    ).toBeVisible();

    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
    }

    for (const [locale, expectedDelTitle] of [
      ["vi", /Xem trước tác động xóa quy tắc/i],
      ["zh-TW", /刪除指派規則影響預覽/i],
    ] as const) {
      await page.addInitScript((loc) => {
        localStorage.setItem("lets-learn-admin-locale", loc);
      }, locale);
      await page.goto(`${origin}/admin/courses`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.documentElement.classList.add("dark"));
      await page
        .getByRole("tab", { name: /Course assignments|Phân công|課程指派/i })
        .first()
        .click();
      await page
        .getByRole("tab", { name: /Assigned list|Danh sách đã phân công|已指派/i })
        .first()
        .click();
      await page.getByRole("button", { name: /^Xóa$|^刪除$|^Delete$/i }).first().click();
      await expect(page.getByText(expectedDelTitle)).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });
});
