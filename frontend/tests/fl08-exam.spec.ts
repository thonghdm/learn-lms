import { expect, test } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";

for (const timed of [true, false]) {
  test(`FL08 restores only the owner's ${timed ? "timed" : "untimed"} draft`, async ({ page }) => {
    test.setTimeout(45000);
    page.setDefaultTimeout(8000);
    let owner = "alice";
    let posts = 0;
    const started = new Date();
    const session = timed
      ? {
          id: "session-a",
          mode: "TIMED",
          startedAt: started.toISOString(),
          expiresAt: new Date(+started + 300000).toISOString(),
        }
      : {
          id: "session-u",
          mode: "UNTIMED",
          startedAt: started.toISOString(),
          expiresAt: null,
        };
    let active = false;
    await page.route("**/api/auth/session", route => route.fulfill({ json: {
      user: { id: owner, name: owner, role: "student" }, accessToken: owner, expires: "2099-01-01T00:00:00Z",
    } }));
    await page.route("**/api/bff/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/submit")) {
        posts++;
        return route.abort();
      }
      if (path.endsWith("/start")) active = true;
      if (!path.includes("/assessments/")) return route.fulfill({ json: { items: [], counts: { totalUnread: 0 } } });
      const running = active && owner === "alice";
      return route.fulfill({ json: {
        id: "exam08", title: "Exam FL08", answerRevealRule: "NEVER", graded: true, allowRetake: true,
        totalPoints: 1, passScore: 1, canTake: true, questionCount: 1,
        timeLimitEnabled: timed, timeLimitMinutes: timed ? 5 : null,
        session: running ? session : null, serverTime: new Date().toISOString(),
        attempts: [], questions: !timed || running ? [{
          id: "q1", type: "SINGLE_CHOICE", prompt: "Question FL08", order: 1, points: 1,
          options: ["Alpha08", "Beta08"],
        }] : [],
      } });
    });
    await page.setViewportSize({ width: 767, height: 900 });
    await page.goto(origin + "/dashboard/assessments/exam08");
    const start = page.getByRole("button", { name: /Bắt đầu làm bài|Start test/i });
    await start.click({ timeout: 15000 });
    await page.getByText("Alpha08", { exact: true }).click();
    const key = "lms_exam_draft:alice:exam08:" + (timed ? "session-a" : "session-u");
    const draft = () => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? "null"), key);
    await expect.poll(async () => (await draft())?.answers).toEqual({ q1: [0] });
    const saved = await draft();
    for (const width of [768, 767]) await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(1200);
    expect(await draft()).toEqual(saved);
    await page.reload();
    const resume = page.getByRole("button", { name: /Tiếp tục làm bài|Resume draft/i });
    await resume.click();
    await expect(page.getByText("Alpha08", { exact: true })).toBeVisible();
    if (!timed) {
      await page.getByRole("button", { name: /Kiểm tra & Nộp bài|Review & submit/i }).first().click();
      await page.getByRole("button", { name: /Xác nhận nộp bài|Confirm submit/i }).click();
      await expect.poll(() => posts).toBe(1);
      await page.waitForTimeout(1200);
      expect(posts).toBe(1);
      expect((await draft()).answers).toEqual({ q1: [0] });
    }
    owner = "bob";
    await page.reload();
    await expect(start).toBeVisible();
    await expect(resume).toHaveCount(0);
    expect((await draft()).answers).toEqual({ q1: [0] });
  });
}

test("FL08 untimed expiration returns to lobby without submit and timed dueAt caps countdown", async ({ page }) => {
  test.setTimeout(45000);
  page.setDefaultTimeout(8000);
  let posts = 0;
  let overdue = false;
  let tokenVersion = 1;
  let activeUntimedExp = false;
  const dueSoon = new Date(Date.now() + 2500).toISOString();
  await page.route("**/api/auth/session", route => route.fulfill({ json: {
    user: { id: "alice", name: "alice", role: "student" },
    accessToken: `alice-v${tokenVersion}`,
    expires: "2099-01-01T00:00:00Z",
  } }));
  await page.route("**/api/bff/**", route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/submit")) {
      posts++;
      return route.fulfill({ status: 500, json: {} });
    }
    if (!path.includes("/assessments/")) return route.fulfill({ json: { items: [], counts: { totalUnread: 0 } } });
    if (path.includes("untimed-exp") && path.endsWith("/start")) {
      activeUntimedExp = true;
    }
    if (path.includes("timed-cap")) {
      const now = Date.now();
      return route.fulfill({ json: {
        id: "timed-cap", title: "Timed Cap", answerRevealRule: "NEVER", graded: true, allowRetake: true,
        totalPoints: 1, passScore: 1, canTake: true, lockedReason: null, questionCount: 1,
        timeLimitEnabled: true, timeLimitMinutes: 5,
        dueAt: new Date(now + 45_000).toISOString(),
        session: { id: "s-cap", startedAt: new Date(now).toISOString(), expiresAt: new Date(now + 300_000).toISOString() },
        serverTime: new Date(now).toISOString(),
        attempts: [],
        questions: [{ id: "q1", type: "SINGLE_CHOICE", prompt: "Cap Q", order: 1, points: 1, options: ["OptA", "OptB"] }],
      } });
    }
    return route.fulfill({ json: {
      id: "untimed-exp", title: "Untimed Exp", answerRevealRule: "NEVER", graded: true, allowRetake: true,
      totalPoints: 1, passScore: 1, canTake: !overdue, lockedReason: overdue ? "OVERDUE" : null, questionCount: 1,
      timeLimitEnabled: false, timeLimitMinutes: null, dueAt: dueSoon,
      session: activeUntimedExp && !overdue ? { id: "s-untimed-exp", mode: "UNTIMED", startedAt: new Date().toISOString(), expiresAt: null } : null,
      serverTime: new Date().toISOString(),
      attempts: [],
      questions: activeUntimedExp ? [{ id: "q1", type: "SINGLE_CHOICE", prompt: "Exp Q", order: 1, points: 1, options: ["AlphaExp", "BetaExp"] }] : [],
    } });
  });
  await page.goto(origin + "/dashboard/assessments/untimed-exp");
  await page.getByRole("button", { name: /Bắt đầu làm bài|Start test/i }).click({ timeout: 15000 });
  await page.getByText("AlphaExp", { exact: true }).click();
  overdue = true;
  await expect(page.locator("p", { hasText: /Đã quá hạn|Overdue/i })).toBeVisible({ timeout: 10000 });
  expect(posts).toBe(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("lms_exam_draft:alice:untimed-exp:s-untimed-exp") ?? "null"));
  expect(saved?.answers).toEqual({ q1: [0] });

  await page.goto(origin + "/dashboard/assessments/timed-cap");
  await page.getByRole("button", { name: /Bắt đầu làm bài|Start test/i }).click({ timeout: 15000 });
  const clock = page.getByRole("timer").filter({ hasText: /^00:[0-4]\d$/ });
  await expect(clock).toBeVisible();
  await page.getByText("OptA", { exact: true }).click();
  tokenVersion = 2;
  await page.evaluate(() => { window.dispatchEvent(new Event("visibilitychange")); });
  await expect(page.getByText("OptA", { exact: true })).toBeVisible();
  const capDraft = await page.evaluate(() => JSON.parse(localStorage.getItem("lms_exam_draft:alice:timed-cap:s-cap") ?? "null"));
  expect(capDraft?.answers).toEqual({ q1: [0] });
});
