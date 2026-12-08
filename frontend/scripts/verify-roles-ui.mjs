import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  loadTypeScript,
  root,
  modules,
  helpers,
} from "./verify-role-permissions.mjs";

// Uses the production verification build and mocked HTTP contracts; never changes a real database.
const require = createRequire(import.meta.url);
const baseURL = "http://127.0.0.1:3218";
const server = spawn(
  process.execPath,
  [
    require.resolve("next/dist/bin/next"),
    "start",
    "-p",
    "3218",
    "--hostname",
    "127.0.0.1",
  ],
  {
    cwd: root,
    env: { ...process.env, NEXT_BUILD_DIR: ".next-verify" },
    stdio: "pipe",
    windowsHide: true,
  },
);
let serverOutput = "";
server.stdout.on("data", (data) => {
  serverOutput += data;
});
server.stderr.on("data", (data) => {
  serverOutput += data;
});
const output = await mkdtemp(join(tmpdir(), "lms-roles-ui-"));
let browser;
let checks = 0;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null) throw new Error(serverOutput);
    try {
      if ((await fetch(baseURL)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (attempt === 99) throw new Error("Preview server did not start");
  }
  browser = await chromium.launch({
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL || "chrome",
  });
  for (const [locale, exportName] of [
    ["vi", "vi"],
    ["en", "en"],
    ["zh-TW", "zhTW"],
  ]) {
    const messages = loadTypeScript(
      resolve(root, `lib/i18n/locales/${locale}.ts`),
    )[exportName];
    const d = messages.roles,
      c = messages.common.admin;
    for (const theme of ["light", "dark"]) {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 1040 },
        colorScheme: theme,
      });
      await context.addInitScript(
        ({ locale, theme }) => {
          localStorage.setItem("lets-learn-admin-locale", locale);
          localStorage.setItem("theme", theme);
        },
        { locale, theme },
      );
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const makeRole = (code, level, extra = {}) => ({
        id: randomUUID(),
        code,
        level,
        nameI18n: {
          vi: `${code} tiếng Việt`,
          en: `${code} English`,
          "zh-TW": `${code} 中文`,
        },
        isSystemAdmin: false,
        isDefault: false,
        userCount: 0,
        permissions: {},
        ...extra,
      });
      let roles = [
        makeRole("ADMIN", 1, { isSystemAdmin: true, userCount: 1 }),
        makeRole("G5", 2, {
          permissions: helpers.presetPermissions("regionalManager", modules),
          userCount: 4,
        }),
        makeRole("G4", 3, {
          permissions: helpers.presetPermissions("storeManager", modules),
          userCount: 2,
        }),
        makeRole("G3", 4, {
          permissions: helpers.presetPermissions("deputy", modules),
        }),
        makeRole("G1", 5, { isDefault: true }),
        makeRole("CUSTOM", 6),
      ];
      const admin = roles[0],
        custom = roles[5];
      const originalName = { ...custom.nameI18n };
      let serverModules = modules;
      const writes = [],
        reorders = [];
      await page.route("**/api/auth/session", (route) =>
        route.fulfill({
          json: {
            user: {
              id: randomUUID(),
              name: "Admin",
              email: "ui@test.invalid",
              role: "admin",
            },
            accessToken: "ui-test-only",
            expires: "2099-01-01T00:00:00.000Z",
          },
        }),
      );
      await page.route("http://localhost:3001/**", async (route) => {
        const request = route.request(),
          url = new URL(request.url());
        const headers = {
          "Access-Control-Allow-Origin": baseURL,
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        };
        if (request.method() === "OPTIONS")
          return route.fulfill({ status: 204, headers });
        if (url.pathname === "/admin/roles/reorder") {
          const payload = request.postDataJSON();
          reorders.push(payload);
          roles = [
            admin,
            ...payload.orderedIds.map((id, index) => ({
              ...roles.find((role) => role.id === id),
              level: index + 2,
            })),
          ];
          await new Promise((resolve) => setTimeout(resolve, 150));
          return route.fulfill({ headers, json: payload });
        }
        if (request.method() === "POST" && url.pathname === "/admin/roles") {
          const payload = request.postDataJSON();
          writes.push({ method: "POST", payload });
          const role = makeRole(payload.code, payload.level, payload);
          roles.push(role);
          return route.fulfill({ status: 201, headers, json: role });
        }
        if (url.pathname === "/admin/roles")
          return route.fulfill({
            headers,
            json: { items: roles, modules: serverModules },
          });
        const id = url.pathname.match(/^\/admin\/roles\/([^/]+)$/)?.[1];
        const role = roles.find((item) => item.id === id);
        if (role) {
          if (request.method() === "PATCH") {
            const payload = request.postDataJSON();
            writes.push({ method: "PATCH", payload });
            Object.assign(role, payload);
          }
          return route.fulfill({
            headers,
            json: { ...role, modules: serverModules },
          });
        }
        return route.fulfill({ headers, json: {} });
      });
      const go = async (path) => {
        await page.goto(`${baseURL}${path}`);
      };
      const row = (code) =>
        page
          .locator("tbody > tr")
          .filter({ has: page.getByText(code, { exact: true }) });
      await go("/admin/roles");
      await expect(
        page.getByRole("heading", { name: d.title, exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        page.getByText(d.totalDescription(6), { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        row("ADMIN").getByText(d.fullAccess, { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        row("G5").getByText(d.adminPermissions(19), { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        row("G1").getByText(d.learnerOnly, { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        row("G1").getByRole("button", { name: new RegExp(`^${c.delete}:`) }),
      ).toBeDisabled();
      checks++;
      await expect(
        row("G4").getByRole("button", { name: new RegExp(`^${c.delete}:`) }),
      ).toBeDisabled();
      checks++;
      expect(await row("ADMIN").getAttribute("draggable")).toBeNull();
      checks++;
      await row("G5")
        .getByRole("button", { name: roles[1].nameI18n[locale], exact: true })
        .press("ArrowDown");
      await expect.poll(() => reorders.length).toBe(1);
      checks++;
      expect(reorders[0].orderedIds).not.toContain(admin.id);
      checks++;
      await expect(page.locator("tbody > tr").first()).toContainText("ADMIN");
      checks++;
      await expect(row("G5")).toContainText("3");
      checks++;
      await expect(row("G5")).toHaveAttribute("draggable", "true");
      await row("CUSTOM").dragTo(row("G3"));
      await expect.poll(() => reorders.length).toBe(2);
      checks++;
      expect(reorders[1].orderedIds).not.toContain(admin.id);
      checks++;
      await expect(page.locator("tbody > tr").first()).toContainText("ADMIN");
      checks++;
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: join(output, `${locale}-${theme}-list.png`),
        fullPage: true,
      });

      await go("/admin/roles/new");
      const name = page.getByLabel(d.vietnameseName, { exact: true });
      await name.fill("Phó quản lý Đà Nẵng");
      await expect(page.getByLabel(d.code, { exact: true })).toHaveValue(
        "PHO_QUAN_LY_DA_NANG",
      );
      checks++;
      await page.getByLabel(d.code, { exact: true }).fill("G_NEW");
      await name.fill("Tên vai trò mới");
      await expect(page.getByLabel(d.code, { exact: true })).toHaveValue(
        "G_NEW",
      );
      checks++;
      await expect(
        page.getByText(d.permissionCount(0, 51), { exact: true }),
      ).toBeVisible();
      checks++;
      for (const [preset, count] of [
        ["deputy", 6],
        ["storeManager", 13],
        ["regionalManager", 19],
        ["learner", 0],
      ]) {
        await page
          .getByRole("button", { name: d.presets[preset], exact: true })
          .click();
        await expect(
          page.getByText(d.permissionCount(count, 51), { exact: true }),
        ).toBeVisible();
        checks++;
      }
      for (const group of Object.values(d.groups)) {
        await expect(page.getByText(group, { exact: true })).toBeVisible();
        checks++;
      }
      const homework = page
        .getByRole("row")
        .filter({
          has: page.getByText(d.modules.course_homework, { exact: true }),
        });
      await expect(homework.getByRole("checkbox")).toHaveCount(2);
      checks++;
      await expect(homework.locator("span[aria-label]")).toHaveCount(2);
      checks++;
      await homework
        .getByRole("button", {
          name: `${d.selectAll}: ${d.modules.course_homework}`,
          exact: true,
        })
        .click();
      await expect(
        page.getByText(d.permissionCount(2, 51), { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        page.getByRole("checkbox", {
          name: `${d.selectAll}: ${d.view}`,
          exact: true,
        }),
      ).toHaveAttribute("data-state", "indeterminate");
      checks++;
      await homework
        .getByRole("button", {
          name: `${d.deselect}: ${d.modules.course_homework}`,
          exact: true,
        })
        .click();
      await page
        .getByRole("checkbox", {
          name: `${d.selectAll}: ${d.view}`,
          exact: true,
        })
        .click();
      await expect(
        page.getByText(d.permissionCount(17, 51), { exact: true }),
      ).toBeVisible();
      checks++;
      await page.getByRole("button", { name: d.clearAll, exact: true }).click();
      await page
        .getByRole("button", { name: d.presets.storeManager, exact: true })
        .click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({
        path: join(output, `${locale}-${theme}-matrix.png`),
        fullPage: true,
      });
      await page.setViewportSize({ width: 390, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      checks++;
      await page.screenshot({
        path: join(output, `${locale}-${theme}-mobile.png`),
        fullPage: true,
      });
      await page.getByRole("button", { name: c.save, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: d.title, exact: true }),
      ).toBeVisible();
      checks++;
      expect(writes[0]).toEqual({
        method: "POST",
        payload: {
          code: "G_NEW",
          nameI18n: { vi: "Tên vai trò mới" },
          level: 7,
          permissions: helpers.presetPermissions("storeManager", modules),
        },
      });
      checks++;

      await page.setViewportSize({ width: 1440, height: 1040 });
      await go(`/admin/roles/${custom.id}`);
      await expect(page.locator("input#role-code")).toHaveCount(0);
      checks++;
      await page
        .getByLabel(d.vietnameseName, { exact: true })
        .fill("Tên đã sửa");
      await page.getByRole("button", { name: c.save, exact: true }).click();
      await expect(
        page.getByRole("heading", { name: d.title, exact: true }),
      ).toBeVisible();
      checks++;
      expect(writes[1].payload.nameI18n).toEqual({
        ...originalName,
        vi: "Tên đã sửa",
      });
      checks++;
      expect(Object.hasOwn(writes[1].payload, "code")).toBe(false);
      checks++;

      await go(`/admin/roles/${admin.id}`);
      await expect(
        page.getByText(d.permissionCount(51, 51), { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        page.getByRole("heading", { name: d.presetsTitle, exact: true }),
      ).toHaveCount(0);
      checks++;
      await expect(
        page.getByRole("button", { name: c.save, exact: true }),
      ).toHaveCount(0);
      checks++;
      await expect(
        page.getByRole("checkbox", {
          name: `${d.selectAll}: ${d.view}`,
          exact: true,
        }),
      ).toBeDisabled();
      checks++;
      await expect(
        page.getByRole("checkbox", {
          name: `${d.selectAll}: ${d.view}`,
          exact: true,
        }),
      ).toBeChecked();
      checks++;
      await expect(
        page.getByRole("link", { name: c.cancel, exact: true }),
      ).toBeVisible();
      checks++;

      serverModules = { ...modules, future_module: ["view"] };
      await go(`/admin/roles/${custom.id}`);
      await expect(
        page.getByText("future_module", { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        page.getByText(d.unknownModuleDescription, { exact: true }),
      ).toBeVisible();
      checks++;
      await expect(
        page.getByText(d.permissionCount(0, 52), { exact: true }),
      ).toBeVisible();
      checks++;
      expect(errors).toEqual([]);
      checks++;
      await context.close();
    }
  }
  console.log(JSON.stringify({ passed: true, checks, screenshots: output }));
} finally {
  await browser?.close();
  server.kill();
}
