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

async function mockCommon(page: Page, role: "admin" | "student") {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "user-1", name: "Gate 4 Tester", role },
        accessToken: "token-gate4",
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
  await page.route("**/api/bff/admin/surveys/templates", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/bff/admin/certificates/templates", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/bff/admin/tags", (route) =>
    route.fulfill({ json: [] }),
  );
}

const LOCALE_COPY = {
  en: {
    requireAttendance: "Require attendance for completion",
    off: "Attendance not required for completion",
    on: "Qualifying session attendance required",
    hint: "Learners must complete at least one qualifying non-cancelled session (including check-out and signature when configured) alongside any configured lessons, homework, and assessments.",
    save: "Save changes",
    locked: "Meet all requirements above to earn your certificate.",
  },
  vi: {
    requireAttendance: "Yêu cầu điểm danh để hoàn thành",
    off: "Không bắt buộc điểm danh để hoàn thành",
    on: "Bắt buộc điểm danh hợp lệ tối thiểu một buổi học",
    hint: "Học viên cần hoàn thành ít nhất một buổi học hợp lệ chưa bị hủy (bao gồm check-out và chữ ký nếu cấu hình) cùng các bài học, bài tập và bài kiểm tra bắt buộc.",
    save: "Lưu thay đổi",
    locked: "Hoàn thành đủ các điều kiện trên để nhận chứng chỉ.",
  },
  "zh-TW": {
    requireAttendance: "完成課程需通過點名",
    off: "點名不計入課程完成條件",
    on: "須完成至少一場有效場次點名",
    hint: "學員須於至少一場未取消場次完成有效點名（含依設定之簽退與簽名），並同時完成已設定的章節、作業與測驗。",
    save: "儲存變更",
    locked: "完成上述所有條件即可取得證書。",
  },
} as const;

test.describe("Gate 4 Attendance Toggle & Incomplete Explanations (vi/en/zh-TW)", () => {
  for (const locale of ["vi", "en", "zh-TW"] as const) {
    test(`Admin builder renders and saves OFFLINE attendance toggle and explanation in ${locale}`, async ({
      page,
    }) => {
      const copy = LOCALE_COPY[locale];
      await page.addInitScript((loc) => {
        localStorage.setItem("lets-learn-admin-locale", loc);
        localStorage.setItem("lets-learn-locale", loc);
      }, locale);
      await mockCommon(page, "admin");

      let courseState = {
        id: "gate4-offline-course",
        code: "G4-OFF-1",
        title: "Offline Safety Course",
        description: "<p>Practical classroom training</p>",
        imageUrl: "",
        price: 0,
        authorId: "user-1",
        deliveryMode: "OFFLINE",
        status: "DRAFT",
        isPublic: false,
        enrollmentMode: "PUBLIC",
        primaryLanguage: "vi",
        trainingHours: null,
        certificationEnabled: true,
        requireAttendanceForCompletion: false,
        certificateTemplateId: null,
        surveyTemplateId: null,
        homeworkEnabled: false,
        lessons: [],
        tags: [],
        _count: { lessons: 0, offlineSessions: 0, enrollments: 0, assignments: 0 },
        updatedAt: "2026-12-18T00:00:00.000Z",
        structureProtected: false,
      };

      const patchPayloads: Array<Record<string, unknown>> = [];
      await page.route(
        "**/api/bff/admin/courses/gate4-offline-course",
        async (route) => {
          if (route.request().method() === "PATCH") {
            const body = route.request().postDataJSON() as Record<string, unknown>;
            patchPayloads.push(body);
            courseState = {
              ...courseState,
              requireAttendanceForCompletion: Boolean(
                body.requireAttendanceForCompletion,
              ),
            };
            return route.fulfill({ json: courseState });
          }
          return route.fulfill({ json: courseState });
        },
      );

      await page.goto(`${origin}/admin/courses/gate4-offline-course`);

      await expect(page.getByText(copy.requireAttendance)).toBeVisible();
      await expect(page.getByText(copy.off)).toBeVisible();
      await expect(page.getByText(copy.hint)).toBeVisible();

      const toggle = page.getByRole("switch", { name: copy.requireAttendance });
      await expect(toggle).toHaveAttribute("aria-checked", "false");
      await toggle.click();

      await expect(toggle).toHaveAttribute("aria-checked", "true");
      await expect(page.getByText(copy.on)).toBeVisible();

      await page.getByRole("button", { name: copy.save }).click();
      await expect.poll(() => patchPayloads.length).toBe(1);
      expect(patchPayloads[0].requireAttendanceForCompletion).toBe(true);
    });

    test(`Learner course player shows incomplete-completion explanation in ${locale}`, async ({
      page,
    }) => {
      const copy = LOCALE_COPY[locale];
      await page.addInitScript((loc) => {
        localStorage.setItem("lets-learn-admin-locale", loc);
        localStorage.setItem("lets-learn-locale", loc);
      }, locale);
      await mockCommon(page, "student");

      await page.route("**/api/bff/courses/gate4-blended-course", (route) =>
        route.fulfill({
          json: {
            id: "gate4-blended-course",
            title: "Blended Offline Course",
            description: "<p>Blended</p>",
            deliveryMode: "OFFLINE",
            requireAttendanceForCompletion: true,
            certificationEnabled: true,
            homeworkEnabled: true,
            author: { id: "user-1", username: "admin" },
            lessons: [
              {
                id: "lesson-1",
                courseId: "gate4-blended-course",
                title: "Prep Chapter",
                content: "<p>Read</p>",
                order: 1,
                locked: false,
                minReadMinutes: 1,
              },
            ],
            homeworkAssignments: [
              {
                id: "hw-1",
                title: "Prep HW",
                lessonId: "lesson-1",
                status: "PUBLISHED",
                requiredForCompletion: true,
                attachments: [],
                prompt: "Submit",
                submission: null,
              },
            ],
            assessmentLinks: [],
          },
        }),
      );
      await page.route(
        "**/api/bff/enrollments/gate4-blended-course/status",
        (route) => route.fulfill({ json: { isEnrolled: true } }),
      );
      await page.route(
        "**/api/bff/progress/video/gate4-blended-course",
        (route) =>
          route.fulfill({
            json: {
              lessons: [
                {
                  id: "lesson-1",
                  courseId: "gate4-blended-course",
                  title: "Prep Chapter",
                  content: "<p>Read</p>",
                  order: 1,
                  locked: false,
                  completed: false,
                  minReadMinutes: 1,
                },
              ],
              overallProgress: 0,
              passedAssessmentIds: [],
            },
          }),
      );
      await page.route(
        "**/api/bff/courses/gate4-blended-course/homework",
        (route) =>
          route.fulfill({
            json: {
              homeworkEnabled: true,
              items: [
                {
                  id: "hw-1",
                  title: "Prep HW",
                  lessonId: "lesson-1",
                  status: "PUBLISHED",
                  requiredForCompletion: true,
                  attachments: [],
                  prompt: "Submit",
                  submission: null,
                  availableFrom: null,
                  dueAt: null,
                },
              ],
            },
          }),
      );

      await page.goto(`${origin}/courses/gate4-blended-course/lessons/lesson-1`);
      const conditionsTab = page.getByRole("tab", {
        name: /Completion requirements|Điều kiện hoàn thành|完成條件/i,
      });
      await expect(conditionsTab).toBeVisible();
      await conditionsTab.click();
      await expect(page.getByText(copy.locked)).toBeVisible();
    });
  }

  test("Admin builder hides attendance toggle on ONLINE courses", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("lets-learn-admin-locale", "en");
      localStorage.setItem("lets-learn-locale", "en");
    });
    await mockCommon(page, "admin");
    await page.route("**/api/bff/admin/courses/gate4-online-course", (route) =>
      route.fulfill({
        json: {
          id: "gate4-online-course",
          code: "G4-ON-1",
          title: "Online Course",
          description: "<p>Online</p>",
          imageUrl: "",
          price: 0,
          authorId: "user-1",
          deliveryMode: "ONLINE",
          status: "DRAFT",
          isPublic: false,
          enrollmentMode: "PUBLIC",
          primaryLanguage: "en",
          trainingHours: null,
          certificationEnabled: true,
          requireAttendanceForCompletion: false,
          certificateTemplateId: null,
          surveyTemplateId: null,
          homeworkEnabled: false,
          lessons: [],
          tags: [],
          _count: { lessons: 0, offlineSessions: 0, enrollments: 0, assignments: 0 },
          updatedAt: "2026-12-18T00:00:00.000Z",
          structureProtected: false,
        },
      }),
    );

    await page.goto(`${origin}/admin/courses/gate4-online-course`);
    await expect(page.locator('input[value="Online Course"]')).toBeVisible();
    await expect(
      page.getByText(LOCALE_COPY.en.requireAttendance),
    ).toHaveCount(0);
  });
});
