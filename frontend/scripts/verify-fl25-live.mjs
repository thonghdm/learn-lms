import { chromium, expect } from "@playwright/test";

const { FL25_QR, FL25_USERNAME, FL25_PASSWORD } = process.env;
const baseURL = process.env.LMS_TEST_WEB_URL ?? "http://127.0.0.1:3125";
if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) {
  throw new Error("Use a local test server");
}
if (!FL25_QR || !FL25_USERNAME || !FL25_PASSWORD) {
  throw new Error("Set FL25_QR, FL25_USERNAME and FL25_PASSWORD for a test learner");
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ baseURL });
  const api = page.request;
  const { csrfToken } = await (await api.get("/api/auth/csrf")).json();
  await api.post("/api/auth/callback/credentials", {
    form: { csrfToken, username: FL25_USERNAME, password: FL25_PASSWORD, json: "true" },
  });
  expect((await (await api.get("/api/auth/session")).json()).user).toBeTruthy();
  await page.goto("/attendance/scan?" + new URLSearchParams({ token: FL25_QR }));
  const canvas = page.locator("canvas");
  await expect(canvas).toBeVisible({ timeout: 15000 });
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 140, box.y + 60, { steps: 10 });
  await page.mouse.up();
  const receipt = page.waitForResponse(r => r.url().endsWith("/learner/attendance/submit"));
  await page.locator("main section button").last().click();
  const response = await receipt;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ status: "CHECKED_IN", alreadyRecorded: false });
  await expect(canvas).toBeHidden();
} finally {
  await browser.close();
}
