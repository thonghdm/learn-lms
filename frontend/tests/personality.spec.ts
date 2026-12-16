import { expect, test, type Page } from "@playwright/test";

const origin = process.env.PERSONALITY_TEST_WEB_URL ?? "http://127.0.0.1:55470";
const apiOrigin = origin + "/api/bff";
const text = (value: string) => ({ en: value, vi: value, "zh-TW": value });
const answers = () =>
  new Map<string, { itemId: string; score: number; revision: number }>();

async function setup(
  page: Page,
  options: { failInvitation?: boolean; invite?: boolean; admin?: boolean } = {},
) {
  const saved = answers();
  let failSave = false;
  let attempt = false;
  let decisions: string[] = [];
  let shown = 0;
  const items = Array.from({ length: 28 }, (_, index) => ({
    id: "item-" + index,
    prompt: text("Statement " + (index + 1)),
  }));
  await page.addInitScript(() =>
    localStorage.setItem("lets-learn-admin-locale", "en"),
  );
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "test-user", name: "Learner", role: options.admin ? "admin" : "student" },
        accessToken: "test",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route(apiOrigin + "/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const headers = {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS",
    };
    if (req.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const path = url.pathname.slice("/api/bff".length);
    if (path === "/learner/notifications") {
      await route.fulfill({ json: { items: [], counts: { totalUnread: 0 } } });
      return;
    }
    if (path === "/personality/admin-access") {
      await route.fulfill({ headers, json: { reports: true } });
      return;
    }
    if (path === "/admin/personality/reports") {
      await route.fulfill({ headers, json: { period: "2026-11", rows: [{
        id: null, name: null, participation: { suppressed: true }, personality: { suppressed: true },
      }] } });
      return;
    }
    const overview = {
      available: true,
      canStart: true,
      currentAttemptId: attempt ? "attempt" : null,
      shareAggregates: false,
      latest: null,
    };
    if (path === "/personality/invitation/check") {
      await route.fulfill({
        status: options.failInvitation ? 503 : 200,
        headers,
        json: {
          ...overview,
          invite: Boolean(options.invite && !decisions.length),
        },
      });
      return;
    }
    if (path === "/personality/invitation") {
      decisions = [...decisions, req.postDataJSON().decision];
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (path === "/personality/invitation/shown") {
      shown += 1;
      await route.fulfill({ status: 204, headers });
      return;
    }
    if (path === "/personality/overview") {
      await route.fulfill({ headers, json: overview });
      return;
    }
    if (path.includes("/answers/")) {
      if (failSave) {
        await route.abort("internetdisconnected");
        return;
      }
      const itemId = path.split("/").at(-1)!;
      const { score, revision } = req.postDataJSON();
      const answer = { itemId, score, revision: revision + 1 };
      saved.set(itemId, answer);
      await route.fulfill({ headers, json: answer });
      return;
    }
    if (path.endsWith("/submit")) {
      await route.fulfill({ headers, json: { id: "result" } });
      return;
    }
    if (path === "/personality/results/result") {
      await route.fulfill({
        headers,
        json: {
          id: "result",
          personalityType: "XXXX",
          eiScore: 0,
          snScore: 0,
          tfScore: 0,
          jpScore: 0,
          attempt: { completedAt: "2026-12-10T07:00:00Z" },
        },
      });
      return;
    }
    if (path.startsWith("/personality/attempts")) {
      attempt = true;
      await route.fulfill({
        headers,
        json: {
          id: "attempt",
          name: text("Personality assessment"),
          items,
          answers: [...saved.values()],
        },
      });
      return;
    }
    await route.fulfill({ headers, json: {} });
  });
  return {
    setOffline: (value: boolean) => {
      failSave = value;
    },
    decisions: () => decisions,
    shown: () => shown,
  };
}

test("suppressed reports render a notice without revealing metrics", async ({ page }) => {
  await setup(page, { admin: true });
  await page.goto(origin + "/admin/personality/reports");
  await expect(page.getByText("Statistics are withheld to protect privacy.")).toHaveCount(2);
  await expect(page.getByText("Total people", { exact: true })).toHaveCount(0);
  await expect(page.getByText("NT", { exact: true })).toHaveCount(0);
});

for (const width of [320, 360, 767, 768, 1024, 1280, 1440]) {
  test("seven accessible options fit at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await setup(page);
    await page.goto(origin + "/personality");
    await page.getByRole("button", { name: "Start assessment" }).click();
    const question = page.getByRole("group", {
      name: "1. Statement 1",
      exact: true,
    });
    await expect(question.getByRole("radio")).toHaveCount(7);
    expect(
      await page
        .locator("main")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    const agree = question.getByRole("radio", {
      name: "Strongly agree",
      exact: true,
    });
    await expect(agree).not.toBeChecked();
    await agree.focus();
    await page.keyboard.press("Space");
    await expect(agree).toBeChecked();
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByText("Unanswered", { exact: true })).toHaveCount(6);
  });
}

test("recovers neutral answers after retry and reload, and submits four pages", async ({
  page,
}) => {
  const fixture = await setup(page);
  await page.goto(origin + "/personality");
  await page.getByRole("button", { name: "Start assessment" }).click();
  fixture.setOffline(true);
  await page
    .getByRole("radio", { name: "Neutral", exact: true })
    .first()
    .press("Space");
  await expect(page.getByText("Save failed")).toBeVisible();
  fixture.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("radio", { name: "Neutral", exact: true }).first(),
  ).toBeChecked();
  for (let index = 0; index < 4; index++) {
    const options = page.getByRole("radio", { name: "Neutral", exact: true });
    for (let item = 0; item < 7; item++) {
      const option = options.nth(item);
      if (!(await option.isChecked())) await option.press("Space");
    }
    if (index < 3)
      await page.getByRole("button", { name: "Continue", exact: true }).click();
  }
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(page).toHaveURL(/\/personality\/results\/result$/);
  await expect(page.getByText("Undetermined").first()).toBeVisible();
});

test("learners can decline an invitation and stay in the LMS", async ({
  page,
}) => {
  const fixture = await setup(page, { invite: true });
  await page.goto(origin);
  await page.getByRole("button", { name: "Decline" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(fixture.decisions()).toEqual(["DECLINED"]);
  await expect(page).toHaveURL(origin + "/");
});

test("records an invitation as shown after the dialog is rendered", async ({
  page,
}) => {
  const fixture = await setup(page, { invite: true });
  await page.goto(origin);
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(fixture.shown()).toBe(1);
});

test("an unavailable invitation API leaves LMS navigation usable", async ({ page }) => {
  test.setTimeout(60_000);
  await setup(page, { failInvitation: true });
  const check = page.waitForResponse(
    (response) =>
      response.url().endsWith("/invitation/check") && response.status() === 503,
  );
  await page.goto(origin);
  await check;
  await expect(page).toHaveURL(origin + "/");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
