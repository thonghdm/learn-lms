import { chromium, expect } from "@playwright/test";

const {
  FL25_QR,
  FL25_USERNAME,
  FL25_PASSWORD,
  FL25_BACKEND_URL,
  FL25_PROCTOR_TOKEN,
  FL25_SESSION_ID,
  FL25_INTERNAL_API_KEY,
} = process.env;
const baseURL = process.env.LMS_TEST_WEB_URL ?? "http://127.0.0.1:3125";
if (!["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) {
  throw new Error("Use a local test server");
}
if (!FL25_QR || !FL25_USERNAME || !FL25_PASSWORD) {
  throw new Error("Set FL25_QR, FL25_USERNAME and FL25_PASSWORD for a test learner");
}

async function callBackend(path, method = "GET") {
  const res = await fetch(`${FL25_BACKEND_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${FL25_PROCTOR_TOKEN}`,
      "x-internal-api-key": FL25_INTERNAL_API_KEY ?? "",
    },
  });
  if (!res.ok) {
    throw new Error(`Backend ${method} ${path} failed with ${res.status}`);
  }
  return res.json();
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
  const receiptIn = page.waitForResponse((r) => r.url().endsWith("/learner/attendance/submit"));
  await page.locator("main section button").last().click();
  const resIn = await receiptIn;
  expect(resIn.status()).toBe(201);
  expect(await resIn.json()).toMatchObject({ status: "CHECKED_IN", alreadyRecorded: false });
  await expect(canvas).toBeHidden();

  if (FL25_BACKEND_URL && FL25_PROCTOR_TOKEN && FL25_SESSION_ID) {
    await callBackend(`/team-center/attendance/sessions/${FL25_SESSION_ID}/start-checkout`, "POST");
    const outQr = await callBackend(`/team-center/attendance/sessions/${FL25_SESSION_ID}/qr`, "GET");
    await page.goto("/attendance/scan?" + new URLSearchParams({ token: outQr.token }));
    const submitOutBtn = page.locator("main section button").last();
    await expect(submitOutBtn).toBeVisible({ timeout: 15000 });
    const receiptOut = page.waitForResponse((r) => r.url().endsWith("/learner/attendance/submit"));
    await submitOutBtn.click();
    const resOut = await receiptOut;
    expect(resOut.status()).toBe(201);
    expect(await resOut.json()).toMatchObject({ status: "CHECKED_OUT", alreadyRecorded: false });

    const closed = await callBackend(`/team-center/attendance/sessions/${FL25_SESSION_ID}/close`, "POST");
    expect(closed.status).toBe("CLOSED");

    const roster = await callBackend(`/team-center/attendance/sessions/${FL25_SESSION_ID}/roster?page=1&pageSize=10&filter=ALL`, "GET");
    expect(roster.summary).toMatchObject({ expected: 1, present: 1, checkedOut: 1, absent: 0 });
    expect(roster.items[0]).toMatchObject({ status: "CHECKED_OUT", learnerSigned: true });
  }
} finally {
  await browser.close();
}
