import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

function commonBffPayload(path: string) {
  if (path.endsWith("/site-settings/public")) {
    return {
      siteName: "Let's Learn LMS",
      showLogo: false,
      watermarkEnabled: false,
      mbtiEnabled: false,
    };
  }
  if (path.endsWith("/learner/notifications")) {
    return {
      items: [],
      pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
      counts: { totalUnread: 0 },
    };
  }
  if (path.endsWith("/team-center/scope")) {
    return { hasAccess: false, proctoredSessionCount: 0 };
  }
  if (path.endsWith("/admin/access") || path.endsWith("/admin/me")) {
    return { allowed: true, isSystemAdmin: true, permissions: { quiz: { view: true, create: true } } };
  }
  if (path.endsWith("/learner/dashboard")) {
    return { unreadNotifications: 0, courseHistory: [] };
  }
  return { items: [], counts: { totalUnread: 0 } };
}

test("Gate 3 learner legacy assessment review shows honest legacy notice without question breakdown", async ({ page }) => {
  test.setTimeout(30000);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Alice", role: "student" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/learner/assessments/exam-g3/attempts/att-legacy")) {
      return route.fulfill({
        json: {
          attemptId: "att-legacy",
          assessmentId: "exam-g3",
          score: 8,
          maxScore: 10,
          passed: true,
          submittedAt: "2026-01-01T00:00:00Z",
          revealAnswers: false,
          legacyDetailsUnavailable: true,
          results: [],
        },
      });
    }
    if (path.endsWith("/learner/assessments/exam-g3")) {
      return route.fulfill({
        json: {
          id: "exam-g3",
          title: "Gate 3 Legacy Exam",
          answerRevealRule: "ALWAYS",
          graded: true,
          allowRetake: false,
          totalPoints: 10,
          passScore: 5,
          canTake: false,
          questionCount: 1,
          timeLimitEnabled: false,
          timeLimitMinutes: null,
          session: null,
          serverTime: new Date().toISOString(),
          attempts: [
            {
              id: "att-legacy",
              score: 8,
              maxScore: 10,
              passed: true,
              submittedAt: "2026-01-01T00:00:00Z",
            },
          ],
          questions: [],
        },
      });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.goto(origin + "/dashboard/assessments/exam-g3");
  await page.getByRole("button", { name: /Xem lại|Review|檢視/i }).first().click({ timeout: 15000 });
  await expect(page.getByText(/8\s*\/\s*10/).first()).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByText(/Chi tiết từng câu không khả dụng|Question-by-question details unavailable|無法顯示各題作答明細/i),
  ).toBeVisible();
});

test("Gate 3 learner certificate renders frozen snapshot content", async ({ page }) => {
  test.setTimeout(30000);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Renamed Learner", role: "student" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/enrollments/c-g3/certificate")) {
      return route.fulfill({
        json: {
          id: "cert-g3",
          source: "COURSE",
          approvalStatus: "APPROVED",
          courseId: "c-g3",
          courseTitle: "Renamed Course Title",
          instructorName: "Renamed Instructor",
          issuedAt: "2026-12-01T00:00:00Z",
          completedAt: "2026-12-01T00:00:00Z",
          isDynamicLegacyRender: false,
          snapshot: {
            learnerDisplayName: "Frozen Learner Name",
            employeeCode: "EMP-FROZEN",
            orgUnitName: "Frozen OrgUnit",
            courseTitle: "Frozen Course Title",
            instructorName: "Frozen Instructor",
            issuedAt: "2026-12-01T00:00:00Z",
            completedAt: "2026-12-01T00:00:00Z",
            expiresAt: null,
            backgroundUrl: null,
            configJson: null,
            pinnedFonts: [],
          },
          user: { id: "u1", firstName: "Renamed", lastName: "Learner", email: "a@b.c", username: "a" },
          course: { id: "c-g3", title: "Renamed Course Title", code: "G3" },
        },
      });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.goto(origin + "/courses/c-g3/certificate");
  await expect(page.getByText("Frozen Learner Name").first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Frozen Course Title").first()).toBeVisible();
});

test("Gate 3 admin question import preserves Idempotency-Key across retry", async ({ page }) => {
  test.setTimeout(30000);
  const seenKeys: string[] = [];
  let failOnce = true;

  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "admin-1", name: "Admin", role: "admin" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/admin/questions/import/preview")) {
      return route.fulfill({
        json: {
          rows: [
            {
              rowNumber: 2,
              type: "SINGLE_CHOICE",
              prompt: "Gate 3 Import Q?",
              options: ["Yes", "No"],
              correctIndices: [0],
              language: "en",
              valid: true,
              duplicate: false,
              errors: [],
            },
          ],
          summary: { total: 1, valid: 1, invalid: 0, duplicates: 0 },
        },
      });
    }
    if (path.endsWith("/admin/questions/import/commit")) {
      const key = req.headers()["idempotency-key"] ?? "";
      seenKeys.push(key);
      if (failOnce) {
        failOnce = false;
        return route.fulfill({ status: 500, json: { message: "Temporary failure" } });
      }
      return route.fulfill({ json: { imported: 1, skippedDuplicates: 0 } });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.goto(origin + "/admin/assessments/import");
  const textarea = page.locator("textarea").first();
  await textarea.fill("type,prompt,optionA,optionB,correctAnswers,language\nSINGLE_CHOICE,Gate 3 Import Q?,Yes,No,1,en");
  await page.getByRole("button", { name: /Xem trước|Preview|預覽/i }).click({ timeout: 15000 });
  const commitBtn = page.getByRole("button", { name: /Xác nhận & nhập|Confirm & import|確認並匯入/i });
  await expect(commitBtn).toBeEnabled({ timeout: 15000 });
  await commitBtn.click();
  await expect.poll(() => seenKeys.length).toBe(1);
  await commitBtn.click();
  await expect.poll(() => seenKeys.length).toBe(2);
  expect(seenKeys[0]).toBeTruthy();
  expect(seenKeys[1]).toBe(seenKeys[0]);
});
