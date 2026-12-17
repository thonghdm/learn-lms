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

function makeDeletePreview(hash: string, revision: number) {
  return {
    previewId: `prev-${hash}`,
    ruleId: "rule-1",
    actionType: "DELETE" as const,
    ruleRevision: revision,
    previewHash: hash,
    proposedPayloadHash: "payload-hash-delete",
    proposedPayload: { action: "DELETE" },
    summary: {
      ruleId: "rule-1",
      ruleRevision: revision,
      actionType: "DELETE" as const,
      targetContentType: "COURSE" as const,
      targetContentId: "course-1",
      targetContentTitle: "Workplace Safety 101",
      audience: {
        currentEligibleUsers: 12,
        proposedEligibleUsers: 0,
        addedUsers: 0,
        removedUsers: 12,
        unchangedUsers: 0,
      },
      courses: {
        totalCoveredCourses: 1,
        publishedCourses: 1,
        draftCourses: 0,
        archivedCourses: 0,
        addedCourseIds: [],
        removedCourseIds: ["course-1"],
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
        effectiveDeadlineChanges: 0,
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
      requiredConfirmPermissions: ["course_assignment:delete"],
    },
    totalPairs: 12,
    expiresAt: "2027-06-01T12:00:00.000Z",
    validatedAt: null,
    createdAt: "2027-06-01T11:45:00.000Z",
    executionEnabled: true,
  };
}

test.describe("FL-17 V2 Phase 06 — Smart Revoke Execution UX", () => {
  test("supports default keep-enrollments, offline seat consent, PREVIEW_STALE recovery, and operation retry -> COMPLETED", async ({
    page,
  }) => {
    let deleteAttempt = 0;
    let pollCount = 0;
    let currentRules = [baseRule];

    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });

    await page.route("**/api/auth/session", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: {
            id: "admin-1",
            name: "Admin User",
            email: "admin@example.com",
            role: "admin",
            isSystemAdmin: true,
          },
          expires: "2027-12-31T00:00:00.000Z",
        }),
      });
    });

    await page.route("**/api/bff/admin/overview/capabilities*", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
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
        }),
      });
    });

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
          items: currentRules,
          pagination: { page: 1, pageSize: 10, total: currentRules.length, totalPages: 1 },
          capabilities: { view: true, create: true, update: true, delete: true },
        },
      }),
    );

    await page.route("**/api/bff/admin/course-assignments/rule-1/delete-preview", (route) =>
      route.fulfill({ json: makeDeletePreview("hash-1", 1) }),
    );

    await page.route("**/api/bff/admin/assignment-previews/*/items*", (route) =>
      route.fulfill({
        json: {
          items: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
        },
      }),
    );

    await page.route("**/api/bff/admin/course-assignments/rule-1/operations/delete", (route) => {
      deleteAttempt += 1;
      if (deleteAttempt === 1) {
        return route.fulfill({
          status: 409,
          json: {
            code: "PREVIEW_STALE",
            message: "Rule revision changed",
            refreshedPreview: makeDeletePreview("hash-2", 2),
          },
        });
      }
      return route.fulfill({
        status: 201,
        json: {
          id: "op-1",
          organizationId: "default-academic",
          type: "DELETE_RULE_REVOKE_ELIGIBLE",
          ruleId: "rule-1",
          targetRuleId: "rule-1",
          previewId: "prev-hash-2",
          previewHash: "hash-2",
          actionMode: "DELETE_RULE_REVOKE_ELIGIBLE",
          offlineSeatConsent: true,
          status: "PENDING",
          manifestSealed: false,
          totalItems: 12,
          progress: {
            totalItems: 12,
            resolvedItems: 0,
            pending: 12,
            processing: 0,
            retrying: 0,
            applied: 0,
            retained: 0,
            protected: 0,
            skipped: 0,
            failed: 0,
          },
          failureCode: null,
          failureMessage: null,
          startedAt: null,
          completedAt: null,
          createdAt: "2027-06-01T11:46:00.000Z",
          updatedAt: "2027-06-01T11:46:00.000Z",
        },
      });
    });

    await page.route("**/api/bff/admin/assignment-operations/op-1", (route) => {
      pollCount += 1;
      const status = pollCount === 1 ? "NEEDS_REVIEW" : "COMPLETED";
      if (status === "COMPLETED") currentRules = [];
      return route.fulfill({
        json: {
          id: "op-1",
          organizationId: "default-academic",
          type: "DELETE_RULE_REVOKE_ELIGIBLE",
          ruleId: status === "COMPLETED" ? null : "rule-1",
          targetRuleId: "rule-1",
          previewId: "prev-hash-2",
          previewHash: "hash-2",
          actionMode: "DELETE_RULE_REVOKE_ELIGIBLE",
          offlineSeatConsent: true,
          status,
          manifestSealed: true,
          totalItems: 12,
          progress: {
            totalItems: 12,
            resolvedItems: status === "COMPLETED" ? 12 : 6,
            pending: status === "COMPLETED" ? 0 : 6,
            processing: 0,
            retrying: 0,
            applied: status === "COMPLETED" ? 4 : 2,
            retained: status === "COMPLETED" ? 2 : 1,
            protected: status === "COMPLETED" ? 5 : 3,
            skipped: 1,
            failed: 0,
          },
          failureCode: status === "NEEDS_REVIEW" ? "TRANSIENT_PAUSE" : null,
          failureMessage:
            status === "NEEDS_REVIEW" ? "Paused for verification." : null,
          startedAt: "2027-06-01T11:46:01.000Z",
          completedAt: status === "COMPLETED" ? "2027-06-01T11:46:05.000Z" : null,
          createdAt: "2027-06-01T11:46:00.000Z",
          updatedAt: "2027-06-01T11:46:05.000Z",
        },
      });
    });

    await page.route("**/api/bff/admin/assignment-operations/op-1/retry", (route) => {
      currentRules = [];
      return route.fulfill({
        json: {
          id: "op-1",
          organizationId: "default-academic",
          type: "DELETE_RULE_REVOKE_ELIGIBLE",
          ruleId: "rule-1",
          targetRuleId: "rule-1",
          previewId: "prev-hash-2",
          previewHash: "hash-2",
          actionMode: "DELETE_RULE_REVOKE_ELIGIBLE",
          offlineSeatConsent: true,
          status: "READY",
          manifestSealed: true,
          totalItems: 12,
          progress: {
            totalItems: 12,
            resolvedItems: 6,
            pending: 6,
            processing: 0,
            retrying: 0,
            applied: 2,
            retained: 1,
            protected: 3,
            skipped: 0,
            failed: 0,
          },
          failureCode: null,
          failureMessage: null,
          startedAt: "2027-06-01T11:46:01.000Z",
          completedAt: null,
          createdAt: "2027-06-01T11:46:00.000Z",
          updatedAt: "2027-06-01T11:46:04.000Z",
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}/admin/courses`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Course assignments" }).click();
    await page.getByRole("tab", { name: /Assigned list/i }).click();
    await page.getByRole("button", { name: /Delete/i }).first().click();

    // Default mode is DELETE_RULE_KEEP_ENROLLMENTS
    const keepRadio = page.locator(
      'input[name="delete-action-mode"][value="DELETE_RULE_KEEP_ENROLLMENTS"]',
    );
    await expect(keepRadio).toBeChecked();

    // Switch to DELETE_RULE_REVOKE_ELIGIBLE -> requires offline seat consent
    const revokeRadio = page.locator(
      'input[name="delete-action-mode"][value="DELETE_RULE_REVOKE_ELIGIBLE"]',
    );
    await revokeRadio.check();
    const confirmBtn = page.getByRole("button", {
      name: /Confirm deletion & revoke access/i,
    });
    await expect(confirmBtn).toBeDisabled();

    await page.getByRole("checkbox").check();
    await expect(confirmBtn).toBeEnabled();

    // First click hits 409 PREVIEW_STALE -> preserves draft & refreshes preview
    await confirmBtn.click();
    await expect(page.getByText(/changed/i).first()).toBeVisible();
    await expect(revokeRadio).toBeChecked();

    // Second click succeeds -> polls NEEDS_REVIEW -> Retry -> COMPLETED
    await confirmBtn.click();
    await expect(page.getByText("Needs review").first()).toBeVisible({ timeout: 5000 });
    await page.getByRole("button", { name: /^Retry$/i }).click();
    await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({ timeout: 5000 });

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
  });
});
