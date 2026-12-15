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

test("FL11 external certificate validation, uncertain outcome, delete confirm, and PDF Blob preview", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    (window as unknown as { __openedUrls: string[]; __revokedUrls: string[] }).__openedUrls = [];
    (window as unknown as { __openedUrls: string[]; __revokedUrls: string[] }).__revokedUrls = [];
    window.open = ((url?: string | URL) => {
      (window as unknown as { __openedUrls: string[] }).__openedUrls.push(String(url ?? ""));
      return null;
    }) as typeof window.open;
    const origRevoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      (window as unknown as { __revokedUrls: string[] }).__revokedUrls.push(url);
      origRevoke(url);
    };
  });

  const currentUser = { id: "u1", name: "Alice", role: "student", accessToken: "tok1" };
  let uploadCalls = 0;
  let deleteCalls = 0;
  let dashboardCalls = 0;
  let certificationsEnabled = true;
  let listItems = [
    {
      id: "ext-pending",
      source: "EXTERNAL",
      approvalStatus: "PENDING",
      title: "Pending External Cert",
      courseId: null,
      courseCode: null,
      courseImageUrl: null,
      issuerName: "Google",
      issuedAt: "2026-10-01T00:00:00Z",
      expiresAt: null,
      reviewNote: null,
      hasFile: true,
      fileName: "cert.pdf",
      fileMimeType: "application/pdf",
      createdAt: "2026-10-01T00:00:00Z",
    },
    {
      id: "ext-approved",
      source: "EXTERNAL",
      approvalStatus: "APPROVED",
      title: "Approved External Cert",
      courseId: null,
      courseCode: null,
      courseImageUrl: null,
      issuerName: "AWS",
      issuedAt: "2026-09-01T00:00:00Z",
      expiresAt: null,
      reviewNote: null,
      hasFile: true,
      fileName: "aws.pdf",
      fileMimeType: "application/pdf",
      createdAt: "2026-09-01T00:00:00Z",
    },
  ];

  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: currentUser,
        accessToken: currentUser.accessToken,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );

  await page.route("**/api/bff/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    if (path.endsWith("/learner/dashboard")) {
      dashboardCalls += 1;
      return route.fulfill({
        json: {
          unreadNotifications: 0,
          courseHistory: [],
        },
      });
    }
    if (path.endsWith("/learner/certificates") && req.method() === "GET") {
      return route.fulfill({
        json: {
          items: listItems,
          pagination: { page: 1, pageSize: 12, total: listItems.length, totalPages: 1 },
          counts: {
            all: listItems.length,
            course: 0,
            external: listItems.length,
            pending: listItems.filter((i) => i.approvalStatus === "PENDING").length,
          },
          certificationsEnabled,
        },
      });
    }
    if (path.endsWith("/learner/certificates/external") && req.method() === "POST") {
      uploadCalls += 1;
      if (uploadCalls === 1) {
        await new Promise((r) => setTimeout(r, 250));
        return route.abort("timedout");
      }
      listItems = [
        ...listItems,
        {
          id: "ext-new",
          source: "EXTERNAL",
          approvalStatus: "PENDING",
          title: "New Cert",
          courseId: null,
          courseCode: null,
          courseImageUrl: null,
          issuerName: "Meta",
          issuedAt: "2026-11-01T00:00:00Z",
          expiresAt: null,
          reviewNote: null,
          hasFile: true,
          fileName: "meta.pdf",
          fileMimeType: "application/pdf",
          createdAt: "2026-11-01T00:00:00Z",
        },
      ];
      return route.fulfill({ status: 201, json: { id: "ext-new" } });
    }
    if (path.endsWith("/learner/certificates/ext-pending/file")) {
      return route.fulfill({
        status: 200,
        contentType: "application/pdf",
        body: Buffer.from("%PDF-1.7\n"),
      });
    }
    if (path.endsWith("/learner/certificates/ext-pending") && req.method() === "DELETE") {
      deleteCalls += 1;
      listItems = listItems.filter((i) => i.id !== "ext-pending");
      return route.fulfill({ json: { deleted: true } });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${origin}/dashboard/certificates`);
  await expect(page.getByText("Pending External Cert")).toBeVisible();
  await expect(page.getByText("Approved External Cert")).toBeVisible();

  const approvedCard = page.locator("div.group", { hasText: "Approved External Cert" }).first();
  await expect(approvedCard.getByRole("button", { name: /Delete|Xóa|刪除/ })).toHaveCount(0);

  await page.getByRole("button", { name: /View file|Xem tệp|檢視檔案/ }).first().click();
  await page.waitForFunction(() => (window as unknown as { __openedUrls: string[] }).__openedUrls.length === 1);
  const opened = await page.evaluate(() => (window as unknown as { __openedUrls: string[] }).__openedUrls[0]);
  expect(opened.startsWith("blob:")).toBeTruthy();

  await page.getByRole("button", { name: /Import external|Nhập chứng chỉ|匯入外部/ }).click();
  await page.locator("#ext-cert-title").fill("  ");
  await page.locator("#ext-cert-issuer").fill("Meta");
  await page.locator("#ext-cert-issued").fill("2026-11-01");
  await page.locator("form button[type='submit']").click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(uploadCalls).toBe(0);

  await page.locator("#ext-cert-title").fill("New Cert");
  await page.locator("input[type='file']").setInputFiles({
    name: "meta.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\n"),
  });
  const dashBefore = dashboardCalls;
  await page.locator("form button[type='submit']").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#ext-cert-title")).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(uploadCalls).toBe(1);
  await expect.poll(() => dashboardCalls).toBeGreaterThan(dashBefore);
  await expect(page.locator("#ext-cert-title")).toHaveValue("New Cert");

  await page.locator("form button[type='submit']").click();
  await expect(page.getByText("New Cert")).toBeVisible();

  const pendingCard = page.locator("div.group", { hasText: "Pending External Cert" }).first();
  await pendingCard.getByRole("button", { name: /Delete|Xóa|刪除/ }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: /Delete|Xóa|刪除/ }).click();
  await expect.poll(() => deleteCalls).toBe(1);
  await expect(page.getByText("Pending External Cert")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText("Approved External Cert")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBeFalsy();

  certificationsEnabled = false;
  await page.reload();
  await expect(page.getByText("Approved External Cert")).toBeVisible();
  await expect(page.getByRole("button", { name: /Import external|Nhập chứng chỉ|匯入外部/ })).toBeDisabled();
  await expect(page.getByRole("status")).toBeVisible();
});
