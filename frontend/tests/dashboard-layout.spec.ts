import { expect, test, type Locator, type Page } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

const user = {
  id: "b8e1edb1-526e-4fe1-a7a8-acd3141c923f",
  name: "Minh Admin",
  username: "minh",
  role: "admin",
  createdAt: "2026-01-01T00:00:00Z",
};

function buildDashboardPayload(
  variant: "low" | "high" | "mobile-empty",
) {
  const baseCourses = [
    {
      courseId: "c1111111-1111-4111-8111-111111111111",
      title: "Data Analysis Essentials",
      code: "DA-101",
      imageUrl: null,
      status: "NOT_STARTED",
      progress: 0,
      dueAt: null,
      overdue: false,
      dueSoon: false,
      nextLessonId: "l1",
      lessonCount: 4,
      completedLessonCount: 0,
    },
    {
      courseId: "c2222222-2222-4222-8222-222222222222",
      title: "Python for Everyday Automation",
      code: "PY-102",
      imageUrl: null,
      status: "IN_PROGRESS",
      progress: 25,
      dueAt: "2026-12-30T00:00:00Z",
      overdue: false,
      dueSoon: true,
      nextLessonId: "l2",
      lessonCount: 4,
      completedLessonCount: 1,
    },
  ];

  const extraCourses =
    variant === "high"
      ? Array.from({ length: 3 }, (_, index) => ({
          courseId: `c3333333-3333-4333-8333-33333333330${index}`,
          title: `Operational Compliance Module ${index + 1}`,
          code: `OC-20${index + 1}`,
          imageUrl: null,
          status: index === 0 ? "COMPLETED" : "IN_PROGRESS",
          progress: index === 0 ? 100 : 60,
          dueAt: "2026-12-25T00:00:00Z",
          overdue: false,
          dueSoon: false,
          nextLessonId: "l3",
          lessonCount: 5,
          completedLessonCount: index === 0 ? 5 : 3,
        }))
      : [];

  const allCourses = [...baseCourses, ...extraCourses];

  const mandatoryCourses =
    variant === "high"
      ? allCourses.slice(0, 4)
      : variant === "low"
        ? [baseCourses[0]]
        : [];

  const assessments =
    variant === "high"
      ? [
          {
            id: "a1111111-1111-4111-8111-111111111111",
            title: "Quiz 1",
            courseId: baseCourses[0].courseId,
            courseTitle: baseCourses[0].title,
            chapterTitle: "Clean and Validate Your Dataset",
            chapterOrder: 2,
            placement: "CHAPTER",
            status: "NOT_STARTED",
            overdue: false,
            questionCount: 2,
            totalPoints: 20,
            timeLimitMinutes: 30,
            attemptCount: 0,
            allowRetake: true,
            availableFrom: null,
            dueAt: null,
            bestScore: null,
            passScore: 0,
            graded: true,
          },
          {
            id: "a2222222-2222-4222-8222-222222222222",
            title: "Midterm Checkpoint",
            courseId: baseCourses[1].courseId,
            courseTitle: baseCourses[1].title,
            chapterTitle: "Loops and File Streams",
            chapterOrder: 1,
            placement: "CHAPTER",
            status: "IN_PROGRESS",
            overdue: false,
            questionCount: 10,
            totalPoints: 100,
            timeLimitMinutes: 45,
            attemptCount: 1,
            allowRetake: true,
            availableFrom: null,
            dueAt: "2026-12-22T00:00:00Z",
            bestScore: null,
            passScore: 70,
            graded: true,
          },
          {
            id: "a3333333-3333-4333-8333-333333333333",
            title: "Final Competency Test",
            courseId: baseCourses[1].courseId,
            courseTitle: baseCourses[1].title,
            chapterTitle: null,
            chapterOrder: null,
            placement: "POST_COURSE",
            status: "PASSED",
            overdue: false,
            questionCount: 15,
            totalPoints: 100,
            timeLimitMinutes: 60,
            attemptCount: 1,
            allowRetake: false,
            availableFrom: null,
            dueAt: null,
            bestScore: 92,
            passScore: 80,
            graded: true,
          },
        ]
      : [
          {
            id: "a1111111-1111-4111-8111-111111111111",
            title: "Quiz 1",
            courseId: baseCourses[0].courseId,
            courseTitle: baseCourses[0].title,
            chapterTitle: "Clean and Validate Your Dataset",
            chapterOrder: 2,
            placement: "CHAPTER",
            status: "NOT_STARTED",
            overdue: false,
            questionCount: 2,
            totalPoints: 20,
            timeLimitMinutes: 30,
            attemptCount: 0,
            allowRetake: true,
            availableFrom: null,
            dueAt: null,
            bestScore: null,
            passScore: 0,
            graded: true,
          },
        ];

  const pendingHomework =
    variant === "high"
      ? [
          {
            assignmentId: "h1111111-1111-4111-8111-111111111111",
            courseId: baseCourses[0].courseId,
            courseTitle: baseCourses[0].title,
            lessonTitle: "Data Cleaning Workbook",
            lessonOrder: 1,
            requiredForCompletion: true,
            title: "Submit cleaned CSV report",
            status: "RETURNED",
            dueAt: "2026-12-20T17:00:00Z",
            resubmitDueAt: "2026-12-21T17:00:00Z",
            reviewNote: "Please include the summary tab.",
          },
          {
            assignmentId: "h2222222-2222-4222-8222-222222222222",
            courseId: baseCourses[1].courseId,
            courseTitle: baseCourses[1].title,
            lessonTitle: null,
            lessonOrder: null,
            requiredForCompletion: false,
            title: "Automation script reflection",
            status: "NOT_STARTED",
            dueAt: "2026-12-28T17:00:00Z",
            resubmitDueAt: null,
            reviewNote: null,
          },
        ]
      : [];

  const skillDistribution =
    variant === "high"
      ? [
          {
            tagId: "t1",
            nameI18n: { en: "Digital Literacy", vi: "Kỹ năng số" },
            courseCount: 3,
            completedCount: 1,
            percent: 50,
          },
          {
            tagId: "t2",
            nameI18n: { en: "Data Governance", vi: "Quản trị dữ liệu" },
            courseCount: 2,
            completedCount: 1,
            percent: 75,
          },
          {
            tagId: "t3",
            nameI18n: { en: "Process Automation", vi: "Tự động hóa" },
            courseCount: 1,
            completedCount: 0,
            percent: 25,
          },
          {
            tagId: "t4",
            nameI18n: { en: "Quality Assurance", vi: "Đảm bảo chất lượng" },
            courseCount: 2,
            completedCount: 2,
            percent: 100,
          },
        ]
      : [
          {
            tagId: "t1",
            nameI18n: { en: "Digital Literacy", vi: "Kỹ năng số" },
            courseCount: 1,
            completedCount: 0,
            percent: 50,
          },
        ];

  return {
    learner: {
      ...user,
      firstName: "Minh",
      lastName: "Admin",
      orgUnitNameI18n: { en: "Headquarters", vi: "Trụ sở chính" },
      roleNamesI18n: [{ en: "Administrator", vi: "Quản trị viên" }],
    },
    todayFocus: {
      type: variant === "high" ? "RETURNED_HOMEWORK" : "ALL_CLEAR",
      title: variant === "high" ? "Submit cleaned CSV report" : "All clear",
      subtitle: "",
      href: variant === "high" ? "/dashboard/assessments?tab=homework" : "/courses",
    },
    kpis: {
      totalStudyHours: variant === "high" ? 12 : 0,
      mandatoryTotal: mandatoryCourses.length,
      mandatoryCompleted: 0,
      mandatoryOverdue: 0,
      enrolledTotal: allCourses.length,
      completedTotal: variant === "high" ? 1 : 0,
    },
    mandatoryGroups:
      mandatoryCourses.length > 0
        ? [
            {
              key: "role:admin",
              sourceType: "ROLE",
              labelI18n: { en: "Administrator", vi: "Quản trị viên" },
              completedCount: 0,
              totalCount: mandatoryCourses.length,
              courses: mandatoryCourses,
            },
          ]
        : [],
    mandatoryByDue: mandatoryCourses,
    courseHistory: allCourses.map((course, index) => ({
      courseId: course.courseId,
      title: course.title,
      code: course.code,
      imageUrl: null,
      progress: course.progress,
      status: course.status,
      enrolledAt: `2026-12-0${index + 1}T00:00:00Z`,
      nextLessonId: course.nextLessonId,
      lessonCount: course.lessonCount,
      completedLessonCount: course.completedLessonCount,
    })),
    skillDistribution,
    pendingHomework,
    assessments,
    unreadNotifications: 4,
  };
}

async function setupDashboardMocks(
  page: Page,
  variant: "low" | "high" | "mobile-empty",
  theme: "light" | "dark" = "light",
) {
  await page.addInitScript(
    ({ themeValue }) => {
      localStorage.setItem("lets-learn-admin-locale", "en");
      localStorage.setItem("theme", themeValue);
    },
    { themeValue: theme },
  );

  await page.route("**/*", (route) => {
    const request = route.request();
    if (
      ["fetch", "xhr"].includes(request.resourceType()) &&
      new URL(request.url()).origin !== origin
    ) {
      return route.fulfill({ json: {} });
    }
    return route.continue();
  });

  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: { user, accessToken: "test", expires: "2099-01-01T00:00:00Z" },
    }),
  );

  await page.route("**/users/profile", (route) => route.fulfill({ json: user }));

  await page.route("**/learner/dashboard", (route) =>
    route.fulfill({ json: buildDashboardPayload(variant) }),
  );

  await page.route("**/learner/my-courses*", (route) =>
    route.fulfill({
      json: {
        kind: "program",
        items: [],
        pagination: { page: 1, pageSize: 20, total: 0, totalPages: 1 },
        counts: {
          ALL: 0,
          IN_PROGRESS: 0,
          COMPLETED: 0,
          NOT_STARTED: 0,
          coursesTotal: 0,
          programsTotal: 0,
        },
      },
    }),
  );
}

function getDashboardLocators(page: Page) {
  const main = page.locator("main#main-content");
  return {
    main,
    container: main.locator(".container-page"),
    todayFocus: main
      .locator(".interactive-card")
      .filter({ has: page.getByText("Today’s focus", { exact: true }) })
      .first(),
    mandatory: page.locator("#mandatory-courses"),
    homework: main
      .locator("div.rounded-xl.border.bg-card")
      .filter({ has: page.getByText("Homework to submit", { exact: true }) })
      .first(),
    assessments: page.locator("#assessments"),
    history: page.locator("#course-history"),
    skills: main
      .locator("div.rounded-xl.bg-card")
      .filter({ has: page.getByRole("heading", { name: "Skill distribution" }) })
      .first(),
    mobileHistory: main
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Recent enrollments" }) })
      .first(),
    footer: page.locator("footer"),
    mobileBottomNav: page.locator("nav[data-mobile-bottom-nav]"),
  };
}

async function getBox(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!;
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);
}

async function maybeCapture(page: Page, filename: string) {
  const dir = process.env.CAPTURE_DASHBOARD_SHOTS_DIR;
  if (!dir) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({
    path: `${dir}/${filename}`,
    fullPage: true,
    animations: "disabled",
  });
}

for (const width of [1024, 1280, 1440]) {
  test(`desktop low-data layout at ${width}px keeps 2:1 columns, 24px gaps, and sticky footer`, async ({
    page,
  }) => {
    await setupDashboardMocks(page, "low", "light");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/dashboard`);

    const loc = getDashboardLocators(page);
    await expect(loc.todayFocus).toBeVisible();
    await expect(loc.mandatory).toBeVisible();
    await expect(loc.history).toBeVisible();
    await expect(loc.assessments).toBeVisible();
    await expect(loc.skills).toBeVisible();
    await expect(loc.homework).toHaveCount(0);

    const todayBox = await getBox(loc.todayFocus);
    const mandatoryBox = await getBox(loc.mandatory);
    const historyBox = await getBox(loc.history);
    const assessmentsBox = await getBox(loc.assessments);
    const skillsBox = await getBox(loc.skills);
    const footerBox = await getBox(loc.footer);

    expect(assessmentsBox.x).toBeGreaterThan(todayBox.x + todayBox.width);
    expect(Math.abs(todayBox.x - mandatoryBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(todayBox.x - historyBox.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(assessmentsBox.x - skillsBox.x)).toBeLessThanOrEqual(1);

    if (width >= 1280) {
      const ratio = todayBox.width / assessmentsBox.width;
      expect(ratio).toBeGreaterThanOrEqual(1.9);
      expect(ratio).toBeLessThanOrEqual(2.1);
    } else {
      expect(assessmentsBox.width).toBeGreaterThanOrEqual(320);
    }

    expect(Math.abs(mandatoryBox.y - (todayBox.y + todayBox.height) - 24)).toBeLessThanOrEqual(2);
    expect(Math.abs(historyBox.y - (mandatoryBox.y + mandatoryBox.height) - 24)).toBeLessThanOrEqual(2);
    expect(Math.abs(skillsBox.y - (assessmentsBox.y + assessmentsBox.height) - 24)).toBeLessThanOrEqual(2);

    const paddingBottom = await loc.container.evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).paddingBottom),
    );
    expect(paddingBottom).toBe(24);
    const footerPaddingBottom = await loc.footer.evaluate((el) =>
      Number.parseFloat(getComputedStyle(el).paddingBottom),
    );
    expect(footerPaddingBottom).toBe(16);
    expect(footerBox.y + footerBox.height).toBeGreaterThanOrEqual(899);

    await assertNoHorizontalOverflow(page);
    if (width === 1280) {
      await maybeCapture(page, "desktop-1280-low-light.png");
    }
  });
}

test("desktop high-data layout at 1280px keeps 24px gaps on both columns", async ({
  page,
}) => {
  await setupDashboardMocks(page, "high", "light");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${origin}/dashboard`);

  const loc = getDashboardLocators(page);
  await expect(loc.homework).toBeVisible();
  await expect(loc.assessments).toBeVisible();
  await expect(loc.skills).toBeVisible();

  const todayBox = await getBox(loc.todayFocus);
  const mandatoryBox = await getBox(loc.mandatory);
  const historyBox = await getBox(loc.history);
  const homeworkBox = await getBox(loc.homework);
  const assessmentsBox = await getBox(loc.assessments);
  const skillsBox = await getBox(loc.skills);

  expect(Math.abs(mandatoryBox.y - (todayBox.y + todayBox.height) - 24)).toBeLessThanOrEqual(2);
  expect(Math.abs(historyBox.y - (mandatoryBox.y + mandatoryBox.height) - 24)).toBeLessThanOrEqual(2);
  expect(Math.abs(assessmentsBox.y - (homeworkBox.y + homeworkBox.height) - 24)).toBeLessThanOrEqual(2);
  expect(Math.abs(skillsBox.y - (assessmentsBox.y + assessmentsBox.height) - 24)).toBeLessThanOrEqual(2);

  await assertNoHorizontalOverflow(page);
  await maybeCapture(page, "desktop-1280-high-light.png");
});

for (const width of [768, 1023]) {
  for (const variant of ["low", "high"] as const) {
    test(`tablet ${variant}-data layout at ${width}px stacks 1 column with 16px gaps and priority order`, async ({
      page,
    }) => {
      await setupDashboardMocks(page, variant, "light");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${origin}/dashboard`);

      const loc = getDashboardLocators(page);
      await expect(loc.todayFocus).toBeVisible();
      await expect(loc.mandatory).toBeVisible();
      await expect(loc.assessments).toBeVisible();
      await expect(loc.history).toBeVisible();
      await expect(loc.skills).toBeVisible();

      const orderedBoxes = [
        await getBox(loc.todayFocus),
        await getBox(loc.mandatory),
      ];

      if (variant === "high") {
        await expect(loc.homework).toBeVisible();
        orderedBoxes.push(await getBox(loc.homework));
      } else {
        await expect(loc.homework).toHaveCount(0);
      }

      orderedBoxes.push(
        await getBox(loc.assessments),
        await getBox(loc.history),
        await getBox(loc.skills),
      );

      for (let i = 0; i < orderedBoxes.length; i += 1) {
        expect(Math.abs(orderedBoxes[i].x - orderedBoxes[0].x)).toBeLessThanOrEqual(1);
        expect(Math.abs(orderedBoxes[i].width - orderedBoxes[0].width)).toBeLessThanOrEqual(2);
        if (i > 0) {
          const prev = orderedBoxes[i - 1];
          const curr = orderedBoxes[i];
          const gap = curr.y - (prev.y + prev.height);
          expect(Math.abs(gap - 16)).toBeLessThanOrEqual(2);
        }
      }

      const paddingBottom = await loc.container.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).paddingBottom),
      );
      expect(paddingBottom).toBe(24);
      await assertNoHorizontalOverflow(page);

      if (width === 768 && variant === "low") {
        await maybeCapture(page, "tablet-768-low-light.png");
      }
      if (width === 768 && variant === "high") {
        await maybeCapture(page, "tablet-768-high-light.png");
      }
    });
  }
}

for (const width of [768, 1280]) {
  test(`dark mode preserves dashboard spacing and no overflow at ${width}px`, async ({
    page,
  }) => {
    await setupDashboardMocks(page, "low", "dark");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${origin}/dashboard`);

    const loc = getDashboardLocators(page);
    await expect(loc.skills).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/dark/);

    const mandatoryBox = await getBox(loc.mandatory);
    const assessmentsBox = await getBox(loc.assessments);
    const historyBox = await getBox(loc.history);
    const skillsBox = await getBox(loc.skills);

    if (width >= 1024) {
      expect(Math.abs(skillsBox.y - (assessmentsBox.y + assessmentsBox.height) - 24)).toBeLessThanOrEqual(2);
    } else {
      expect(Math.abs(assessmentsBox.y - (mandatoryBox.y + mandatoryBox.height) - 16)).toBeLessThanOrEqual(2);
      expect(Math.abs(historyBox.y - (assessmentsBox.y + assessmentsBox.height) - 16)).toBeLessThanOrEqual(2);
    }

    await assertNoHorizontalOverflow(page);
    if (width === 1280) {
      await maybeCapture(page, "desktop-1280-low-dark.png");
    }
  });
}

for (const width of [390, 767]) {
  for (const variant of ["mobile-empty", "high"] as const) {
    test(`mobile ${variant} layout at ${width}px keeps 16px gaps, zero empty void above footer, and bottom-nav clearance`, async ({
      page,
    }) => {
      await setupDashboardMocks(page, variant, "light");
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`${origin}/dashboard`);

      const loc = getDashboardLocators(page);
      await expect(loc.todayFocus).toBeVisible();
      await expect(loc.assessments).toBeVisible();
      await expect(loc.mobileHistory).toBeVisible();
      await expect(loc.skills).toBeVisible();
      await expect(loc.mobileBottomNav).toBeVisible();

      const orderedBoxes = [await getBox(loc.todayFocus)];
      if (variant === "high") {
        await expect(loc.mandatory).toBeVisible();
        await expect(loc.homework).toBeVisible();
        orderedBoxes.push(await getBox(loc.mandatory), await getBox(loc.homework));
      } else {
        await expect(loc.mandatory).toHaveCount(0);
        await expect(loc.homework).toHaveCount(0);
      }

      orderedBoxes.push(
        await getBox(loc.assessments),
        await getBox(loc.mobileHistory),
        await getBox(loc.skills),
      );

      for (let i = 0; i < orderedBoxes.length; i += 1) {
        expect(Math.abs(orderedBoxes[i].x - orderedBoxes[0].x)).toBeLessThanOrEqual(1);
        expect(Math.abs(orderedBoxes[i].width - orderedBoxes[0].width)).toBeLessThanOrEqual(2);
        if (i > 0) {
          const prev = orderedBoxes[i - 1];
          const curr = orderedBoxes[i];
          const gap = curr.y - (prev.y + prev.height);
          expect(Math.abs(gap - 16)).toBeLessThanOrEqual(2);
        }
      }

      const skillsBox = orderedBoxes[orderedBoxes.length - 1];
      const footerBox = await getBox(loc.footer);
      const navBox = await getBox(loc.mobileBottomNav);
      const gapBeforeFooter = footerBox.y - (skillsBox.y + skillsBox.height);
      expect(Math.abs(gapBeforeFooter - 16)).toBeLessThanOrEqual(2);

      const footerPaddingBottom = await loc.footer.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).paddingBottom),
      );
      expect(footerPaddingBottom).toBeGreaterThanOrEqual(76);
      expect(footerBox.height).toBeGreaterThan(navBox.height);

      await assertNoHorizontalOverflow(page);
      if (width === 390 && variant === "mobile-empty") {
        await maybeCapture(page, "mobile-390-empty-light.png");
      }
      if (width === 390 && variant === "high") {
        await maybeCapture(page, "mobile-390-high-light.png");
      }
    });
  }
}

test("mobile dark mode at 390px preserves 16px gaps and footer clearance", async ({
  page,
}) => {
  await setupDashboardMocks(page, "mobile-empty", "dark");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/dashboard`);

  const loc = getDashboardLocators(page);
  await expect(loc.skills).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);

  const skillsBox = await getBox(loc.skills);
  const footerBox = await getBox(loc.footer);
  expect(Math.abs(footerBox.y - (skillsBox.y + skillsBox.height) - 16)).toBeLessThanOrEqual(2);

  await assertNoHorizontalOverflow(page);
  await maybeCapture(page, "mobile-390-empty-dark.png");
});

async function mockInbox(page: Page) {
  const id = "b1111111-1111-4111-8111-111111111111";
  let reads = 0;
  await page.route("**/learner/notifications?*", (route) => route.fulfill({
    json: {
      items: [{
        id, kind: "GENERAL", subject: "Team meeting", message: "Weekly update",
        readAt: reads ? "2026-12-10T04:01:00Z" : null, createdAt: "2026-12-09T04:01:00Z",
      }],
      pagination: { page: 1, totalPages: 1, pageSize: 12, total: 1 },
      counts: { all: 1, unread: reads ? 0 : 1, totalUnread: reads ? 0 : 1 },
    },
  }));
  await page.route("**/learner/notifications/" + id + "/read", (route) => {
    reads++;
    return route.fulfill({ json: {} });
  });
  return () => reads;
}

test.describe("mobile inbox", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 800 } });

  for (const theme of ["light", "dark"] as const) {
    test("touch feedback and mark read " + theme, async ({ page }) => {
      await setupDashboardMocks(page, "high", theme);
      const reads = await mockInbox(page);
      await page.goto(origin + "/dashboard/notifications");
      const row = page.locator("main article.interactive-row").first();
      const trigger = row.locator('[aria-haspopup="menu"]');
      const item = page.getByRole("menuitem");
      const background = (target: Locator) => target.evaluate((node) => getComputedStyle(node).backgroundColor);
      await expect(trigger).toBeVisible();
      const idle = await background(trigger);
      await trigger.tap();
      await expect(item).toBeVisible();
      await expect(trigger).not.toHaveCSS("background-color", idle);
      await expect(trigger).not.toHaveCSS("background-color", await background(row));
      await expect(item).toHaveCSS("min-height", "44px");
      await assertNoHorizontalOverflow(page);
      await page.keyboard.press("Escape");
      await expect(trigger).toHaveCSS("background-color", idle);
      expect(reads()).toBe(0);
      await trigger.tap();
      await item.tap();
      await expect(trigger).toHaveCount(0);
      expect(reads()).toBe(1);
      await expect(row).toBeVisible();
    });
  }
});

async function checkRowButton(row: Locator, action: Locator) {
  const background = (target: Locator) => target.evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
    return getComputedStyle(element).backgroundColor;
  });
  const mouse = row.page().mouse;
  await mouse.move(1, 1);
  const initial = await background(action);
  await row.hover({ position: { x: 24, y: 24 } });
  const rowColor = await background(row);
  const idle = await background(action);
  await action.hover();
  const hovered = await background(action);
  expect(hovered).not.toBe(rowColor);
  expect(hovered).not.toBe(idle);
  await mouse.move(1, 1);
  await expect(action).toHaveCSS("background-color", initial);
}

for (const theme of ["light", "dark"] as const) {
  test("dashboard and catalog interactions " + theme, async ({ page }) => {
    await setupDashboardMocks(page, "high", theme);
    await page.route("**/learner/catalog*", (route) => route.fulfill({
      json: {
        items: [{
          id: "c1111111-1111-4111-8111-111111111111",
          kind: "course", title: "Data Analysis Essentials", description: "",
          tags: [], lessonCount: 8, enrollmentCount: 20, enrolled: false,
        }],
        counts: { all: 1, course: 1, program: 0, enrolled: 0, available: 1 },
        pagination: { page: 1, totalPages: 1, pageSize: 12, total: 1 },
      },
    }));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.route("**/organizations", (route) =>
      route.request().resourceType() === "document"
        ? route.continue()
        : route.fulfill({
            json: [{
              id: "b1111111-1111-4111-8111-111111111111", name: "Academic Learning",
              role: "member", mode: "academic", timezone: "Asia/Saigon", modules: [],
            }],
          }),
    );
    await page.route("**/learner/my-courses*", (route) => route.fulfill({
      json: {
        kind: "course",
        items: [{
          kind: "course", courseId: "c1111111-1111-4111-8111-111111111111",
          title: "Python for Everyday Automation", code: "PYT-101", status: "NOT_STARTED",
          progress: 0, completedLessonCount: 0, lessonCount: 4, imageUrl: null,
        }],
        pagination: { page: 1, totalPages: 1, pageSize: 12, total: 1 },
        counts: { ALL: 1, NOT_STARTED: 1, COMPLETED: 0, IN_PROGRESS: 0, coursesTotal: 1, programsTotal: 0 },
      },
    }));
    await mockInbox(page);
    await page.goto(origin + "/dashboard/notifications");
    const notice = page.locator("main .interactive-row").first();
    await checkRowButton(notice, notice.locator('[data-slot="button"]'));
    for (const path of ["/dashboard", "/dashboard/courses", "/organizations", "/courses"]) {
      await page.goto(origin + path);
      const card = page.locator("main .interactive-card").first();
      await expect(card).toBeVisible();
      if (path !== "/dashboard") {
        const footer = card.locator('[data-slot="card-footer-action"]');
        await expect(footer).toHaveCSS("border-top-width", "1px");
        await expect(footer).toHaveCSS("padding-top", "12px");
        const action = footer.locator(":scope > :last-child");
        await expect(action).toHaveCSS("font-size", "12px");
        await expect(action).toHaveCSS("font-weight", "600");
        await expect(action).toHaveCSS("gap", "4px");
        await expect(action.locator("svg")).toHaveCount(1);
        await expect(action.locator("svg.lucide-arrow-right")).toHaveCSS("width", "14px");
        await expect(action).toHaveCSS("text-underline-offset", "4px");
        await page.mouse.move(1, 1);
        await expect(action).toHaveCSS("text-decoration-line", "none");
        await action.hover();
        await expect(action).toHaveCSS("text-decoration-line", "underline");
        await expect.poll(() => action.evaluate((node) =>
          Math.abs(node.getBoundingClientRect().right - node.parentElement!.getBoundingClientRect().right),
        )).toBeLessThan(1);
        await page.mouse.move(1, 1);
        await expect(action).toHaveCSS("text-decoration-line", "none");
        await expect(card).toHaveCSS("translate", "none");
        await expect(card.locator("a a")).toHaveCount(0);
      }
      const arrow = card.locator("svg.lucide-arrow-right").first();
      const shadow = await card.evaluate((node) => getComputedStyle(node).boxShadow);
      await card.hover();
      await expect(card).toHaveCSS("translate", "0px -2px");
      await expect(card).not.toHaveCSS("box-shadow", shadow);
      await expect(arrow).toHaveCSS("translate", "2px");
      await page.mouse.move(1, 1);
      await expect(card).toHaveCSS("box-shadow", shadow);
      await expect(card).toHaveCSS("translate", "none");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await card.hover();
      await expect(card).not.toHaveCSS("box-shadow", shadow);
      await expect(card).toHaveCSS("translate", "none");
      await expect(arrow).toHaveCSS("translate", "none");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      if (path === "/dashboard/courses") {
        await page.locator("main button[aria-pressed]:has(svg.lucide-list)").click();
        const course = page.locator("main .interactive-row").first();
        await checkRowButton(course, course.locator('a[data-slot="button"]'));
      }
      if (path === "/courses") {
        await expect(card.locator("a")).toHaveCount(1);
        await expect.poll(() => card.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return document.elementFromPoint(box.x + 20, box.y + 20)?.closest("a") === node.querySelector("a");
        })).toBe(true);
      }
      if (path === "/dashboard") {
        const target = await card.locator("a").getAttribute("href");
        await card.click({ position: { x: 20, y: 20 } });
        await expect(page).toHaveURL(new URL(target!, origin).href);
      }
    }
    const pill = page.locator('main button[aria-pressed="false"]').first();
    await pill.hover();
    await expect(pill).toHaveCSS("translate", "0px -1px");
    await page.mouse.down();
    await expect(pill).toHaveCSS("scale", "0.97");
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await pill.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(pill).toHaveCSS("outline-width", "2px");
    await page.setViewportSize({ width: 767, height: 900 });
    const row = page.locator("main .interactive-row").first();
    await expect(row).toBeVisible();
    const background = await row.evaluate((node) => getComputedStyle(node).backgroundColor);
    await row.hover();
    await expect(row).not.toHaveCSS("background-color", background);
    await expect(row).toHaveCSS("translate", "none");
  });
}
