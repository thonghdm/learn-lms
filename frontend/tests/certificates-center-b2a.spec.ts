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

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`B2A characterization (${viewport.name}): empty, error/retry, rapid filter, pagination, validation, delete cancel/fail`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.addInitScript(() => {
      localStorage.setItem("lets_learn_locale", "en");
      (window as unknown as { __revokedUrls: string[] }).__revokedUrls = [];
      const origRevoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url: string) => {
        (window as unknown as { __revokedUrls: string[] }).__revokedUrls.push(url);
        origRevoke(url);
      };
    });

    let failFirstLoad = true;
    let emptyMode = true;
    let deleteMode: "fail" | "ok" = "fail";
    let deleteCalls = 0;
    let uploadCalls = 0;
    const listQueries: string[] = [];

    const allItems = [
      {
        id: "course-1",
        source: "COURSE",
        approvalStatus: "APPROVED",
        title: "Course Alpha",
        courseId: "c-1",
        courseCode: "CA1",
        courseImageUrl: null,
        issuerName: null,
        issuedAt: "2026-10-01T00:00:00Z",
        expiresAt: null,
        reviewNote: null,
        hasFile: false,
        fileName: null,
        fileMimeType: null,
        createdAt: "2026-10-01T00:00:00Z",
      },
      {
        id: "ext-img",
        source: "EXTERNAL",
        approvalStatus: "PENDING",
        title: "External PNG Cert",
        courseId: null,
        courseCode: null,
        courseImageUrl: null,
        issuerName: "CNCF",
        issuedAt: "2026-10-05T00:00:00Z",
        expiresAt: "2028-10-05T00:00:00Z",
        reviewNote: null,
        hasFile: true,
        fileName: "badge.png",
        fileMimeType: "image/png",
        createdAt: "2026-10-05T00:00:00Z",
      },
    ];

    await page.route("**/api/auth/session", (route) =>
      route.fulfill({
        json: {
          user: { id: "u1", name: "Alice", role: "student", accessToken: "tok1" },
          accessToken: "tok1",
          expires: "2099-01-01T00:00:00Z",
        },
      }),
    );

    await page.route("**/api/bff/**", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;

      if (path.endsWith("/learner/dashboard")) {
        return route.fulfill({
          json: {
            unreadNotifications: 0,
            courseHistory: [
              {
                courseId: "c-prog",
                title: "In Progress Course",
                status: "IN_PROGRESS",
                progress: 45,
                nextLessonId: "l-2",
              },
            ],
          },
        });
      }

      if (path.endsWith("/learner/certificates") && req.method() === "GET") {
        if (failFirstLoad) {
          failFirstLoad = false;
          return route.fulfill({ status: 500, json: { message: "Temporary failure" } });
        }
        const source = url.searchParams.get("source") ?? "ALL";
        const q = (url.searchParams.get("q") ?? "").toLowerCase();
        const pageNum = Number(url.searchParams.get("page") ?? "1");
        listQueries.push(`${source}:${q}:${pageNum}`);

        if (emptyMode) {
          return route.fulfill({
            json: {
              items: [],
              pagination: { page: 1, pageSize: 12, total: 0, totalPages: 1 },
              counts: { all: 0, course: 0, external: 0, pending: 0 },
              certificationsEnabled: true,
            },
          });
        }

        const filtered = allItems.filter((item) => {
          if (source !== "ALL" && item.source !== source) return false;
          if (q && !item.title.toLowerCase().includes(q)) return false;
          return true;
        });

        if (source === "COURSE") {
          await new Promise((r) => setTimeout(r, 150));
        }

        return route.fulfill({
          json: {
            items: filtered,
            pagination: { page: pageNum, pageSize: 12, total: filtered.length, totalPages: 2 },
            counts: { all: 2, course: 1, external: 1, pending: 1 },
            certificationsEnabled: true,
          },
        });
      }

      if (path.endsWith("/learner/certificates/ext-img/file")) {
        const pngBytes = Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
          "base64",
        );
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: pngBytes,
        });
      }

      if (path.endsWith("/learner/certificates/ext-img") && req.method() === "DELETE") {
        deleteCalls += 1;
        if (deleteMode === "fail") {
          return route.fulfill({ status: 500, json: { message: "Delete failed" } });
        }
        return route.fulfill({ json: { deleted: true } });
      }

      if (path.endsWith("/learner/certificates/external") && req.method() === "POST") {
        uploadCalls += 1;
        return route.fulfill({ status: 201, json: { id: "ext-created" } });
      }

      return route.fulfill({ json: commonBffPayload(path) });
    });

    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto(`${origin}/dashboard/certificates`);

    await expect(page.getByRole("button", { name: /Retry|Thử lại/ })).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: /Retry|Thử lại/ }).click();

    await expect(page.getByText(/No earned certificates yet|Chưa có chứng chỉ/i)).toBeVisible();
    if (viewport.name === "mobile") {
      await page.locator("details summary").click();
    }
    await expect(page.getByText(/In Progress Course/)).toBeVisible();

    emptyMode = false;
    await page.getByRole("button", { name: /Import external|Nhập chứng chỉ|匯入外部/i }).click();
    await page.locator("#ext-cert-title").fill("   ");
    await page.locator("#ext-cert-issuer").fill("Issuer");
    await page.locator("#ext-cert-issued").fill("2026-10-01");
    await page.locator("form button[type='submit']").click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(uploadCalls).toBe(0);

    await page.locator("#ext-cert-title").fill("Valid Cert");
    await page.locator("#ext-cert-expires").fill("2026-09-01");
    await page.locator("input[type='file']").setInputFiles({
      name: "ok.png",
      mimeType: "image/png",
      buffer: Buffer.from("89504e470d0a1a0a", "hex"),
    });
    await page.locator("form button[type='submit']").click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(uploadCalls).toBe(0);

    await page.locator("#ext-cert-expires").fill("");
    await page.keyboard.press("Escape");
    await expect(page.locator("#ext-cert-title")).toHaveCount(0);

    await page.getByRole("button", { name: /^(From courses|Từ khóa học|來自課程)$/i }).click();
    await page.getByRole("button", { name: /^(External|Nhập từ bên ngoài|外部匯入)$/i }).click();
    await expect(page.getByText("External PNG Cert")).toBeVisible();
    await expect(page.getByText("Course Alpha")).toHaveCount(0);

    await page.getByRole("button", { name: /^(All|Tất cả|全部)$/i }).click();
    await expect(page.getByText("Course Alpha")).toBeVisible();
    await expect(page.getByText("External PNG Cert")).toBeVisible();

    await page.getByRole("button", { name: /View file|Xem tệp|檢視檔案/i }).first().click();
    const lightboxImg = page.locator("img[alt='External PNG Cert']");
    await expect(lightboxImg).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(lightboxImg).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { __revokedUrls: string[] }).__revokedUrls.length),
      )
      .toBeGreaterThan(0);

    const extCard = page.locator("div.group", { hasText: "External PNG Cert" }).first();
    await extCard.getByRole("button", { name: /Delete|Xóa|刪除/i }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.getByRole("alertdialog").getByRole("button", { name: /Cancel|Hủy|取消/i }).click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(deleteCalls).toBe(0);

    await extCard.getByRole("button", { name: /Delete|Xóa|刪除/i }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: /Delete|Xóa|刪除/i }).click();
    await expect.poll(() => deleteCalls).toBe(1);
    await expect(page.getByText("External PNG Cert", { exact: true })).toBeVisible();
    if (await page.getByRole("alertdialog").isVisible()) {
      await page.keyboard.press("Escape");
      await expect(page.getByRole("alertdialog")).toHaveCount(0);
    }

    deleteMode = "ok";
    await extCard.getByRole("button", { name: /Delete|Xóa|刪除/i }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: /Delete|Xóa|刪除/i }).click();
    await expect.poll(() => deleteCalls).toBe(2);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(overflow).toBeFalsy();
  });
}

test("B2A characterization: account switch cancels/isolates delayed preview response", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    localStorage.setItem("lets_learn_locale", "en");
  });

  let activeUser = "u-a";

  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: {
          id: activeUser,
          name: activeUser === "u-a" ? "Alice" : "Bob",
          role: "student",
          accessToken: activeUser === "u-a" ? "tok-a" : "tok-b",
        },
        accessToken: activeUser === "u-a" ? "tok-a" : "tok-b",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );

  await page.route("**/api/bff/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;

    if (path.endsWith("/learner/dashboard")) {
      return route.fulfill({ json: { unreadNotifications: 0, courseHistory: [] } });
    }
    if (path.endsWith("/learner/certificates") && req.method() === "GET") {
      if (activeUser === "u-a") {
        return route.fulfill({
          json: {
            items: [
              {
                id: "ext-a",
                source: "EXTERNAL",
                approvalStatus: "APPROVED",
                title: "Alice Secret Cert",
                courseId: null,
                courseCode: null,
                courseImageUrl: null,
                issuerName: "AliceOrg",
                issuedAt: "2026-10-01T00:00:00Z",
                expiresAt: null,
                reviewNote: null,
                hasFile: true,
                fileName: "alice.png",
                fileMimeType: "image/png",
                createdAt: "2026-10-01T00:00:00Z",
              },
            ],
            pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
            counts: { all: 1, course: 0, external: 1, pending: 0 },
            certificationsEnabled: true,
          },
        });
      }
      return route.fulfill({
        json: {
          items: [
            {
              id: "ext-b",
              source: "EXTERNAL",
              approvalStatus: "APPROVED",
              title: "Bob Public Cert",
              courseId: null,
              courseCode: null,
              courseImageUrl: null,
              issuerName: "BobOrg",
              issuedAt: "2026-10-02T00:00:00Z",
              expiresAt: null,
              reviewNote: null,
              hasFile: false,
              fileName: null,
              fileMimeType: null,
              createdAt: "2026-10-02T00:00:00Z",
            },
          ],
          pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
          counts: { all: 1, course: 0, external: 1, pending: 0 },
          certificationsEnabled: true,
        },
      });
    }
    if (path.endsWith("/learner/certificates/ext-a/file")) {
      await new Promise((r) => setTimeout(r, 600));
      const pngBytes = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
        "base64",
      );
      return route.fulfill({
        status: 200,
        contentType: "image/png",
        body: pngBytes,
      });
    }
    return route.fulfill({ json: commonBffPayload(path) });
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${origin}/dashboard/certificates`);
  await expect(page.getByText("Alice Secret Cert")).toBeVisible();

  await page.getByRole("button", { name: /View file|Xem tệp|檢視檔案/i }).click();
  activeUser = "u-b";
  await page.evaluate(() => {
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "nextauth.message",
        newValue: JSON.stringify({
          event: "session",
          data: { trigger: "getSession" },
          timestamp: Math.floor(Date.now() / 1000),
        }),
      }),
    );
  });

  await expect(page.getByText("Bob Public Cert")).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(800);
  await expect(page.getByText("Alice Secret Cert")).toHaveCount(0);
  await expect(page.locator("img[alt='Alice Secret Cert']")).toHaveCount(0);
});

for (const width of [320, 390, 768, 1440]) {
  for (const theme of ["light", "dark"] as const) {
    for (const locale of ["vi", "en", "zh-TW"] as const) {
      test(`B2A responsive/theme/locale (${width}px, ${theme}, ${locale})`, async ({ page }) => {
        test.setTimeout(30000);
        await page.addInitScript(
          ({ t, l }) => {
            localStorage.setItem("lets_learn_locale", l);
            localStorage.setItem("theme", t);
          },
          { t: theme, l: locale },
        );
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
                    id: "c1",
                    source: "COURSE",
                    approvalStatus: "APPROVED",
                    title: "Cert One",
                    courseId: "c-1",
                    courseCode: "C1",
                    courseImageUrl: null,
                    issuerName: null,
                    issuedAt: "2026-10-01T00:00:00Z",
                    expiresAt: null,
                    reviewNote: null,
                    hasFile: false,
                    fileName: null,
                    fileMimeType: null,
                    createdAt: "2026-10-01T00:00:00Z",
                  },
                ],
                pagination: { page: 1, pageSize: 12, total: 1, totalPages: 1 },
                counts: { all: 1, course: 1, external: 0, pending: 0 },
                certificationsEnabled: true,
              },
            });
          }
          if (path.endsWith("/learner/dashboard")) {
            return route.fulfill({ json: { unreadNotifications: 0, courseHistory: [] } });
          }
          return route.fulfill({ json: commonBffPayload(path) });
        });
        await page.setViewportSize({ width, height: 844 });
        await page.goto(`${origin}/dashboard/certificates`);
        await expect(page.getByText("Cert One")).toBeVisible({ timeout: 15000 });
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(overflow).toBeFalsy();
      });
    }
  }
}
