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
    return { allowed: true, permissions: {} };
  }
  return { items: [], counts: { totalUnread: 0 } };
}

test("FL10 certificates center gates COURSE actions by approvalStatus", async ({ page }) => {
  test.setTimeout(45000);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Alice", role: "student", accessToken: "tok" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/learner/certificates")) {
      return route.fulfill({
        json: {
          items: [
            {
              id: "cert-app",
              source: "COURSE",
              approvalStatus: "APPROVED",
              title: "Approved Course",
              courseId: "c-app",
              courseCode: "CA1",
              courseImageUrl: null,
              issuerName: null,
              issuedAt: "2026-12-01T00:00:00Z",
              expiresAt: null,
              reviewNote: null,
              hasFile: false,
              fileName: null,
              fileMimeType: null,
              createdAt: "2026-12-01T00:00:00Z",
            },
            {
              id: "cert-pen",
              source: "COURSE",
              approvalStatus: "PENDING",
              title: "Pending Course",
              courseId: "c-pen",
              courseCode: "CP1",
              courseImageUrl: null,
              issuerName: null,
              issuedAt: null,
              expiresAt: null,
              reviewNote: null,
              hasFile: false,
              fileName: null,
              fileMimeType: null,
              createdAt: "2026-12-01T00:00:00Z",
            },
            {
              id: "cert-rej",
              source: "COURSE",
              approvalStatus: "REJECTED",
              title: "Rejected Course",
              courseId: "c-rej",
              courseCode: "CR1",
              courseImageUrl: null,
              issuerName: null,
              issuedAt: null,
              expiresAt: null,
              reviewNote: "Needs updated project",
              hasFile: false,
              fileName: null,
              fileMimeType: null,
              createdAt: "2026-12-01T00:00:00Z",
            },
          ],
          pagination: { page: 1, pageSize: 12, total: 3, totalPages: 1 },
          counts: { all: 3, course: 3, external: 0, pending: 1 },
        },
      });
    }
    if (path.endsWith("/learner/dashboard")) {
      return route.fulfill({ json: { unreadNotifications: 0, courseHistory: [] } });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(origin + "/dashboard/certificates");
  await expect(page.getByText("Approved Course")).toBeVisible({ timeout: 15000 });
  await expect(page.locator('a[href="/courses/c-app/certificate"]')).toBeVisible();
  await expect(page.locator('a[href="/courses/c-pen/certificate"]')).toHaveCount(0);
  await expect(page.locator('a[href="/courses/c-rej/certificate"]')).toHaveCount(0);
  await expect(page.getByText("Needs updated project")).toBeVisible();
});

test("FL10 course certificate PNG export, failure cleanup, and B10 course switch", async ({ page }) => {
  test.setTimeout(45000);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Alice", role: "student", accessToken: "tok" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/enrollments/c-1/certificate")) {
      return route.fulfill({
        json: {
          id: "academic-e1",
          courseId: "c-1",
          courseTitle: "Course One",
          instructorName: "Prof Bob",
          approvalStatus: "APPROVED",
          issuedAt: "2026-12-10T00:00:00Z",
          legacy: false,
        },
      });
    }
    if (path.endsWith("/enrollments/c-slow/certificate")) {
      await new Promise((r) => setTimeout(r, 800));
      return route.fulfill({
        json: {
          id: "academic-slow",
          courseId: "c-slow",
          courseTitle: "Stale Slow Course",
          instructorName: "Prof Slow",
          approvalStatus: "APPROVED",
          issuedAt: "2026-12-01T00:00:00Z",
          legacy: false,
        },
      });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.goto(origin + "/courses/c-1/certificate");
  await expect(page.getByText("Course One", { exact: true })).toBeVisible({ timeout: 15000 });

  await page.emulateMedia({ media: "print" });
  await expect(page.locator("footer")).toHaveCount(1);
  await expect(page.locator("footer")).toBeHidden();
  await expect(page.getByText("Course One", { exact: true })).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: /Tải|Download|下載/i }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("certificate-course-one.png");
  await expect(page.locator("style", { hasText: "certificate-override" })).toHaveCount(0);

  await page.evaluate(() => {
    (window as unknown as { __printed: boolean }).__printed = false;
    window.open = () => {
      const fakeWin = {
        document: {
          write: () => {},
          close: () => {},
          querySelector: () => ({ textContent: "" }),
        },
        print: () => {
          (window as unknown as { __printed: boolean }).__printed = true;
        },
      };
      return fakeWin as unknown as Window;
    };
    HTMLCanvasElement.prototype.toBlob = (cb) => cb(null);
  });
  await page.getByRole("button", { name: /Tải|Download|下載/i }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __printed: boolean }).__printed),
    )
    .toBe(true);
  await expect(page.locator("style", { hasText: "certificate-override" })).toHaveCount(0);

  await page.goto(origin + "/courses/c-slow/certificate", { waitUntil: "domcontentloaded" });
  await page.goto(origin + "/courses/c-1/certificate");
  await expect(page.getByText("Course One", { exact: true })).toBeVisible();
  await page.waitForTimeout(900);
  await expect(page.getByText("Stale Slow Course")).toHaveCount(0);
});

test("FL10 admin approvals self-review guard, 409 dialog close, and ambiguous timeout", async ({ page }) => {
  test.setTimeout(45000);
  let mode: "conflict" | "timeout" = "conflict";
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "admin1", name: "Admin", role: "admin", accessToken: "tok" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/admin/certificates/settings")) {
      return route.fulfill({ json: { autoIssueCertificates: false } });
    }
    if (path.endsWith("/admin/certificates/templates") || path.endsWith("/admin/certificates/survey-templates")) {
      return route.fulfill({ json: [] });
    }
    if (path.endsWith("/admin/certificates/approvals")) {
      return route.fulfill({
        json: {
          items: [
            {
              id: "cert-self",
              organizationId: "default-academic",
              userId: "admin1",
              user: { id: "admin1", username: "admin1", email: "admin@test.invalid", firstName: "Admin", lastName: "One" },
              courseId: "c1",
              courseTitle: "Self Course",
              approvalStatus: "PENDING",
              approvedById: null,
              reviewedAt: null,
              reviewNote: null,
              issuedAt: null,
              expiresAt: null,
              isSelf: true,
            },
            {
              id: "cert-other",
              organizationId: "default-academic",
              userId: "u2",
              user: { id: "u2", username: "learner2", email: "l2@test.invalid", firstName: "Learner", lastName: "Two" },
              courseId: "c2",
              courseTitle: "Other Course",
              approvalStatus: "PENDING",
              approvedById: null,
              reviewedAt: null,
              reviewNote: null,
              issuedAt: null,
              expiresAt: null,
              isSelf: false,
            },
          ],
          pagination: { page: 1, pageSize: 20, total: 2, totalPages: 1 },
          counts: { PENDING: 2, APPROVED: 0, REJECTED: 0 },
        },
      });
    }
    if (path.endsWith("/approve")) {
      if (mode === "conflict") {
        return route.fulfill({ status: 409, json: { message: "Certificate is already reviewed" } });
      }
      return route.abort("failed");
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.goto(origin + "/admin/certificates");
  await page.getByRole("tab", { name: /Duyệt|Approvals|審核/i }).click();
  await expect(page.getByText("Self Course")).toBeVisible({ timeout: 15000 });
  const approveButtons = page.getByRole("button", { name: /^(Duyệt|Approve|核准)$/i });
  await expect(approveButtons).toHaveCount(1);

  await approveButtons.first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^(Duyệt|Approve|核准)$/i }).click();
  await expect(dialog).toHaveCount(0);

  mode = "timeout";
  await approveButtons.first().click();
  const dialog2 = page.getByRole("dialog");
  await dialog2.getByRole("button", { name: /^(Duyệt|Approve|核准)$/i }).click();
  await expect(page.getByText(/Không xác định được kết quả|Uncertain outcome|無法確認結果/i)).toBeVisible();
});

test("FL10 organization certificate loading state fits 320px viewport", async ({ page }) => {
  test.setTimeout(30000);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Alice", role: "student", accessToken: "tok" },
        accessToken: "tok",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    return route.abort();
  });

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(origin + "/organizations/org-1/certificates/cert-1", {
    waitUntil: "domcontentloaded",
  });
  if (process.env.NEXT_PUBLIC_PRIVATE_ORGANIZATIONS_ENABLED === "true") {
    await expect(page.locator('[aria-busy="true"]').first()).toBeVisible({ timeout: 15000 });
  } else {
    await expect(page.getByRole("link", { name: /Khóa học|Courses|課程/i })).toBeVisible({ timeout: 15000 });
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
