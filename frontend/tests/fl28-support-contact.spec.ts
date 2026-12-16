import { getMessages, type Locale } from "../lib/i18n";
import { test, expect, type Page } from "@playwright/test";
import { resolveSupportEmail } from "../lib/site-config";

const origin = process.env.LMS_TEST_WEB_URL ?? "http://localhost:3000";
const recipient = "qa+support@example.test";
const locales = { vi: "ĐĂNG KÝ", "zh-TW": "報名", en: "ENROLL" };
const routes = ["/", "/about", "/privacy", "/terms", "/help", "/contact"];

test("recipient configuration", () => {
  for (const value of [
    undefined,
    "",
    "   ",
    "bad",
    "a@b",
    "x..a@example.test",
    recipient + "?bcc=b@example.test",
    "x%0acc@example.test",
    "a,b@example.test",
    "a\r\nBcc:b@example.test",
    "a@-domain.test",
  ]) {
    expect(resolveSupportEmail(value)).toBe("");
  }
  expect(resolveSupportEmail(" " + recipient + " ")).toBe(recipient);
});

async function setup(page: Page, locale: string, role = "") {
  await page.addInitScript((lang) => {
    if (!localStorage.getItem("lets-learn-admin-locale"))
      localStorage.setItem("lets-learn-admin-locale", lang);
    document.addEventListener(
      "click",
      (event) => {
        const a = (event.target as Element).closest('a[href^="mailto:"]');
        if (!a) return;
        event.preventDefault();
        const root = document.documentElement;
        root.dataset.uri = a.getAttribute("href")!;
        root.dataset.count = String(Number(root.dataset.count ?? 0) + 1);
      },
      true,
    );
  }, locale);
  await page.route("**/api/auth/session", (r) =>
    r.fulfill({
      json: role
        ? {
            user: { id: "user-1", name: "Test User", role },
            accessToken: "fixture",
            expires: "2099-01-01T00:00:00Z",
          }
        : null,
    }),
  );
  await page.route("**/api/bff/**", (r) =>
    r.fulfill({
      json: {
        items: [],
        counts: {},
        pagination: {},
        siteName: "Test LMS",
        capabilities: { update: true },
        watermarkFields: [],
        videoIdleTimeoutSeconds: 900,
        updatedAt: "2026-12-15T10:00:00.000Z",
      },
    }),
  );
  await page.route("**/api/bff/courses**", (r) => r.fulfill({ json: [] }));
  page.on("pageerror", (error) => {
    throw error;
  });
}

for (const [locale, keyword] of Object.entries(locales)) {
  const copy = getMessages(locale as Locale);
  for (const width of [390, 767, 768, 1280]) {
    test(`layout and FAQ ${locale} ${width}`, async ({ page }) => {
      test.setTimeout(90000);
      await setup(page, locale, "admin");
      await page.setViewportSize({ width, height: 844 });
      for (const path of [...routes, "/courses", "/admin/settings"]) {
        await page.goto(origin + path);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        const footer = page.locator("footer");
        await expect(footer).toHaveText(
          "© 2026 Let's Learn. All rights reserved.",
        );
        await expect(footer).toHaveCSS("text-align", "center");
        await expect(footer.locator("a")).toHaveCount(0);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          path,
        ).toBeLessThanOrEqual(width);
        expect(new URL(page.url()).pathname).toBe(path);
        if (path === "/")
          await expect(page.locator("#cta-heading")).toHaveCount(0);
        if (path === "/admin/settings")
          await expect(page.locator("#settings-site-name")).toBeVisible();
        if (path !== "/help") continue;
        if (width === 390) {
          await page.locator("button[aria-expanded]:visible").last().click();
          await expect(page.getByRole("dialog")).toBeVisible();
          await page.keyboard.press("Escape");
        }
        await expect(page.locator('main a[href="/courses"]')).toBeVisible();
        await page.locator('main a[href="#faq"]').click();
        await expect(page.locator("#faq-heading")).toBeInViewport();
        const input = page.locator("#faq input");
        const items = page.locator("#faq summary");
        await expect(items).toHaveCount(6);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollHeight > innerHeight,
          ),
        ).toBe(true);
        await input.fill("   ");
        await expect(items).toHaveCount(6);
        await input.fill(copy.learnerSupport.faqs[0].answer);
        await expect(items).toHaveCount(1);
        await input.fill(keyword);
        await expect(items.first()).toBeVisible();
        await input.fill("<>&#%???");
        await expect(items).toHaveCount(0);
        await expect(page.locator("#faq")).toContainText(
          copy.learnerSupport.empty,
        );
        await page.locator("#faq button").press("Enter");
        await expect(items).toHaveCount(6);
      }
    });
  }
  test("draft " + locale, async ({ page }) => {
    await setup(page, locale);
    await page.setViewportSize({
      width: locale === "en" ? 1280 : 390,
      height: 844,
    });
    await page.goto(origin + "/contact");
    const submit = page.locator("form button[type=submit]");
    if (process.env.FL28_EMPTY) {
      await expect(submit).toBeDisabled();
      await expect(page.locator('a[href^="mailto:"]')).toHaveCount(0);
      return;
    }
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator('a[href^="mailto:"]').first()).toHaveAttribute(
      "href",
      "mailto:" + recipient,
    );
    await page.fill("#firstName", "   ");
    await page.fill("#email", "invalid");
    await page.fill("#subject", " ");
    await page.fill("#message", "123456789");
    await submit.click();
    await expect(page.locator("#firstName")).toBeFocused();
    await expect(page.locator("form [aria-invalid=true]")).toHaveCount(4);
    const subject = "Hỏi 課程 + &bcc=test#%?";
    const message = subject + "\nLine two";
    await expect(page.locator("#firstName-error")).toHaveText(
      copy.learnerSupport.invalidName,
    );
    await page.fill("#firstName", "Hà");
    await page.fill("#email", "user@example.test");
    await page.fill("#subject", subject);
    await page.fill("#message", message);
    if (locale === "vi") await page.press("#subject", "Enter");
    else await submit.dblclick();
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-count", "1");
    const uri = new URL((await html.getAttribute("data-uri"))!);
    expect(uri.pathname).toBe(recipient);
    expect([...uri.searchParams.keys()]).toEqual(["subject", "body"]);
    expect(uri.searchParams.get("subject")).toBe(subject);
    expect(uri.searchParams.get("body")).toBe(
      `${copy.profileSettings.name}: Hà\n${copy.profileSettings.email}: user@example.test\n\n${message}`,
    );
    expect(uri.searchParams.get("body")).toContain("\n\n" + message);
    await expect(page.locator("form [role=status]")).toContainText(recipient);
    await expect(page.locator("#message")).toHaveValue(message);
  });
}

for (const role of ["", "student"])
  test("navigation " + (role || "guest"), async ({ page }) => {
    test.setTimeout(90000);
    await setup(page, "en", role);
    await page.route("**/api/bff/site-settings/public", async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 250));
      await r.abort();
    });
    for (const path of routes) {
      await page.goto(origin + path);
      await page.reload();
      await expect(page.locator("main h1").first()).toBeVisible();
      expect(new URL(page.url()).pathname).toBe(path);
      if (path === "/")
        await expect(page.locator("#cta-heading")).toHaveCount(role ? 0 : 1);
    }
    await page.locator('main a[href="/help#faq"]').click();
    await expect(page.locator("#faq-heading")).toBeInViewport();
    await page.goBack();
    await expect(page).toHaveURL(origin + "/contact");
    await page.goto(origin + "/help#faq");
    await expect(page.locator("#faq-heading")).toBeInViewport();
    for (const lang of ["vi", "zh-TW", "en"]) {
      await page.evaluate((l) => {
        localStorage.setItem("lets-learn-admin-locale", l);
        window.dispatchEvent(new Event("lets-learn-locale-change"));
      }, lang);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("#faq-heading")).toHaveText(
        getMessages(lang as Locale).learnerSupport.faq,
      );
      await page.reload();
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
    }
    await page.locator('main a[href="/contact"]').first().click();
    await expect(page).toHaveURL(origin + "/contact");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    if (!role) {
      await page.goto(origin + "/admin/settings");
      await expect(page).toHaveURL(origin + "/auth/signin");
    }
  });

for (const locale of Object.keys(locales))
  test("short sign-in " + locale, async ({ page }) => {
    await setup(page, locale);
    for (const width of [390, 767, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(origin + "/auth/signin");
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("footer")).toHaveText(
        "© 2026 Let's Learn. All rights reserved.",
      );
      await expect(page.locator("footer")).toHaveCSS("text-align", "center");
      await expect(page.locator("footer")).toBeInViewport();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollHeight - innerHeight,
        ),
      ).toBe(0);
    }
  });

test("dark mode, validation boundaries and draft privacy", async ({ page }) => {
  await setup(page, "en");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 767, height: 844 });
  const exposed: string[] = [];
  const marker = "private-fixture-28";
  page.on("request", (request) => {
    if ((request.url() + request.postData()).includes(marker))
      exposed.push("request");
  });
  page.on("console", (entry) => {
    if (entry.text().includes(marker)) exposed.push("console");
  });
  await page.goto(origin + "/contact");
  await expect(page.locator("html")).toHaveClass(/dark/);
  const form = page.locator("form");
  await form.locator("button[type=submit]").click();
  await expect(form.locator("[aria-invalid=true]")).toHaveCount(4);
  await page.fill("#firstName", "Test");
  await page.fill("#email", "tester@example.test");
  await page.fill("#subject", marker);
  await page.fill("#message", "          ");
  await page.press("#subject", "Enter");
  await expect(page.locator("#message")).toBeFocused();
  await page.fill("#message", "1234567890");
  await page.press("#subject", "Enter");
  await expect(form.getByRole("status")).toBeVisible();
  await page.fill("#message", marker.repeat(250));
  await page.press("#subject", "Enter");
  await expect(page.locator("html")).toHaveAttribute("data-count", "2");
  const uri = new URL((await page.locator("html").getAttribute("data-uri"))!);
  expect(uri.searchParams.get("body")).toContain(marker.repeat(250));
  await page.locator('main a[href="/help"]').click();
  await expect(page.locator("#faq")).toBeVisible();
  expect(exposed).toEqual([]);
});
