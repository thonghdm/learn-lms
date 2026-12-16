import { expect, test } from "@playwright/test";

const liveUrl = process.env.FL29_LIVE_BFF_URL;
const resultId = process.env.FL29_LIVE_RESULT_ID;

test.describe("FL-29 live BFF integration", () => {
  test.skip(!liveUrl || !resultId, "Requires FL29_LIVE_BFF_URL and FL29_LIVE_RESULT_ID");

  async function signIn(
    request: import("@playwright/test").APIRequestContext,
    username: string,
    password: string,
  ) {
    const csrfRes = await request.get(`${liveUrl}/api/auth/csrf`);
    expect(csrfRes.status()).toBe(200);
    const { csrfToken } = (await csrfRes.json()) as { csrfToken: string };
    const loginRes = await request.post(
      `${liveUrl}/api/auth/callback/credentials`,
      {
        form: {
          csrfToken,
          username,
          password,
          callbackUrl: `${liveUrl}/profile`,
          json: "true",
        },
      },
    );
    expect(loginRes.status()).toBe(200);
  }

  test("allows owner to read private result through live BFF and denies another authenticated learner", async ({
    page,
    context,
  }) => {
    await signIn(page.request, "fl29-live-owner", "live-pass-123");
    const ownerRes = await page.request.get(
      `${liveUrl}/api/bff/personality/results/${resultId}`,
    );
    expect(ownerRes.status()).toBe(200);
    expect(ownerRes.headers()["cache-control"]).toContain("no-store");
    const ownerJson = await ownerRes.json();
    expect(ownerJson.personalityType).toBe("ENFP");

    await page.goto(`${liveUrl}/personality/results/${resultId}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "Người khám phá khả năng" }),
    ).toBeVisible();

    const otherContext = await context.browser()!.newContext();
    const otherPage = await otherContext.newPage();
    await signIn(otherPage.request, "fl29-live-other", "live-pass-123");

    const checkRes = await otherPage.request.post(
      `${liveUrl}/api/bff/personality/invitation/check`,
      { headers: { origin: liveUrl! } },
    );
    expect(checkRes.status()).toBe(200);

    const otherRes = await otherPage.request.get(
      `${liveUrl}/api/bff/personality/results/${resultId}`,
    );
    expect(otherRes.status()).toBe(404);

    await otherPage.goto(`${liveUrl}/personality/results/${resultId}`);
    await expect(
      otherPage.getByRole("heading", {
        level: 1,
        name: "Người khám phá khả năng",
      }),
    ).toHaveCount(0);
    await otherContext.close();
  });
});
