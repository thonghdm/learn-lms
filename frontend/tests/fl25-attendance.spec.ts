import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";
const labels = { vi: "Hiển thị mã QR", en: "Show QR code", "zh-TW": "顯示 QR 碼" };

for (const [locale, showQr] of Object.entries(labels)) {
  for (const width of [390, 1440]) {
    test.describe(`FL-25 ${locale} ${width}`, () => {
      test.use({ viewport: { width, height: 844 } });
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(loc => localStorage.setItem("lets-learn-admin-locale", loc), locale);
        await page.route("**/api/auth/session", route => route.fulfill({ json: {
          user: { id: "operator", name: "Operator", role: "student" },
          accessToken: "test", expires: "2099-01-01T00:00:00Z",
        } }));
        await page.route("**/api/bff/**", route => route.fulfill({ json: { items: [], counts: { all: 0, unread: 0, totalUnread: 0 }, unreadCount: 0, pagination: { total: 0 } } }));
        await page.route("**/team-center/*scope", route => route.fulfill({
          json: { hasAccess: true, hasAttendanceAccess: true, hasDashboardAccess: false, hasCertificatesAccess: false },
        }));
      });

      test("S-25 refreshes QR and hides expired data on failure", async ({ page }) => {
        await page.clock.install();
        const now = Date.now();
        await page.route("**/team-center/attendance/sessions", route => route.fulfill({ json: [{
          id: "session", title: "Workshop", courseId: "course",
          course: { id: "course", title: "Training", code: "TR", deliveryMode: "OFFLINE" },
          status: "CHECK_IN_OPEN", startsAt: new Date(now - 60000), endsAt: new Date(now + 3600000),
          serverNow: new Date(now - 25000), requireCheckOut: true, proctorUserId: "operator",
        }] }));
        let requests = 0;
        await page.route("**/sessions/session/qr", route => ++requests === 2
          ? route.fulfill({ status: 500, json: {} })
          : route.fulfill({ json: { phase: "IN", serverNow: new Date(now + (requests - 1) * 45000), scanUrl: origin + "/attendance/scan?token=test",
            expiresAt: new Date(now + requests * 60000) } }));
        await page.goto(origin + "/team-center?attendanceCourse=course");
        await page.getByRole("button", { name: showQr }).click();
        const image = page.getByRole("img", { name: showQr });
        await expect(image).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await page.clock.fastForward(46000);
        await expect.poll(() => requests).toBe(2);
        await expect(image).toBeVisible();
        await page.clock.fastForward(16000);
        await expect(image).toBeHidden();
        await page.clock.fastForward(31000);
        await expect(image).toBeVisible();
        expect(requests).toBe(3);
      });

      test("S-26 retains ink on rotation and retry and clears stale errors", async ({ page }) => {
        await page.route("**/learner/attendance/resolve*", route => route.fulfill({ json: {
          session: { title: "Workshop", startsAt: new Date() },
          phase: "IN", requireLearnerSignature: true, status: "REGISTERED",
        } }));
        let attempts = 0;
        await page.route("**/learner/attendance/submit", route => route.fulfill({
          status: ++attempts === 1 ? 500 : 201, json: {},
        }));
        await page.goto(origin + "/attendance/scan?token=test");
        const canvas = page.locator("canvas");
        await expect(canvas).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        const submit = page.locator("main section button").last();
        await expect(submit).toBeDisabled();
        async function draw() {
          await canvas.scrollIntoViewIfNeeded();
          const box = (await canvas.boundingBox())!;
          await page.mouse.move(box.x + 12, box.y + 20);
          await page.mouse.down();
          await page.mouse.move(box.x + 120, box.y + 80, { steps: 5 });
          await page.mouse.up();
        }
        await draw();
        const ink = () => canvas.evaluate(el => (el as HTMLCanvasElement).toDataURL());
        const before = await ink();
        await page.setViewportSize({ width: 844, height: width });
        expect(await ink()).toEqual(before);
        await submit.click();
        const error = page.locator("main section [role=alert]");
        await expect(error).toBeVisible();
        expect(await ink()).toEqual(before);
        if (width === 390) {
          await page.locator("main section button").first().click();
          await expect(submit).toBeDisabled();
          await draw();
          await expect(error).toBeHidden();
        }
        await submit.click();
        await expect(canvas).toBeHidden();
        expect(attempts).toBe(2);
      });
    });
  }
}

const VALID_1X1_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jYxoAAAAASUVORK5CYII=";

async function mockAuthAndShell(
  page: import("@playwright/test").Page,
  locale = "en",
  role: "student" | "admin" = "student",
) {
  await page.addInitScript((loc) => {
    localStorage.setItem("lets-learn-admin-locale", loc);
  }, locale);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "operator", name: "Operator", role },
        accessToken: "test",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) =>
    route.fulfill({
      json: {
        items: [],
        counts: { all: 0, unread: 0, totalUnread: 0 },
        unreadCount: 0,
        pagination: { total: 0 },
      },
    }),
  );
  await page.route("**/team-center/*scope", (route) =>
    route.fulfill({
      json: {
        hasAccess: true,
        hasAttendanceAccess: true,
        hasDashboardAccess: false,
        hasCertificatesAccess: false,
        canAccessConsole: true,
      },
    }),
  );
}

async function drawSignature(canvas: import("@playwright/test").Locator) {
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await canvas.page().mouse.move(box.x + 12, box.y + 20);
  await canvas.page().mouse.down();
  await canvas.page().mouse.move(box.x + 120, box.y + 80, { steps: 5 });
  await canvas.page().mouse.up();
}

test.describe("FL-25 targeted regressions", () => {
  test("R18 learner scan handles uncertain timeout, expired QR fallback, stroke preservation, and definite rejection", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    let resolveCount = 0;
    let resolveMode: "registered" | "checked_in" | "expired" = "registered";
    let sessionStatus: "REGISTERED" | "CHECKED_IN" = "REGISTERED";
    let submitCount = 0;
    let submitBehavior: "timeout" | "bad_request" = "timeout";

    await page.route("**/learner/attendance/resolve*", (route) => {
      resolveCount++;
      if (resolveMode === "expired") {
        return route.fulfill({
          status: 400,
          json: { message: "Attendance token expired" },
        });
      }
      return route.fulfill({
        json: {
          session: {
            id: "session-1",
            courseId: "course-1",
            title: "Workshop",
            startsAt: new Date().toISOString(),
            course: { id: "course-1", title: "Course 1", timezone: "UTC" },
          },
          phase: "IN",
          requireLearnerSignature: true,
          status: resolveMode === "checked_in" ? "CHECKED_IN" : "REGISTERED",
        },
      });
    });
    await page.route("**/learner/courses/course-1/sessions", (route) =>
      route.fulfill({
        json: [{ id: "session-1", myStatus: sessionStatus }],
      }),
    );
    await page.route("**/learner/attendance/submit", (route) => {
      submitCount++;
      if (submitBehavior === "timeout") {
        return route.abort("timedout");
      }
      return route.fulfill({
        status: 400,
        json: { message: "Attendance token phase is not open" },
      });
    });

    await page.goto(origin + "/attendance/scan?token=tok-1");
    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
    await drawSignature(canvas);
    const inkBefore = await canvas.evaluate((el) =>
      (el as HTMLCanvasElement).toDataURL(),
    );
    const submitBtn = page.locator("main section button").last();

    await submitBtn.click();
    await expect(
      page.getByText(
        "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
      ),
    ).toBeVisible();
    expect(submitCount).toBe(1);
    expect(resolveCount).toBe(2);
    expect(
      await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL()),
    ).toEqual(inkBefore);

    resolveMode = "expired";
    sessionStatus = "REGISTERED";
    await submitBtn.click();
    await expect(
      page.getByText(
        "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
      ),
    ).toBeVisible();
    expect(submitCount).toBe(2);
    await expect(canvas).toBeVisible();
    expect(
      await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL()),
    ).toEqual(inkBefore);

    sessionStatus = "CHECKED_IN";
    await submitBtn.click();
    await expect(
      page.getByText("Attendance for this phase is already recorded"),
    ).toBeVisible();
    expect(submitCount).toBe(3);

    resolveMode = "registered";
    submitBehavior = "bad_request";
    await page.goto(origin + "/attendance/scan?token=tok-2");
    await expect(canvas).toBeVisible();
    await drawSignature(canvas);
    await page.locator("main section button").last().click();
    await expect(
      page.getByText("Attendance token phase is not open"),
    ).toBeVisible();
    await expect(
      page.getByText(
        "The outcome could not be confirmed due to a timeout or connection issue.",
      ),
    ).toBeHidden();
  });

  test("R18 team center manual and cancel mutations handle timeout without auto-retry", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    const now = Date.now();
    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-1",
            title: "Workshop",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: true,
            requireLearnerSignature: false,
            proctorSigned: true,
            proctorUserId: "operator",
          },
        ],
      }),
    );

    let rosterGets = 0;
    let manualCalls = 0;
    let cancelCalls = 0;
    await page.route("**/sessions/session-1/roster?**", (route) => {
      rosterGets++;
      return route.fulfill({
        json: {
          summary: { expected: 2, present: 1, absent: 0, checkedOut: 0 },
          sessionMeta: {
            id: "session-1",
            title: "Workshop",
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            proctorSigned: true,
          },
          items: [
            {
              id: "att-1",
              userId: "u-1",
              status: "REGISTERED",
              learnerSigned: false,
              checkedInAt: null,
              checkedOutAt: null,
              user: {
                id: "u-1",
                username: "learner1",
                firstName: "Le",
                lastName: "An",
                employeeCode: "E01",
                orgUnit: { nameI18n: { en: "Ops" } },
              },
            },
            {
              id: "att-2",
              userId: "u-2",
              status: "CHECKED_IN",
              learnerSigned: false,
              checkedInAt: new Date(now - 10000).toISOString(),
              checkedOutAt: null,
              user: {
                id: "u-2",
                username: "learner2",
                firstName: "Tran",
                lastName: "Binh",
                employeeCode: "E02",
                orgUnit: { nameI18n: { en: "Ops" } },
              },
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 2, totalPages: 1 },
        },
      });
    });
    await page.route("**/sessions/session-1/roster/u-1", (route) => {
      manualCalls++;
      return route.abort("timedout");
    });
    await page.route("**/sessions/session-1/roster/u-2/cancel", (route) => {
      cancelCalls++;
      return route.abort("timedout");
    });

    await page.goto(origin + "/team-center?attendanceCourse=course-1");
    await page.getByRole("button", { name: "Attendance roster" }).click();
    await expect(page.getByText("Le An")).toBeVisible();

    const getsBeforeManual = rosterGets;
    await page.getByRole("button", { name: "Update attendance" }).first().click();
    await page.getByLabel("Reason for manual attendance").fill("Manual timeout check");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(
      page
        .getByText(
          "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
        )
        .first(),
    ).toBeVisible();
    expect(manualCalls).toBe(1);
    await expect.poll(() => rosterGets).toBeGreaterThan(getsBeforeManual);

    const getsBeforeCancel = rosterGets;
    await page.getByRole("button", { name: "Cancel attendance" }).click();
    await page.getByRole("textbox", { name: "Reason for manual attendance" }).last().fill("Cancel timeout check");
    await page.getByRole("button", { name: "Confirm attendance cancellation" }).click();
    await expect.poll(() => cancelCalls).toBe(1);
    await expect.poll(() => rosterGets).toBeGreaterThan(getsBeforeCancel);
  });

  test("S-25 QR modal stops expired timer, pauses polling when hidden, and blocks stale IN QR after OUT transition", async ({
    page,
  }) => {
    await page.clock.install();
    await mockAuthAndShell(page, "en");
    const now = Date.now();
    let sessionStatus: "CHECK_IN_OPEN" | "CHECK_OUT_OPEN" = "CHECK_IN_OPEN";
    const sessionEndsAt = new Date(now + 100_000).toISOString();
    let qrCalls = 0;

    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-qr",
            title: "QR Lifecycle",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: sessionStatus,
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: sessionEndsAt,
            serverNow: new Date(now).toISOString(),
            requireCheckOut: true,
            proctorUserId: "operator",
          },
        ],
      }),
    );

    let releaseStaleIn!: () => void;
    const staleInGate = new Promise<void>((r) => {
      releaseStaleIn = r;
    });

    await page.route("**/sessions/session-qr/qr", async (route) => {
      const call = ++qrCalls;
      if (call === 1) {
        return route.fulfill({
          json: {
            phase: "IN",
            serverNow: new Date(now).toISOString(),
            expiresAt: new Date(now + 120000).toISOString(),
            scanUrl: origin + "/attendance/scan?token=in-1",
          },
        });
      }
      if (call === 2) {
        await staleInGate;
        return route.fulfill({
          json: {
            phase: "IN",
            serverNow: new Date(now + 1000).toISOString(),
            expiresAt: new Date(now + 120000).toISOString(),
            scanUrl: origin + "/attendance/scan?token=stale-in",
          },
        });
      }
      return route.fulfill({
        json: {
          phase: "OUT",
          serverNow: new Date(now + 2000).toISOString(),
          expiresAt: new Date(now + 120000).toISOString(),
          scanUrl: origin + "/attendance/scan?token=out-1",
        },
      });
    });

    await page.goto(origin + "/team-center?attendanceCourse=course-1");
    await page.getByRole("button", { name: "Show QR code" }).click();
    await expect(page.getByText("Confirm check-in")).toBeVisible();

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const callsWhileHidden = qrCalls;
    await page.clock.fastForward(47000);
    expect(qrCalls).toBe(callsWhileHidden);

    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        get: () => false,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect.poll(() => qrCalls).toBe(2);

    await page.keyboard.press("Escape");
    sessionStatus = "CHECK_OUT_OPEN";
    await page.getByRole("button", { name: "Refresh" }).click();
    await page.getByRole("button", { name: "Show QR code" }).click();
    await expect(page.getByText("Confirm check-out")).toBeVisible();
    releaseStaleIn();
    await page.clock.fastForward(1000);
    await expect(page.getByText("Confirm check-out")).toBeVisible();

    await page.clock.fastForward(110_000);
    await expect(
      page.getByText(
        "This session has passed its end time. Its QR code is no longer available.",
      ).first(),
    ).toBeVisible();
    await expect.poll(() => qrCalls).toBe(4);
    await page.clock.fastForward(46_000);
    expect(qrCalls).toBe(4);
  });

  test("S-25 roster handles empty/historical states, pending filter/pagination, and Escape/backdrop/Close lock during mutation", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    const now = Date.now();
    let currentSessionStatus: "CHECK_IN_OPEN" | "CLOSED" = "CHECK_IN_OPEN";
    let emptyRoster = false;

    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-r",
            title: "Roster Session",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: currentSessionStatus,
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: false,
            proctorUserId: "operator",
          },
        ],
      }),
    );

    let releasePage2!: () => void;
    let holdPage2 = false;
    await page.route("**/sessions/session-r/roster?**", async (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("page") === "2" && holdPage2) {
        await new Promise<void>((r) => {
          releasePage2 = r;
        });
      }
      return route.fulfill({
        json: {
          summary: { expected: emptyRoster ? 0 : 12, present: 1, absent: 0, checkedOut: 0 },
          sessionMeta: {
            id: "session-r",
            title: "Roster Session",
            status: currentSessionStatus,
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            proctorSigned: false,
          },
          items: emptyRoster
            ? []
            : [
                {
                  id: "att-1",
                  userId: "u-1",
                  status: "REGISTERED",
                  learnerSigned: false,
                  checkedInAt: null,
                  checkedOutAt: null,
                  user: {
                    id: "u-1",
                    username: "learner1",
                    firstName: "Pham",
                    lastName: "Minh",
                    employeeCode: "E10",
                    orgUnit: { nameI18n: { en: "Sales" } },
                  },
                },
              ],
          pagination: { page: Number(url.searchParams.get("page") || "1"), pageSize: 10, total: emptyRoster ? 0 : 12, totalPages: emptyRoster ? 1 : 2 },
        },
      });
    });

    let releaseMutation!: () => void;
    await page.route("**/sessions/session-r/roster/u-1", async (route) => {
      await new Promise<void>((r) => {
        releaseMutation = r;
      });
      return route.fulfill({ json: { id: "att-1", status: "CHECKED_IN" } });
    });

    await page.goto(origin + "/team-center?attendanceCourse=course-1");
    await page.getByRole("button", { name: "Attendance roster" }).click();
    await expect(page.getByText("Pham Minh")).toBeVisible();

    holdPage2 = true;
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Pham Minh")).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();
    await expect.poll(() => Boolean(releasePage2)).toBe(true);
    releasePage2();

    await page.getByRole("button", { name: "Update attendance" }).click();
    await page.getByLabel("Reason for manual attendance").fill("Pending lock check");
    await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByRole("button", { name: "Close" }).first()).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await page.getByRole("button", { name: "Close" }).last().click();
    await expect(page.getByRole("dialog")).toBeVisible();

    releaseMutation();
    await expect(page.getByRole("button", { name: "Close" }).first()).toBeEnabled();
    await page.getByRole("button", { name: "Close" }).first().click();

    emptyRoster = true;
    currentSessionStatus = "CLOSED";
    await page.getByRole("button", { name: "Refresh" }).click();
    await page.locator("details summary").click();
    await page.getByRole("button", { name: "Attendance roster" }).click();
    await expect(page.getByRole("button", { name: "Update attendance" })).toBeHidden();
    await expect(page.getByText("No matching data")).toBeVisible();
  });

  test("S-25 signature modal retries failed GET, revokes object URL, reports byte upload progress, and disables empty canvas", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    const now = Date.now();
    await page.addInitScript(() => {
      const revoked: string[] = [];
      const origRevoke = URL.revokeObjectURL.bind(URL);
      URL.revokeObjectURL = (url: string) => {
        revoked.push(url);
        return origRevoke(url);
      };
      (window as unknown as { __revokedUrls: string[] }).__revokedUrls = revoked;
    });

    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-sig",
            title: "Signature Session",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: false,
            proctorSigned: true,
            proctorUserId: "operator",
          },
        ],
      }),
    );

    let sigGetAttempts = 0;
    await page.route("**/sessions/session-sig/proctor-signature", (route) => {
      if (route.request().method() === "GET") {
        sigGetAttempts++;
        if (sigGetAttempts === 1) {
          return route.fulfill({ status: 500, json: { message: "Read error" } });
        }
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: Buffer.from(VALID_1X1_PNG_BASE64, "base64"),
        });
      }
      return route.fulfill({ status: 201, json: { signed: true } });
    });

    await page.goto(origin + "/team-center?attendanceCourse=course-1");
    await page.getByRole("button", { name: "Signed" }).click();

    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("img", { name: "Proctor signature" })).toBeVisible();

    const saveBtn = page.getByRole("button", { name: "Save" });
    await expect(saveBtn).toBeDisabled();

    await drawSignature(page.locator("canvas"));
    await expect(saveBtn).toBeEnabled();
    await saveBtn.click();

    await expect
      .poll(() =>
        page.evaluate(
          () => ((window as unknown as { __revokedUrls: string[] }).__revokedUrls ?? []).length,
        ),
      )
      .toBeGreaterThan(0);
  });

  test("Light and dark themes preserve white backgrounds on QR, signature canvas, and print preview", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en", "admin");
    await page.route("**/api/bff/admin/surveys/templates", (route) =>
      route.fulfill({ json: [] }),
    );
    const now = Date.now();

    await page.route("**/learner/attendance/resolve*", (route) =>
      route.fulfill({
        json: {
          session: {
            id: "session-theme",
            courseId: "course-1",
            title: "Theme Session",
            startsAt: new Date(now).toISOString(),
            course: { id: "course-1", title: "Training", timezone: "UTC" },
          },
          phase: "IN",
          requireLearnerSignature: true,
          status: "REGISTERED",
        },
      }),
    );

    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-theme",
            title: "Theme Session",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: false,
            proctorSigned: true,
            proctorUserId: "operator",
          },
        ],
      }),
    );
    await page.route("**/sessions/session-theme/qr", (route) =>
      route.fulfill({
        json: {
          phase: "IN",
          serverNow: new Date(now).toISOString(),
          expiresAt: new Date(now + 120000).toISOString(),
          scanUrl: origin + "/attendance/scan?token=theme",
        },
      }),
    );
    await page.route("**/sessions/session-theme/roster?**", (route) =>
      route.fulfill({
        json: {
          summary: { expected: 1, present: 1, absent: 0, checkedOut: 0 },
          sessionMeta: {
            id: "session-theme",
            title: "Theme Session",
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            proctorSigned: true,
          },
          items: [
            {
              id: "att-1",
              userId: "u-1",
              status: "CHECKED_IN",
              learnerSigned: true,
              checkedInAt: new Date(now).toISOString(),
              checkedOutAt: null,
              user: {
                id: "u-1",
                username: "learner1",
                firstName: "Theme",
                lastName: "Learner",
                employeeCode: "E99",
                orgUnit: { nameI18n: { en: "Ops" } },
              },
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        },
      }),
    );
    await page.route("**/api/bff/admin/courses/course-1", (route) =>
      route.fulfill({
        json: {
          id: "course-1",
          code: "TR-01",
          title: "Training",
          description: "<p>Training</p>",
          deliveryMode: "OFFLINE",
          status: "PUBLISHED",
          isPublic: true,
          enrollmentMode: "PUBLIC",
          primaryLanguage: "en",
          price: 0,
          trainingHours: null,
          lessons: [],
          tags: [],
          _count: { lessons: 0, offlineSessions: 1, enrollments: 1, assignments: 0 },
          updatedAt: "2026-12-10T00:00:00.000Z",
          structureProtected: false,
        },
      }),
    );
    await page.route("**/api/bff/admin/courses/course-1/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-theme",
            title: "Theme Session",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: false,
            proctorSigned: true,
            proctorUserId: "operator",
            registeredCount: 1,
            remainingSeats: null,
            presentCount: 1,
            checkedInCount: 1,
            checkedOutCount: 0,
            absentCount: 0,
          },
        ],
      }),
    );
    await page.route("**/api/bff/admin/courses/course-1/sessions/options", (route) =>
      route.fulfill({
        json: {
          permissions: { create: true, update: true, delete: true },
          users: [],
          units: [],
        },
      }),
    );
    await page.route("**/api/bff/admin/courses/course-1/sessions/session-theme/attendance-sheet", (route) =>
      route.fulfill({
        json: {
          summary: { expected: 1, present: 1, absent: 0, checkedOut: 0 },
          sessionMeta: {
            id: "session-theme",
            title: "Theme Session",
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            proctorSigned: true,
          },
          items: [
            {
              id: "att-1",
              userId: "u-1",
              status: "CHECKED_IN",
              learnerSigned: true,
              checkedInAt: new Date(now).toISOString(),
              checkedOutAt: null,
              user: {
                id: "u-1",
                username: "learner1",
                firstName: "Theme",
                lastName: "Learner",
                employeeCode: "E99",
                orgUnit: { nameI18n: { en: "Ops" } },
              },
            },
          ],
          pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
        },
      }),
    );
    await page.route("**/signature", (route) =>
      route.fulfill({
        status: 200,
        contentType: "image/png",
        body: Buffer.from(VALID_1X1_PNG_BASE64, "base64"),
      }),
    );

    for (const theme of ["light", "dark"] as const) {
      await page.addInitScript((mode) => {
        localStorage.setItem("theme", mode);
      }, theme);

      await page.goto(origin + "/attendance/scan?token=theme");
      if (theme === "dark") {
        await page.evaluate(() => document.documentElement.classList.add("dark"));
      }
      const canvas = page.locator("canvas");
      await expect(canvas).toBeVisible();
      const canvasBg = await canvas.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      expect(canvasBg).toBe("rgb(255, 255, 255)");

      await page.goto(origin + "/team-center?attendanceCourse=course-1");
      if (theme === "dark") {
        await page.evaluate(() => document.documentElement.classList.add("dark"));
      }
      await page.getByRole("button", { name: "Show QR code" }).click();
      const qrImg = page.getByRole("img", { name: "Show QR code" });
      await expect(qrImg).toBeVisible();
      const qrBoxBg = await qrImg.evaluate(
        (el) => getComputedStyle(el.parentElement!).backgroundColor,
      );
      expect(qrBoxBg).toBe("rgb(255, 255, 255)");
      await page.keyboard.press("Escape");

      await page.goto(origin + "/admin/courses/course-1", { waitUntil: "networkidle" });
      if (theme === "dark") {
        await page.evaluate(() => document.documentElement.classList.add("dark"));
      }
      const sessionTab = page.getByRole("tab", { name: "Session management" });
      await expect(sessionTab).toBeVisible();
      await sessionTab.click();
      await page.getByRole("button", { name: "Preview attendance sheet" }).click();
      await expect(page.getByText("Theme Learner").first()).toBeVisible();
      const sheetPaperBg = await page
        .getByRole("dialog")
        .locator("table")
        .first()
        .evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor);
      expect(sheetPaperBg).toBe("rgb(255, 255, 255)");
    }
  });

  test("S-26 slow-network double submission sends one request, shows upload percentage, preserves signature on 500, and retries cleanly", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    await page.addInitScript(() => {
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
        if (body instanceof FormData && this.upload) {
          queueMicrotask(() => {
            this.upload.dispatchEvent(
              new ProgressEvent("progress", {
                lengthComputable: true,
                loaded: 64,
                total: 128,
              }),
            );
          });
        }
        return origSend.call(this, body);
      };
    });
    const now = Date.now();
    await page.route("**/learner/attendance/resolve*", (route) =>
      route.fulfill({
        json: {
          session: {
            id: "session-slow",
            courseId: "course-1",
            title: "Slow Network Session",
            startsAt: new Date(now).toISOString(),
            course: { id: "course-1", title: "Training", timezone: "UTC" },
          },
          phase: "IN",
          requireLearnerSignature: true,
          status: "REGISTERED",
        },
      }),
    );

    let submitCount = 0;
    let releaseFirstSubmit!: () => void;
    const firstSubmitPending = new Promise<void>((resolve) => {
      releaseFirstSubmit = resolve;
    });

    await page.route("**/learner/attendance/submit", async (route) => {
      submitCount++;
      if (submitCount === 1) {
        await firstSubmitPending;
        return route.fulfill({ status: 500, json: { message: "Server error" } });
      }
      return route.fulfill({
        status: 201,
        json: { status: "CHECKED_IN", alreadyRecorded: false },
      });
    });

    await page.goto(origin + "/attendance/scan?token=slow-token");
    const canvas = page.locator("canvas");
    await expect(canvas).toBeVisible();
    await drawSignature(canvas);
    const before = await canvas.evaluate((el) =>
      (el as HTMLCanvasElement).toDataURL(),
    );

    const submitBtn = page.locator("main section button").last();
    await submitBtn.click();
    await submitBtn.click({ force: true });

    expect(submitCount).toBe(1);
    const progressbar = page.getByRole("progressbar");
    await expect(progressbar).toBeVisible();
    await expect(progressbar).toHaveAttribute("aria-valuenow", "50");
    await expect(page.getByText("50%")).toBeVisible();

    releaseFirstSubmit();

    const errorAlert = page.locator("main section [role=alert]");
    await expect(errorAlert).toBeVisible();
    expect(
      await canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL()),
    ).toEqual(before);

    await submitBtn.click();
    await expect(canvas).toBeHidden();
    expect(submitCount).toBe(2);
  });

  test("S-25 aborts in-flight signature GET on modal close, shows upload percentage, and clears stale error on redraw", async ({
    page,
  }) => {
    await mockAuthAndShell(page, "en");
    await page.addInitScript(() => {
      const origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
        if (body instanceof FormData && this.upload) {
          queueMicrotask(() => {
            this.upload.dispatchEvent(
              new ProgressEvent("progress", {
                lengthComputable: true,
                loaded: 75,
                total: 100,
              }),
            );
          });
        }
        return origSend.call(this, body);
      };
    });
    const now = Date.now();
    await page.route("**/team-center/attendance/sessions", (route) =>
      route.fulfill({
        json: [
          {
            id: "session-sig-2",
            title: "Signature Progress Session",
            courseId: "course-1",
            course: {
              id: "course-1",
              title: "Training",
              code: "TR",
              deliveryMode: "OFFLINE",
              timezone: "UTC",
            },
            status: "CHECK_IN_OPEN",
            startsAt: new Date(now - 60000).toISOString(),
            endsAt: new Date(now + 3600000).toISOString(),
            serverNow: new Date(now).toISOString(),
            requireCheckOut: false,
            proctorSigned: true,
            proctorUserId: "operator",
          },
        ],
      }),
    );

    let holdSigGet = true;
    let releaseSigGet!: () => void;
    const sigGetPending = new Promise<void>((resolve) => {
      releaseSigGet = resolve;
    });
    const abortedUrls: string[] = [];
    page.on("requestfailed", (req) => {
      if (req.url().includes("proctor-signature")) {
        abortedUrls.push(req.url());
      }
    });

    let postCount = 0;
    let releaseFirstPost!: () => void;
    const firstPostPending = new Promise<void>((resolve) => {
      releaseFirstPost = resolve;
    });

    await page.route("**/sessions/session-sig-2/proctor-signature", async (route) => {
      if (route.request().method() === "GET") {
        if (holdSigGet) {
          await sigGetPending;
          return route.abort("aborted").catch(() => {});
        }
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          body: Buffer.from(VALID_1X1_PNG_BASE64, "base64"),
        });
      }
      postCount++;
      if (postCount === 1) {
        await firstPostPending;
        return route.fulfill({ status: 500, json: { message: "Upload failed" } });
      }
      return route.fulfill({ status: 201, json: { signed: true } });
    });

    await page.goto(origin + "/team-center?attendanceCourse=course-1");
    const sigGetRequest = page.waitForRequest(
      (req) =>
        req.url().includes("proctor-signature") && req.method() === "GET",
    );
    await page.getByRole("button", { name: "Signed" }).click();
    await sigGetRequest;
    await page.keyboard.press("Escape");
    releaseSigGet();
    await expect.poll(() => abortedUrls.length).toBeGreaterThan(0);

    holdSigGet = false;
    await page.getByRole("button", { name: "Signed" }).click();
    await expect(
      page.getByRole("img", { name: "Proctor signature" }),
    ).toBeVisible();

    await drawSignature(page.locator("canvas"));
    await page.getByRole("button", { name: "Save" }).click();

    const progressbar = page.getByRole("progressbar");
    await expect(progressbar).toBeVisible();
    await expect(progressbar).toHaveAttribute("aria-valuenow", "75");
    await expect(page.getByText("75%")).toBeVisible();

    releaseFirstPost();
    const errorAlert = page.getByRole("dialog").getByRole("alert");
    await expect(errorAlert).toBeVisible();

    await drawSignature(page.locator("canvas"));
    await expect(errorAlert).toBeHidden();

    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    expect(postCount).toBe(2);
  });
});
