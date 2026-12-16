import { expect, test, type Page } from "@playwright/test";

const origin = process.env.PERSONALITY_TEST_WEB_URL ?? "http://127.0.0.1:55470";
const apiOrigin = origin + "/api/bff";
const text = (value: string) => ({
  en: value + " EN",
  vi: value + " VI",
  "zh-TW": value + " ZH",
});

type LocaleCode = "en" | "vi" | "zh-TW";

const localeText: Record<
  LocaleCode,
  {
    start: string;
    continueBtn: string;
    submit: string;
    saved: string;
    saveFailed: string;
    ambiguous: string;
    likert: string[];
    defaultBadge: string;
  }
> = {
  en: {
    start: "Start assessment",
    continueBtn: "Continue",
    submit: "Submit assessment",
    saved: "Saved",
    saveFailed: "Save failed",
    ambiguous:
      "The outcome could not be confirmed due to a timeout or connection issue. Check the current status before trying again.",
    likert: [
      "Strongly agree",
      "Agree",
      "Slightly agree",
      "Neutral",
      "Slightly disagree",
      "Disagree",
      "Strongly disagree",
    ],
    defaultBadge: "Default version",
  },
  vi: {
    start: "Bắt đầu khảo sát",
    continueBtn: "Tiếp tục",
    submit: "Nộp bài khảo sát",
    saved: "Đã lưu",
    saveFailed: "Lưu thất bại",
    ambiguous:
      "Không xác định được kết quả xử lý do mất kết nối hoặc quá thời gian chờ. Hãy kiểm tra trạng thái hiện tại trước khi gửi lại.",
    likert: [
      "Hoàn toàn đồng ý",
      "Đồng ý",
      "Hơi đồng ý",
      "Trung lập",
      "Hơi không đồng ý",
      "Không đồng ý",
      "Hoàn toàn không đồng ý",
    ],
    defaultBadge: "Phiên bản mặc định",
  },
  "zh-TW": {
    start: "開始評估",
    continueBtn: "繼續",
    submit: "提交評估",
    saved: "已儲存",
    saveFailed: "儲存失敗",
    ambiguous:
      "因連線中斷或逾時而無法確認處理結果。請先確認目前狀態，再決定是否重新提交。",
    likert: [
      "非常同意",
      "同意",
      "有點同意",
      "中立",
      "有點不同意",
      "不同意",
      "非常不同意",
    ],
    defaultBadge: "預設版本",
  },
};

function makeXlsxBuffer() {
  return Buffer.from("PK\x03\x04mock-xlsx");
}

async function setupBase(
  page: Page,
  options: {
    locale?: LocaleCode;
    userId?: string;
    token?: string;
    role?: string;
    adminAccess?: Record<string, boolean>;
  } = {},
) {
  const locale = options.locale ?? "en";
  const token = options.token ?? "token-a";
  const userId = options.userId ?? "user-a";
  const role = options.role ?? "student";
  await page.addInitScript(
    ({ loc }) => {
      localStorage.setItem("lets-learn-admin-locale", loc);
    },
    { loc: locale },
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: userId, name: "User", role },
        accessToken: token,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  return {
    corsHeaders: {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    },
    adminAccess: options.adminAccess ?? {
      questions: false,
      createQuestion: false,
      editQuestion: false,
      assessments: false,
      createVersion: false,
      editVersion: false,
      publish: false,
      reports: false,
      settings: false,
      editSettings: false,
    },
  };
}

test("B1: invitation check cancels on navigation, stays read-only, handles slow later/decline, and isolates account switch", async ({
  page,
  context,
}) => {
  const { corsHeaders } = await setupBase(page);
  let activeToken = "token-a";
  let checkCount = 0;
  let shownCount = 0;
  const decisions: string[] = [];
  let failNextDecision = false;
  let delayCheckMs = 1500;
  const delayDecisionMs = 500;

  await page.unroute("**/api/auth/session");
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: activeToken, name: "User", role: "student" },
        accessToken: activeToken,
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );

  await page.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/api/bff".length);
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/learner/notifications") {
      await route.fulfill({
        headers: corsHeaders,
        json: { items: [], counts: { totalUnread: 0 } },
      });
      return;
    }
    if (path === "/personality/invitation/check") {
      checkCount += 1;
      const auth = req.headers()["authorization"];
      await new Promise((r) => setTimeout(r, delayCheckMs));
      await route.fulfill({
        headers: corsHeaders,
        json: {
          available: true,
          canStart: true,
          currentAttemptId: null,
          shareAggregates: false,
          latest: null,
          invite: auth === "Bearer token-a",
        },
      });
      return;
    }
    if (path === "/personality/invitation/shown") {
      shownCount += 1;
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/personality/invitation") {
      await new Promise((r) => setTimeout(r, delayDecisionMs));
      if (failNextDecision) {
        failNextDecision = false;
        await route.fulfill({ status: 500, headers: corsHeaders });
        return;
      }
      decisions.push(req.postDataJSON().decision);
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    await route.fulfill({
      headers: corsHeaders,
      json: {
        state: "NOT_STARTED",
        available: true,
        canStart: true,
        currentAttemptId: null,
        shareAggregates: false,
        latest: null,
      },
    });
  });

  await page.goto(origin + "/");
  await page.waitForTimeout(450);
  await page.goto(origin + "/personality");
  await page.waitForTimeout(1600);
  expect(shownCount).toBe(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  delayCheckMs = 50;
  await page.goto(origin + "/");
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(checkCount).toBeGreaterThanOrEqual(2);
  expect(shownCount).toBe(1);

  failNextDecision = true;
  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.getByRole("button", { name: "Decline" })).toBeDisabled();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();

  await page.getByRole("button", { name: "Later" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(decisions).toEqual(["DEFERRED"]);

  const tab2 = await context.newPage();
  await setupBase(tab2, { token: "token-a", userId: "token-a" });
  await tab2.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/api/bff".length);
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/learner/notifications") {
      await route.fulfill({
        headers: corsHeaders,
        json: { items: [], counts: { totalUnread: 0 } },
      });
      return;
    }
    if (path === "/personality/invitation/check") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          available: true,
          canStart: true,
          currentAttemptId: null,
          shareAggregates: false,
          latest: null,
          invite: false,
        },
      });
      return;
    }
    await route.fulfill({ headers: corsHeaders, json: {} });
  });
  await tab2.goto(origin + "/");
  await tab2.waitForTimeout(500);
  await expect(tab2.getByRole("dialog")).toHaveCount(0);
  await tab2.close();

  activeToken = "token-b";
  await page.reload();
  await page.waitForTimeout(500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(shownCount).toBe(1);
});

test("B2: handles answerChanged single retry without overwriting newer selection, ambiguous submit outcome, and history pagination/erase failure", async ({
  page,
}) => {
  test.setTimeout(40_000);
  const { corsHeaders } = await setupBase(page);
  const items = Array.from({ length: 28 }, (_, index) => ({
    id: "item-" + index,
    prompt: text("Statement " + (index + 1)),
  }));
  const saved = new Map<string, { itemId: string; score: number; revision: number }>();
  let putAttemptsForItem0 = 0;
  let forceConflictOnce = true;
  let submitCalls = 0;
  let failErase = true;

  const historyItems = Array.from({ length: 15 }, (_, idx) => ({
    id: "res-" + idx,
    personalityType: "ENFP",
    attempt: { completedAt: "2026-12-01T00:00:00Z" },
  }));

  await page.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice("/api/bff".length);
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/learner/notifications") {
      await route.fulfill({
        headers: corsHeaders,
        json: { items: [], counts: { totalUnread: 0 } },
      });
      return;
    }
    if (path === "/personality/overview") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          state: "COMPLETED",
          available: true,
          canStart: true,
          currentAttemptId: "attempt-1",
          shareAggregates: false,
          latest: {
            completedAt: "2026-12-01T00:00:00Z",
            result: { id: "res-0", personalityType: "ENFP" },
          },
        },
      });
      return;
    }
    if (path === "/personality/history") {
      const p = Number(url.searchParams.get("page") ?? "1");
      await new Promise((r) => setTimeout(r, 250));
      const slice = historyItems.slice((p - 1) * 10, p * 10);
      await route.fulfill({
        headers: corsHeaders,
        json: { items: slice, pagination: { total: 15 } },
      });
      return;
    }
    if (path === "/personality/data" && req.method() === "DELETE") {
      if (failErase) {
        await route.fulfill({ status: 500, headers: corsHeaders });
        return;
      }
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/personality/attempts/attempt-1") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          id: "attempt-1",
          name: text("Personality assessment"),
          items,
          answers: [...saved.values()],
        },
      });
      return;
    }
    if (path.includes("/answers/")) {
      const itemId = path.split("/").at(-1)!;
      const body = req.postDataJSON();
      if (itemId === "item-0") {
        putAttemptsForItem0 += 1;
        if (forceConflictOnce) {
          forceConflictOnce = false;
          saved.set("item-0", { itemId: "item-0", score: -1, revision: 1 });
          await new Promise((r) => setTimeout(r, 250));
          await route.fulfill({
            status: 409,
            headers: corsHeaders,
            json: { message: "answerChanged" },
          });
          return;
        }
      }
      const answer = {
        itemId,
        score: body.score,
        revision: body.revision + 1,
      };
      saved.set(itemId, answer);
      await route.fulfill({ headers: corsHeaders, json: answer });
      return;
    }
    if (path.endsWith("/submit")) {
      submitCalls += 1;
      await route.abort("timedout");
      return;
    }
    await route.fulfill({ headers: corsHeaders, json: {} });
  });

  await page.goto(origin + "/personality");
  const q1 = page.getByRole("group", { name: "1. Statement 1 EN", exact: true });
  await q1.getByRole("radio", { name: "Agree", exact: true }).click();
  await q1.getByRole("radio", { name: "Strongly agree", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  expect(putAttemptsForItem0).toBe(2);
  expect(saved.get("item-0")?.score).toBe(3);
  await expect(
    q1.getByRole("radio", { name: "Strongly agree", exact: true }),
  ).toBeChecked();

  for (let p = 0; p < 4; p++) {
    const neutrals = page.getByRole("radio", { name: "Neutral", exact: true });
    for (let i = 0; i < 7; i++) {
      if (p === 0 && i === 0) continue;
      await neutrals.nth(i).click();
    }
    if (p < 3) {
      await page.getByRole("button", { name: "Continue", exact: true }).click();
    }
  }
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(page.getByText(localeText.en.ambiguous)).toBeVisible();
  await page.waitForTimeout(400);
  expect(submitCalls).toBe(1);
  expect(saved.size).toBe(28);

  await page.goto(origin + "/profile");
  await page.getByRole("button", { name: "Assessment history" }).click();
  await expect(page.locator("a[href^='/personality/results/res-']")).toHaveCount(
    11,
  );
  const nextBtn = page.getByRole("button", { name: "Continue" });
  await nextBtn.click();
  await expect(nextBtn).toBeDisabled();
  await expect(page.locator("a[href^='/personality/results/res-']")).toHaveCount(
    6,
  );

  await page.getByRole("button", { name: "Delete assessment data" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete assessment data" })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.locator("a[href^='/personality/results/res-']")).toHaveCount(
    6,
  );
  failErase = false;
});

for (const loc of ["en", "vi", "zh-TW"] as const) {
  for (const width of [320, 360, 767, 768, 1280]) {
    test(`B3: ${loc} seven-radio layout, order, keyboard and <356px vertical stack at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 850 });
      const { corsHeaders } = await setupBase(page, { locale: loc });
      const items = Array.from({ length: 28 }, (_, index) => ({
        id: "item-" + index,
        prompt: text("Statement " + (index + 1)),
      }));
      await page.route(apiOrigin + "/**", async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname.slice("/api/bff".length);
        if (req.method() === "OPTIONS") {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        if (path === "/learner/notifications") {
          await route.fulfill({
            headers: corsHeaders,
            json: { items: [], counts: { totalUnread: 0 } },
          });
          return;
        }
        if (path === "/personality/overview") {
          await route.fulfill({
            headers: corsHeaders,
            json: {
              state: "IN_PROGRESS",
              available: true,
              canStart: true,
              currentAttemptId: "attempt-1",
              shareAggregates: false,
              latest: null,
            },
          });
          return;
        }
        if (path === "/personality/attempts/attempt-1") {
          await route.fulfill({
            headers: corsHeaders,
            json: {
              id: "attempt-1",
              name: text("Personality assessment"),
              items,
              answers: [],
            },
          });
          return;
        }
        if (path.includes("/answers/")) {
          const itemId = path.split("/").at(-1)!;
          const body = req.postDataJSON();
          await route.fulfill({
            headers: corsHeaders,
            json: { itemId, score: body.score, revision: body.revision + 1 },
          });
          return;
        }
        await route.fulfill({ headers: corsHeaders, json: {} });
      });

      await page.goto(origin + "/personality");
      const copy = localeText[loc];
      const suffix = loc === "en" ? "EN" : loc === "vi" ? "VI" : "ZH";
      const group = page.getByRole("group", {
        name: `1. Statement 1 ${suffix}`,
        exact: true,
      });
      const radios = group.getByRole("radio");
      await expect(radios).toHaveCount(7);
      for (let i = 0; i < 7; i++) {
        await expect(radios.nth(i)).toHaveAttribute("aria-label", copy.likert[i]);
      }
      const grid = group.locator("div.grid").first();
      const box = await grid.boundingBox();
      expect(box).toBeTruthy();
      const cols = await grid.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
      );
      if (box!.width < 356) {
        expect(cols).toBe(1);
      } else {
        expect(cols).toBe(7);
      }
      expect(
        await page
          .locator("main")
          .first()
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);

      await radios.nth(0).focus();
      await page.keyboard.press("Space");
      await expect(radios.nth(0)).toBeChecked();
      await expect(page.getByText(copy.saved, { exact: true })).toBeVisible();
    });
  }
}

test("B3: admin first authorized tab, default-version badge, Excel upload modal lifecycle, and B9 controlled-clock cooldown", async ({
  page,
}) => {
  await page.clock.install();
  const { corsHeaders } = await setupBase(page, {
    role: "admin",
    adminAccess: {
      questions: false,
      createQuestion: false,
      editQuestion: false,
      assessments: false,
      createVersion: false,
      editVersion: false,
      publish: false,
      reports: true,
      settings: false,
      editSettings: false,
    },
  });

  let reportCalls = 0;
  let failReport = false;
  const commitDelayMs = 400;
  let questionListCalls = 0;
  let imported = false;

  await page.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/api/bff".length);
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/learner/notifications") {
      await route.fulfill({
        headers: corsHeaders,
        json: { items: [], counts: { totalUnread: 0 } },
      });
      return;
    }
    if (path === "/personality/admin-access") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          questions: true,
          createQuestion: true,
          editQuestion: true,
          assessments: true,
          createVersion: true,
          editVersion: true,
          publish: true,
          reports: true,
          settings: true,
          editSettings: true,
        },
      });
      return;
    }
    if (path === "/admin/personality/reports") {
      reportCalls += 1;
      if (failReport) {
        await route.fulfill({ status: 500, headers: corsHeaders });
        return;
      }
      await route.fulfill({
        headers: corsHeaders,
        json: {
          period: "2026-11",
          rows: [
            {
              id: null,
              name: null,
              participation: { suppressed: true },
              personality: { suppressed: true },
            },
          ],
        },
      });
      return;
    }
    if (path === "/admin/personality/assessments") {
      await route.fulfill({
        headers: corsHeaders,
        json: [
          {
            id: "v1",
            number: 1,
            status: "PUBLISHED",
            isDefault: false,
            name: text("Version 1"),
            description: text("Desc 1"),
            minimumMinutes: 5,
            maximumMinutes: 7,
            items: [],
          },
          {
            id: "v2",
            number: 2,
            status: "PUBLISHED",
            isDefault: true,
            name: text("Version 2"),
            description: text("Desc 2"),
            minimumMinutes: 5,
            maximumMinutes: 7,
            items: [],
          },
        ],
      });
      return;
    }
    if (path === "/admin/personality/questions") {
      questionListCalls += 1;
      await route.fulfill({
        headers: corsHeaders,
        json: {
          items: imported
            ? [
                {
                  id: "q-new",
                  code: "UI_Q1",
                  dimension: "EI",
                  trait: "E",
                  active: true,
                  prompt: text("Question 1"),
                },
              ]
            : [],
          pagination: { page: 1, pageSize: 20, total: imported ? 1 : 0 },
          counts: [],
        },
      });
      return;
    }
    if (path === "/admin/personality/questions/import/preview") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          rows: [
            { rowNumber: 2, question: { code: "UI_Q1" }, errors: [] },
          ],
        },
      });
      return;
    }
    if (path === "/admin/personality/questions/import/commit") {
      await new Promise((r) => setTimeout(r, commitDelayMs));
      imported = true;
      await route.fulfill({ headers: corsHeaders, json: { count: 1 } });
      return;
    }
    await route.fulfill({ headers: corsHeaders, json: {} });
  });

  await page.goto(origin + "/admin/personality/reports");
  await expect(
    page.getByText("Statistics are withheld to protect privacy."),
  ).toHaveCount(2);
  const initialCalls = reportCalls;

  await page.clock.runFor(300_000);
  expect(reportCalls).toBe(initialCalls);

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(2_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(5_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(100);
  expect(reportCalls).toBe(initialCalls + 1);

  failReport = true;
  await page.clock.runFor(16_000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.clock.runFor(200);
  expect(reportCalls).toBe(initialCalls + 2);
  await expect(
    page.getByText("Statistics are withheld to protect privacy."),
  ).toHaveCount(2);

  await page.goto(origin + "/admin/personality/assessments");
  await expect(page.getByText("Default version")).toHaveCount(1);

  await page.goto(origin + "/admin/personality/questions");
  const initialQCalls = questionListCalls;
  await page.getByRole("button", { name: "Import Excel" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "questions.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: makeXlsxBuffer(),
  });
  await dialog.getByRole("button", { name: "Preview" }).click();
  await expect(dialog.getByText("UI_Q1")).toBeVisible();
  await dialog.locator("button", { hasText: "Import Excel" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await page.clock.runFor(commitDelayMs + 100);
  await expect(dialog).toHaveCount(0);
  expect(questionListCalls).toBeGreaterThan(initialQCalls);
});

test("B3: redirects /admin/personality to first authorized tab", async ({
  page,
}) => {
  const { corsHeaders } = await setupBase(page, { role: "admin" });
  await page.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/api/bff".length);
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders });
      return;
    }
    if (path === "/learner/notifications") {
      await route.fulfill({
        headers: corsHeaders,
        json: { items: [], counts: { totalUnread: 0 } },
      });
      return;
    }
    if (path === "/personality/admin-access") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          questions: false,
          assessments: false,
          reports: true,
          settings: false,
        },
      });
      return;
    }
    if (path === "/admin/personality/reports") {
      await route.fulfill({
        headers: corsHeaders,
        json: {
          period: "2026-11",
          rows: [
            {
              id: null,
              name: null,
              participation: { suppressed: true },
              personality: { suppressed: true },
            },
          ],
        },
      });
      return;
    }
    await route.fulfill({ headers: corsHeaders, json: {} });
  });

  await page.goto(origin + "/admin/personality");
  await expect(page).toHaveURL(/\/admin\/personality\/reports$/);
});
