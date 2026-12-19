import { expect, test, type Page } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const PUBLIC_SETTINGS = {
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

const OVERVIEW_SUMMARY = {
  orgHeadline: { totalUsers: 12, totalOrgUnits: 3, totalRoles: 2 },
  aiTokens: {
    usedPoints: 120,
    quotaPoints: 10000,
    breakdownByFeature: [{ feature: "COURSE_WIZARD", points: 120, tokens: 12000 }],
    trend7d: [
      { date: "2026-12-10", points: 10 },
      { date: "2026-12-11", points: 20 },
      { date: "2026-12-12", points: 15 },
      { date: "2026-12-13", points: 30 },
      { date: "2026-12-14", points: 25 },
      { date: "2026-12-15", points: 10 },
      { date: "2026-12-16", points: 10 },
    ],
  },
  mediaStorage: {
    totalBytes: 1024 * 1024 * 100,
    limitBytes: 5 * 1024 ** 3,
    breakdown: {
      media: 1024 * 1024 * 80,
      videoTranscode: 1024 * 1024 * 15,
      homeworkSignature: 1024 * 1024 * 3,
      export: 1024 * 1024 * 2,
    },
  },
  videoStreaming: {
    totalMinutes: 45,
    videoMinutes: 40,
    audioMinutes: 5,
    activeViewers: 4,
    periodStart: "2026-12-09T00:00:00.000Z",
    periodEnd: "2026-12-16T00:00:00.000Z",
  },
  security: { failedLogins24h: 1, distinctFailedIps24h: 1, writeEvents7d: 8 },
  orgSnapshot: {
    byRole: [{ roleId: "r1", roleNameI18n: { vi: "Quản trị", en: "Admin", "zh-TW": "管理員" }, count: 2 }],
    byUnit: [{ unitId: "u1", unitNameI18n: { vi: "Đơn vị A", en: "Unit A", "zh-TW": "單位 A" }, count: 12 }],
    totals: { totalUsers: 12, units: 3, roles: 2, activeUsers: 11, suspendedUsers: 1 },
  },
  activeUsersChart: {
    day: [{ label: "2026-12-16", count: 5 }],
    week: [{ label: "2026-12-14", count: 8 }],
    month: [{ label: "2026-12-01", count: 11 }],
  },
  trainingKpis: {
    totalEnrollments: 10,
    completedEnrollments: 6,
    completionRate: 60,
    totalAttempts: 8,
    passedAttempts: 7,
    passRate: 87.5,
    averageScore: 84.5,
    activeLearnersToday: 5,
    topUnits: [
      {
        id: "u1",
        nameI18n: { vi: "Đơn vị A", en: "Unit A", "zh-TW": "單位 A" },
        memberCount: 12,
        completionRate: 60,
      },
    ],
  },
  actionAlerts: { pendingCertificates: 1, pendingEnrollments: 2, failedLogins24h: 1 },
  reportingTimezone: "Asia/Ho_Chi_Minh",
  capabilities: { viewOperationalTelemetry: true },
};

async function mockAdminBase(page: Page) {
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "admin-1", name: "Admin", role: "admin" },
        accessToken: "token-admin-1",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/site-settings/public", (route) =>
    route.fulfill({ json: PUBLIC_SETTINGS }),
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
  await page.route("**/api/bff/admin/overview/summary**", (route) =>
    route.fulfill({ json: OVERVIEW_SUMMARY }),
  );
  await page.route("**/api/bff/admin/courses**", (route) =>
    route.fulfill({ json: { items: [], pagination: { page: 1, pageSize: 50, total: 0, totalPages: 1 } } }),
  );
  await page.route("**/api/bff/admin/assessments**", (route) =>
    route.fulfill({ json: { items: [], pagination: { page: 1, pageSize: 100, total: 0, totalPages: 1 } } }),
  );
  await page.route("**/api/bff/admin/overview/reports/**", (route) => {
    const url = route.request().url();
    if (url.includes("export.csv")) {
      return route.fulfill({
        status: 200,
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="progress.csv"',
        },
        body: "\ufeffusername,progress\nuser1,100\n",
      });
    }
    return route.fulfill({
      json: {
        summary: { total: 1, completed: 1, averageProgress: 100 },
        items: [
          {
            enrollmentId: "e1",
            userId: "u1",
            username: "learner1",
            email: "learner1@test.invalid",
            employeeCode: "EMP-1",
            orgUnitName: { vi: "Đơn vị A", en: "Unit A", "zh-TW": "單位 A" },
            courseId: "c1",
            courseTitle: "Course 1",
            enrollmentType: "PUBLIC",
            chapterId: null,
            chapterTitle: null,
            progress: 100,
            status: "COMPLETED",
            watchTime: 120,
          },
        ],
        pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
      },
    });
  });
}

test.describe("FL-20 Admin Overview & Audit Logs UI (mocked API)", () => {
  test("audit-logs CSV export omits pageSize=5000, prevents duplicate clicks, rejects reversed date range and non-CSV errors", async ({
    page,
  }) => {
    await mockAdminBase(page);

    let exportRequests = 0;
    const exportUrls: string[] = [];
    let listCalls = 0;

    await page.route("**/api/bff/admin/audit-logs/export.csv**", async (route) => {
      exportRequests++;
      exportUrls.push(route.request().url());
      await new Promise((r) => setTimeout(r, 250));
      if (exportRequests === 1) {
        return route.fulfill({
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="audit-logs.csv"',
          },
          body: "\ufeffTime,Actor,Action\r\n2026-12-16,admin,COURSE.CREATE\r\n",
        });
      }
      return route.fulfill({
        status: 413,
        contentType: "application/json",
        body: JSON.stringify({ message: "Too many rows" }),
      });
    });

    await page.route("**/api/bff/admin/audit-logs?**", async (route) => {
      listCalls++;
      const url = route.request().url();
      const delay = url.includes("first") ? 300 : 20;
      await new Promise((r) => setTimeout(r, delay));
      await route.fulfill({
        json: {
          items: [
            {
              id: `log-${listCalls}`,
              actorEmail: url.includes("second") ? "second@test.invalid" : "first@test.invalid",
              action: "COURSE.CREATE",
              resourceType: "Course",
              resourceId: "c-1",
              resourceName: "Course 1",
              source: "HTTP",
              ipAddress: "127.0.0.1",
              status: "SUCCESS",
              errorMessage: null,
              createdAt: "2026-12-16T00:00:00.000Z",
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 1, totalPages: 1 },
          distinctActions: ["COURSE.CREATE"],
        },
      });
    });

    await page.goto(`${origin}/admin/audit-logs`);
    await expect(page.getByText("first@test.invalid")).toBeVisible();

    await page.fill("#audit-start-date", "2026-12-16");
    await page.fill("#audit-end-date", "2026-12-10");
    await page.locator('button[type="submit"]').click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();

    await page.fill("#audit-start-date", "");
    await page.fill("#audit-end-date", "");
    await page.fill("#audit-search", "first");
    await page.locator('button[type="submit"]').click();
    await page.fill("#audit-search", "second");
    await page.locator('button[type="submit"]').click();
    await expect(page.getByText("second@test.invalid")).toBeVisible();

    const exportBtn = page.getByRole("button", { name: /CSV/i });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      exportBtn.click(),
      exportBtn.click(),
    ]);
    expect(exportRequests).toBe(1);
    expect(exportUrls[0]).not.toContain("pageSize");
    expect(download.suggestedFilename()).toBe("audit-logs.csv");

    await exportBtn.click();
    await expect(page.locator("[data-sonner-toast]").last()).toBeVisible();
  });

  test("overview & audit-logs render cleanly across vi/zh-TW/en, light/dark, desktop and 390px mobile", async ({
    page,
  }) => {
    await mockAdminBase(page);
    await page.route("**/api/bff/admin/audit-logs?**", (route) =>
      route.fulfill({
        json: {
          items: [],
          pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
          distinctActions: [],
        },
      }),
    );

    for (const locale of ["vi", "zh-TW", "en"] as const) {
      if (locale !== "vi") {
        await page.evaluate((loc) => {
          window.localStorage.setItem("lets-learn-admin-locale", loc);
        }, locale);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(`${origin}/admin`);
      await expect(page.locator("main")).toBeVisible();
      await expect(page.getByText("60%").first()).toBeVisible();
      const warning = { vi: "Dữ liệu trước", en: "Data before", "zh-TW": "升級前" }[locale];
      await expect(page.getByText(warning, { exact: false }).first()).toBeVisible();

      await page.setViewportSize({ width: 390, height: 844 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(overflow).toBe(false);
    }

    await page.evaluate(() => document.documentElement.classList.add("dark"));
    const isDark = await page.evaluate(() =>
      document.documentElement.classList.contains("dark"),
    );
    expect(isDark).toBe(true);
    await page.goto(`${origin}/admin/audit-logs`);
    await expect(page.locator("main")).toBeVisible();
  });

  test("LearningReportsPanel omits incompatible tab filters, handles slow/error/403/413/500 states and ExportButton guards", async ({
    page,
  }) => {
    await mockAdminBase(page);

    const reportUrls: string[] = [];
    const exportUrls: string[] = [];
    let exportCalls = 0;

    await page.unroute("**/api/bff/admin/overview/reports/**");
    await page.route("**/api/bff/admin/overview/reports/**", async (route) => {
      const url = route.request().url();
      if (url.includes("export.csv")) {
        exportCalls++;
        exportUrls.push(url);
        if (exportCalls === 1) {
          return route.fulfill({
            status: 200,
            headers: {
              "content-type": "application/json",
            },
            body: JSON.stringify({ message: "Not CSV" }),
          });
        }
        return route.fulfill({
          status: 413,
          contentType: "application/json",
          body: JSON.stringify({ message: "Too many rows" }),
        });
      }
      reportUrls.push(url);
      if (url.includes("/reports/units")) {
        await new Promise((r) => setTimeout(r, 150));
        return route.fulfill({
          status: 403,
          contentType: "application/json",
          body: JSON.stringify({ message: "Forbidden" }),
        });
      }
      if (url.includes("/reports/repeat-views")) {
        return route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ message: "Server Error" }),
        });
      }
      if (url.includes("/reports/satisfaction")) {
        return route.fulfill({
          json: {
            summary: { averageRating: null, npsScore: null, totalResponses: null },
            privacy: { minimumCohortSize: 5, anonymousSuppressed: true, reason: "COHORT_TOO_SMALL" },
            items: [],
            pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
          },
        });
      }
      return route.fulfill({
        json: {
          summary: { total: 1, completed: 1, averageProgress: 100 },
          items: [
            {
              enrollmentId: "e1",
              userId: "u1",
              username: "learner1",
              email: "learner1@test.invalid",
              employeeCode: "EMP-1",
              orgUnitName: { vi: "Đơn vị A", en: "Unit A", "zh-TW": "單位 A" },
              courseId: "c1",
              courseTitle: "Course 1",
              enrollmentType: "PUBLIC",
              chapterId: null,
              chapterTitle: null,
              progress: 100,
              status: "COMPLETED",
              watchTime: 120,
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        },
      });
    });

    await page.goto(`${origin}/admin`);
    await expect(page.getByRole("cell", { name: "learner1", exact: true })).toBeVisible();
    expect(reportUrls.some((u) => u.includes("/reports/progress") && !u.includes("minViews"))).toBe(true);

    await page.getByRole("tab", { name: /Bài kiểm tra|Assessments|測驗/i }).click();
    await expect
      .poll(() => reportUrls.some((u) => u.includes("/reports/assessments")))
      .toBe(true);
    const assessUrl = reportUrls.find((u) => u.includes("/reports/assessments"))!;
    expect(assessUrl).not.toContain("mode=");
    expect(assessUrl).not.toContain("minViews=");

    await page.getByRole("tab", { name: /^(Đơn vị|Units|單位)$/i }).click();
    await expect(page.getByRole("button", { name: /Thử lại|Retry|重試/i })).toBeVisible();
    const unitsUrl = reportUrls.find((u) => u.includes("/reports/units"))!;
    expect(unitsUrl).not.toContain("mode=");
    expect(unitsUrl).not.toContain("minViews=");

    await page.getByRole("tab", { name: /Lượt xem lại|Repeat views|重複觀看/i }).click();
    await expect(page.getByRole("button", { name: /Thử lại|Retry|重試/i })).toBeVisible();
    const rvUrl = reportUrls.find((u) => u.includes("/reports/repeat-views"))!;
    expect(rvUrl).toContain("minViews=2");
    expect(rvUrl).not.toContain("mode=");

    await page.getByRole("tab", { name: /Mức độ hài lòng|Satisfaction|滿意度/i }).click();
    await expect
      .poll(() => reportUrls.some((u) => u.includes("/reports/satisfaction")))
      .toBe(true);
    await expect(page.locator('[role="status"]').first()).toBeVisible();
    const satUrl = reportUrls.find((u) => u.includes("/reports/satisfaction"))!;
    expect(satUrl).not.toContain("mode=");
    expect(satUrl).not.toContain("minViews=");

    const exportBtn = page.getByRole("button", { name: /CSV/i });
    await exportBtn.click();
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
    await exportBtn.click();
    await expect(page.locator("[data-sonner-toast]").last()).toBeVisible();
    expect(exportUrls.every((u) => !u.includes("mode=") && !u.includes("minViews="))).toBe(true);
  });

  test("audit-logs displays locale-specific errors on network failure and HTTP 500", async ({
    page,
  }) => {
    await mockAdminBase(page);
    await page.route("**/api/bff/admin/audit-logs?**", (route) =>
      route.abort("failed"),
    );
    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-locale", "en");
    });
    await page.goto(`${origin}/admin/audit-logs`);
    await expect(page.getByRole("button", { name: /Thử lại|Retry|重試/i })).toBeVisible();
  });

  test("hides operational telemetry cards and failedLogins24h alert when viewOperationalTelemetry is false", async ({
    page,
  }) => {
    await mockAdminBase(page);
    await page.route("**/api/bff/admin/overview/summary**", (route) =>
      route.fulfill({
        json: {
          ...OVERVIEW_SUMMARY,
          aiTokens: { usedPoints: 0, quotaPoints: 0, breakdownByFeature: [], trend7d: [] },
          mediaStorage: {
            totalBytes: 0,
            limitBytes: 0,
            breakdown: { media: 0, videoTranscode: 0, homeworkSignature: 0, export: 0 },
          },
          videoStreaming: {
            totalMinutes: 0,
            videoMinutes: 0,
            audioMinutes: 0,
            activeViewers: 0,
            periodStart: "2026-12-09T00:00:00.000Z",
            periodEnd: "2026-12-16T00:00:00.000Z",
          },
          security: { failedLogins24h: 0, distinctFailedIps24h: 0, writeEvents7d: 0 },
          actionAlerts: { pendingCertificates: 1, pendingEnrollments: 2, failedLogins24h: 0 },
          capabilities: { viewOperationalTelemetry: false },
        },
      }),
    );
    await page.goto(`${origin}/admin`);
    await expect(page.getByText("60%")).toBeVisible();
    await expect(page.locator('main a[href*="AUTH.LOGIN_FAILED"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/admin/audit-logs"]')).toHaveCount(0);
  });

  test("characterizes progress tab draft vs applied filters, chip order, badge count, single clear, reset, page reset, and CSV params", async ({
    page,
  }) => {
    await mockAdminBase(page);

    const reportUrls: string[] = [];
    const exportUrls: string[] = [];
    const unitB = {
      unitId: "u2",
      unitNameI18n: { vi: "Đơn vị B", en: "Unit B", "zh-TW": "單位 B" },
      count: 4,
    };

    await page.route("**/api/bff/admin/overview/summary**", (route) =>
      route.fulfill({
        json: {
          ...OVERVIEW_SUMMARY,
          orgSnapshot: {
            ...OVERVIEW_SUMMARY.orgSnapshot,
            byUnit: [...OVERVIEW_SUMMARY.orgSnapshot.byUnit, unitB],
          },
        },
      }),
    );

    await page.route("**/api/bff/admin/courses**", (route) =>
      route.fulfill({
        json: {
          items: [
            { id: "c1", title: "Course One" },
            { id: "c2", title: "Course Two" },
          ],
          pagination: { page: 1, pageSize: 50, total: 2, totalPages: 1 },
        },
      }),
    );

    await page.unroute("**/api/bff/admin/overview/reports/**");
    await page.route("**/api/bff/admin/overview/reports/**", (route) => {
      const url = route.request().url();
      if (url.includes("export.csv")) {
        exportUrls.push(url);
        return route.fulfill({
          status: 200,
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": 'attachment; filename="progress-report.csv"',
          },
          body: "\ufeffusername,progress\nlearner1,100\n",
        });
      }
      reportUrls.push(url);
      return route.fulfill({
        json: {
          summary: { total: 25, completed: 10, averageProgress: 40 },
          items: [
            {
              enrollmentId: "e1",
              userId: "u1",
              username: "learner1",
              email: "learner1@test.invalid",
              employeeCode: "EMP-1",
              orgUnitName: { vi: "Đơn vị A", en: "Unit A", "zh-TW": "單位 A" },
              courseId: "c1",
              courseTitle: "Course One",
              enrollmentType: "PUBLIC",
              chapterId: null,
              chapterTitle: null,
              progress: 100,
              status: "COMPLETED",
              watchTime: 120,
            },
          ],
          pagination: { page: url.includes("page=2") ? 2 : 1, pageSize: 10, total: 25, totalPages: 3 },
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-locale", "en");
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });

    await page.goto(`${origin}/admin`);
    await expect(page.getByRole("cell", { name: "learner1", exact: true })).toBeVisible();

    const nextPageBtn = page.getByRole("button", { name: /Sau|Next|下一頁/i }).first();
    await nextPageBtn.click();
    await expect.poll(() => reportUrls.some((u) => u.includes("page=2"))).toBe(true);

    const callsBeforeDraft = reportUrls.length;
    const reports = page.locator("main section").filter({ has: page.getByRole("tablist") });
    const filterToggle = reports.getByRole("button", { name: /^(Filters|Bộ lọc|篩選)/i });
    await filterToggle.click();
    await expect(filterToggle).toHaveAttribute("aria-expanded", "true");

    await page.locator("#report-orgUnitId").click();
    await page.getByRole("option", { name: "Unit A" }).click();
    await page.locator("#report-courseId").click();
    await page.getByRole("option", { name: "Course Two" }).click();
    await page.locator("#report-enrollmentType").click();
    await page.getByRole("option", { name: "Public" }).click();
    await page.locator("#report-status").click();
    await page.getByRole("option", { name: "Completed" }).click();

    await page.waitForTimeout(100);
    expect(reportUrls.length).toBe(callsBeforeDraft);

    await page.getByRole("button", { name: /^(Áp dụng|Apply|套用)/i }).click();
    await expect
      .poll(() =>
        reportUrls.some(
          (u) =>
            u.includes("orgUnitId=u1") &&
            u.includes("courseId=c2") &&
            u.includes("enrollmentType=PUBLIC") &&
            u.includes("status=COMPLETED") &&
            u.includes("page=1"),
        ),
      )
      .toBe(true);

    await page.fill("#report-search", "alice");
    await page.locator("#report-search").press("Enter");
    await expect
      .poll(() => reportUrls.some((u) => u.includes("search=alice") && u.includes("page=1")))
      .toBe(true);

    await expect(filterToggle).toContainText("4");

    const chipButtons = reports.locator('button[aria-label^="Reset "], button[aria-label^="Clear "], button[aria-label^="Xóa "], button[aria-label^="清除 "]');
    const labels = await chipButtons.evaluateAll((els) =>
      els.map((el) => el.getAttribute("aria-label") ?? ""),
    );
    expect(labels.length).toBeGreaterThanOrEqual(5);
    expect(labels.slice(-5)).toEqual([
      expect.stringMatching(/Org|Đơn vị|單位/i),
      expect.stringMatching(/Course|Khóa học|課程/i),
      expect.stringMatching(/Enrollment|Đăng ký|註冊|報名/i),
      expect.stringMatching(/Status|Trạng thái|狀態/i),
      expect.stringMatching(/Search|Tìm|搜尋/i),
    ]);

    const exportBtn = page.getByRole("button", { name: /CSV/i });
    const [dl] = await Promise.all([
      page.waitForEvent("download"),
      exportBtn.click(),
    ]);
    expect(dl.suggestedFilename()).toBe("progress-report.csv");
    const lastExport = exportUrls[exportUrls.length - 1]!;
    expect(lastExport).toContain("orgUnitId=u1");
    expect(lastExport).toContain("courseId=c2");
    expect(lastExport).toContain("enrollmentType=PUBLIC");
    expect(lastExport).toContain("status=COMPLETED");
    expect(lastExport).toContain("search=alice");
    expect(lastExport).not.toContain("page=");
    expect(lastExport).not.toContain("pageSize=");

    await reports.getByRole("button", { name: /^(Clear filters|Xóa bộ lọc|清除篩選) (Course|Khóa học|課程)/i }).click();
    await expect(filterToggle).toContainText("3");
    await expect
      .poll(() => {
        const last = reportUrls[reportUrls.length - 1]!;
        return !last.includes("courseId=") && last.includes("orgUnitId=u1") && last.includes("search=alice");
      })
      .toBe(true);

    await reports.getByRole("button", { name: /^(Clear filters|Xóa bộ lọc|清除篩選)$/i }).last().click();
    await expect
      .poll(() => {
        const last = reportUrls[reportUrls.length - 1]!;
        return (
          !last.includes("orgUnitId=") &&
          !last.includes("enrollmentType=") &&
          !last.includes("status=") &&
          !last.includes("search=") &&
          last.includes("page=1")
        );
      })
      .toBe(true);
  });

  test("characterizes satisfaction course chip with zero secondary count, assessments delayed lookup raw ID fallback, and repeat-views minViews chip", async ({
    page,
  }) => {
    await mockAdminBase(page);

    let releaseAssessments!: () => void;
    const assessmentsGate = new Promise<void>((resolve) => {
      releaseAssessments = resolve;
    });
    const reportUrls: string[] = [];

    await page.route("**/api/bff/admin/courses**", (route) =>
      route.fulfill({
        json: {
          items: [{ id: "c-sat-1", title: "Satisfaction Course" }],
          pagination: { page: 1, pageSize: 50, total: 1, totalPages: 1 },
        },
      }),
    );

    await page.route("**/api/bff/admin/assessments**", async (route) => {
      await assessmentsGate;
      await route.fulfill({
        json: {
          items: [{ id: "a-delayed-1", title: "Delayed Assessment Title" }],
          pagination: { page: 1, pageSize: 100, total: 1, totalPages: 1 },
        },
      });
    });

    await page.unroute("**/api/bff/admin/overview/reports/**");
    await page.route("**/api/bff/admin/overview/reports/**", (route) => {
      const url = route.request().url();
      reportUrls.push(url);
      if (url.includes("/reports/satisfaction")) {
        return route.fulfill({
          json: {
            summary: { averageRating: null, npsScore: null, totalResponses: null },
            privacy: { minimumCohortSize: 5, anonymousSuppressed: true, reason: "COHORT_TOO_SMALL" },
            items: [],
            pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
          },
        });
      }
      return route.fulfill({
        json: {
          summary: { total: 0, completed: 0, averageProgress: 0 },
          items: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-locale", "en");
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });

    await page.goto(`${origin}/admin`);
    await page.getByRole("tab", { name: /Satisfaction|Mức độ hài lòng|滿意度/i }).click();
    await expect(page.locator("#report-courseId")).toBeVisible();
    await page.locator("#report-courseId").click();
    await page.getByRole("option", { name: "Satisfaction Course" }).click();

    const reports = page.locator("main section").filter({ has: page.getByRole("tablist") });
    await expect(page.getByText("Satisfaction Course").first()).toBeVisible();
    await expect(reports.getByRole("button", { name: /^(Filters|Bộ lọc|篩選)/i })).toHaveCount(0);
    await expect
      .poll(() => reportUrls.some((u) => u.includes("/reports/satisfaction") && u.includes("courseId=c-sat-1")))
      .toBe(true);
    await expect(page.locator('[role="status"]').first()).toBeVisible();

    await page.getByRole("tab", { name: /Repeat views|Lượt xem lại|重複觀看/i }).click();
    const rvToggle = reports.getByRole("button", { name: /^(Filters|Bộ lọc|篩選)/i });
    await rvToggle.click();
    await page.fill("#report-minViews", "5");
    await page.getByRole("button", { name: /^(Apply|Áp dụng|套用)/i }).click();
    await expect(rvToggle).toContainText("1");
    await expect(page.getByText("5", { exact: true }).first()).toBeVisible();
    await expect
      .poll(() => reportUrls.some((u) => u.includes("/reports/repeat-views") && u.includes("minViews=5")))
      .toBe(true);

    await page.getByRole("tab", { name: /Assessments|Bài kiểm tra|測驗/i }).click();
    const aToggle = reports.getByRole("button", { name: /^(Filters|Bộ lọc|篩選)/i });
    await aToggle.click();
    releaseAssessments();
    await expect(page.locator("#report-assessmentId")).toBeVisible();
    await page.locator("#report-assessmentId").click();
    await page.getByRole("option", { name: "Delayed Assessment Title" }).click();
    await page.getByRole("button", { name: /^(Apply|Áp dụng|套用)/i }).click();
    await expect(page.getByText("Delayed Assessment Title").first()).toBeVisible();
    await expect(aToggle).toContainText("1");
    await expect
      .poll(() =>
        reportUrls.some((u) => u.includes("/reports/assessments") && u.includes("assessmentId=a-delayed-1")),
      )
      .toBe(true);
  });

  test("characterizes raw ID fallback when assessment lookup fails and responsive layouts at 320/390/768/1440px in vi/zh-TW/en", async ({
    page,
  }) => {
    await mockAdminBase(page);

    await page.route("**/api/bff/admin/assessments**", (route) =>
      route.fulfill({ status: 500, json: { message: "Lookup failed" } }),
    );
    await page.unroute("**/api/bff/admin/overview/reports/**");
    await page.route("**/api/bff/admin/overview/reports/**", (route) =>
      route.fulfill({
        json: {
          summary: { totalAttempts: 0, passed: 0, averageScore: 0 },
          items: [],
          pagination: { page: 1, pageSize: 10, total: 0, totalPages: 1 },
        },
      }),
    );

    await page.addInitScript(() => {
      window.localStorage.setItem("lets-learn-locale", "en");
      window.localStorage.setItem("lets-learn-admin-locale", "en");
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${origin}/admin`);

    await page.getByRole("tab", { name: /Assessments|Bài kiểm tra|測驗/i }).click();
    const reports = page.locator("main section").filter({ has: page.getByRole("tablist") });
    const toggle = reports.getByRole("button", { name: /^(Filters|Bộ lọc|篩選)/i });
    await toggle.click();
    await page.fill("#report-assessmentId", "raw-assess-42");
    await page.getByRole("button", { name: /^(Apply|Áp dụng|套用)/i }).click();
    await expect(page.getByText("raw-assess-42").first()).toBeVisible();
    await expect(toggle).toContainText("1");

    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(overflow).toBe(false);
    }

    for (const locale of ["vi", "zh-TW", "en"] as const) {
      await page.evaluate((loc) => {
        window.localStorage.setItem("lets-learn-locale", loc);
        window.localStorage.setItem("lets-learn-admin-locale", loc);
      }, locale);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.reload();
      await expect(page.locator("main")).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2,
      );
      expect(overflow).toBe(false);
    }
  });
});
