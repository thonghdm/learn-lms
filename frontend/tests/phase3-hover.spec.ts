import { expect, test, type Locator, type Page } from "@playwright/test";

const origin = process.env.LMS_TEST_WEB_URL;
const password = process.env.LMS_DEMO_PASSWORD;

test.skip(!password || !origin, "Requires seed-demo on an isolated PostgreSQL schema");
test.use({ viewport: { width: 1440, height: 960 } });

async function signIn(page: Page, username: "admin" | "student", theme: string) {
  await page.addInitScript((mode) => {
    localStorage.setItem("theme", mode);
    localStorage.setItem("lets-learn-admin-locale", "en");
  }, theme);
  const csrf = await page.request.get(origin + "/api/auth/csrf");
  const { csrfToken } = await csrf.json();
  const login = await page.request.post(origin + "/api/auth/callback/credentials", {
    form: { csrfToken, username, password: password!, json: "true" },
  });
  expect((await login.json()).url).not.toContain("error=");
}

async function appearance(target: Locator) {
  return target.evaluate(async (element) => {
    await Promise.allSettled(element.getAnimations().map((animation) => animation.finished));
    const style = getComputedStyle(element);
    return {
      background: style.backgroundColor,
      border: style.borderTopColor,
      shadow: style.boxShadow,
      translate: style.translate,
    };
  });
}

async function checkHover(
  target: Locator,
  property: "background" | "border" | "shadow",
  lift = 0,
) {
  const mouse = target.page().mouse;
  await mouse.move(1, 1);
  await target.scrollIntoViewIfNeeded();
  const rest = await appearance(target);
  await target.hover();
  await expect.poll(async () => (await appearance(target))[property]).not.toBe(rest[property]);
  await expect.poll(async () => (await appearance(target)).translate).toBe(
    lift ? "0px -" + lift + "px" : rest.translate,
  );
  await mouse.move(1, 1);
  await expect.poll(() => appearance(target)).toEqual(rest);
}

for (const theme of ["light", "dark"]) {
  test("Organization list retries after a network failure " + theme, async ({ page }) => {
    await signIn(page, "student", theme);
    const endpoint = /\/organizations$/;
    await page.route(endpoint, (route) =>
      route.request().resourceType() === "document" ? route.continue() : route.abort("failed"),
    );
    await page.goto(origin + "/organizations");
    const retry = page.getByRole("button", { name: /retry|try again/i });
    await expect(retry).toBeVisible();
    await page.unroute(endpoint);
    await retry.click();
    await expect(page.locator('main a[href="/organizations/demo-org-acme"]')).toBeVisible();
    await expect(retry).toHaveCount(0);
  });

  test("Required homework locks the next lesson " + theme, async ({ page }) => {
    test.skip(!process.env.LMS_TEST_LOCKED_LESSON, "Requires a lesson with pending required homework");
    await signIn(page, "student", theme);
    const path = origin + (process.env.LMS_TEST_LOCKED_LESSON ?? "");
    await page.goto(path);
    const locked = page.locator("aside ol li:nth-child(2) > div[title]");
    await expect(locked).toBeVisible();
    const rest = await appearance(locked);
    await locked.hover();
    expect(await appearance(locked)).toEqual(rest);
    await locked.click();
    await expect(page).toHaveURL(path);
    for (const width of [767, 768, 767, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await expect(page).toHaveURL(path);
    }
    await expect(locked).toBeVisible();
  });

  test("Organization member rows " + theme, async ({ page }) => {
    await signIn(page, "admin", theme);
    await page.goto(origin + "/organizations/demo-org-acme");
    await page.locator("#tab-people").click();
    await checkHover(page.locator("main tbody tr").first(), "background");
  });

  test("Review answers stay disabled " + theme, async ({ page }) => {
    await signIn(page, "student", theme);
    await page.goto(origin + "/dashboard/assessments/demo-overview-assessment");
    await page.getByRole("button", { name: "Review attempt" }).first().click();
    const answer = page.getByRole("radio").first();
    await expect(answer).toBeDisabled();
    const rest = await appearance(answer);
    await answer.hover();
    expect(await appearance(answer)).toEqual(rest);
    await checkHover(page.locator('button[aria-current="step"]').first(), "border");
  });

  for (const motion of ["no-preference", "reduce"] as const) {
    test("Certificate and invitation actions " + theme + " " + motion, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: motion });
      await signIn(page, "student", theme);
      for (const [path, name] of [
        ["/courses/demo-course-data/certificate", "Download certificate"],
        ["/organizations/demo-org-acme/certificates/demo-cert-student-sec-1", "Print or save as PDF"],
        ["/organizations/join?token=demo-invite-token-newhire", "Accept invitation"],
      ]) {
        await page.goto(origin + path);
        const button = page.getByRole("button", { name, exact: true });
        await expect(button).toBeEnabled();
        await checkHover(button, "background");
      }
    });

    test("Phase 3 pointer feedback " + theme + " " + motion, async ({ page }) => {
      test.setTimeout(90000);
      await page.emulateMedia({ reducedMotion: motion });
      await signIn(page, "student", theme);
      await page.goto(origin + "/organizations");
      await expect(page.locator("html")).toHaveClass(new RegExp(theme));
      const org = page.locator('main a[href="/organizations/demo-org-acme"]');
      await checkHover(org, "shadow", motion === "reduce" ? 0 : 2);
      await org.click();
      await checkHover(page.locator('[role="tab"][aria-selected="false"]').first(), "background", motion === "reduce" ? 0 : 1);
      const training = page.locator('section[aria-labelledby="training-list"] button').first();
      await checkHover(training, "shadow", motion === "reduce" ? 0 : 2);
      await training.click();
      await expect(training).toHaveAttribute("aria-expanded", "true");
      await checkHover(training, "shadow", motion === "reduce" ? 0 : 2);
      await page.goto(origin + "/courses/demo-course-data/lessons/demo-course-data-l1");
      await checkHover(page.locator('aside ol button:not([aria-current])').first(), "background");
      await page.goto(origin + "/dashboard/assessments/demo-overview-assessment");
      const start = page.getByRole("button", { name: "Start test" });
      await checkHover(start, "background");
      await start.click();
      const size = page.getByRole("group", { name: "Per page" })
        .getByRole("button", { name: "1 / page", exact: true });
      await checkHover(size, "shadow", motion === "reduce" ? 0 : 1);
      await size.hover();
      await page.mouse.down();
      await expect.poll(() => size.evaluate((el) => getComputedStyle(el).scale))
        .toBe(motion === "reduce" ? "none" : "0.97");
      await page.mouse.up();
      await expect(size).toHaveAttribute("aria-pressed", "true");
      await page.keyboard.press("Tab");
      const nextSize = page.getByRole("button", { name: "5 / page", exact: true });
      await expect(nextSize).toBeFocused();
      await expect(nextSize).toHaveCSS("outline-style", "solid");
      await page.keyboard.press("Enter");
      await expect(nextSize).toHaveAttribute("aria-pressed", "true");
      const answer = page.getByRole("radio").first();
      await checkHover(answer, "border");
      await answer.click();
      await expect(answer).toHaveAttribute("aria-checked", "true");
      await checkHover(answer, "background");
      await checkHover(page.locator('button[aria-current="step"]').first(), "background");
    });
  }
}

test.describe("Touch navigation", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("opens training without hover", async ({ page }) => {
    await signIn(page, "student", "light");
    await page.goto(origin + "/organizations");
    await page.locator('main a[href="/organizations/demo-org-acme"]').tap();
    const card = page.locator('section[aria-labelledby="training-list"] button').first();
    await card.tap();
    await expect(card).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#training-detail")).toBeVisible();
    await expect(card).toHaveCSS("translate", "none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  });
});
