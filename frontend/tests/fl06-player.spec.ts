import { test, expect } from "@playwright/test";

test("FL-06 recovers playback and autosave across breakpoint changes", async ({
  page,
}) => {
  test.setTimeout(120000);
  let homework = 0;
  const assignments = ["Task A", "Task B"].map((title) => ({
    id: title,
    title,
    lessonId: "first",
    status: "PUBLISHED",
    attachments: [],
    prompt: "Practice",
    submission: null,
    requiredForCompletion: false,
    availableFrom: null,
    dueAt: null,
  }));
  const writes: number[] = [];
  const lessons = [
    {
      id: "first",
      courseId: "course",
      title: "First video",
      order: 1,
      videoUrl: "https://youtu.be/abcdefghijk",
      videoDurationSeconds: 120,
    },
    {
      id: "later",
      courseId: "course",
      title: "Locked chapter",
      order: 2,
      locked: true,
    },
  ];
  await page.addInitScript(() => {
    localStorage.setItem("lets-learn-admin-locale", "en");
    let mounts = 0;
    Object.assign(window, {
      YT: {
        Player: class {
          frame = document.createElement("iframe");
          constructor(
            host: HTMLElement,
            {
              events,
            }: {
              events: {
                onError: () => void;
                onReady: (e: object) => void;
                onStateChange: (e: object) => void;
              };
            },
          ) {
            host.appendChild(this.frame);
            document.body.dataset.mounts = String(++mounts);
            if (mounts === 1) events.onError();
            else {
              events.onReady({ target: this });
              events.onStateChange({ data: 1 });
            }
          }
          getDuration() {
            return 120;
          }
          getIframe() {
            return this.frame;
          }
          pauseVideo() {}
          destroy() {
            this.frame.remove();
          }
        },
      },
    });
  });
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({
      json: {
        user: { id: "learner", name: "Learner", role: "student" },
        accessToken: "test",
        expires: "2099-01-01T00:00:00Z",
      },
    }),
  );
  await page.route("**/api/bff/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/progress/video")) {
      writes.push(route.request().postDataJSON().watchTime);
      return route.fulfill({
        status: writes.length === 1 ? 503 : 200,
        json: { watchTime: writes.at(-1) },
      });
    }
    if (path.endsWith("/homework") && ++homework === 2)
      return route.fulfill({ status: 503, json: {} });
    const json = path.endsWith("/status")
      ? { isEnrolled: true }
      : path.endsWith("/courses/course")
        ? {
            id: "course",
            title: "Sample",
            lessons,
            assessmentLinks: [],
            homeworkAssignments: assignments,
          }
        : path.endsWith("/progress/video/course")
          ? { lessons, overallProgress: 0, passedAssessmentIds: [] }
          : path.endsWith("/homework")
            ? { homeworkEnabled: true, items: assignments }
            : { items: [], counts: { totalUnread: 0 } };
    return route.fulfill({ json });
  });
  await page.setViewportSize({ width: 767, height: 900 });
  await page.goto(
    (process.env.LMS_TEST_WEB_URL ?? "http://localhost:3106") +
      "/courses/course/lessons/first",
  );
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "Could not load the video player" });
  await expect(alert).toBeVisible({ timeout: 45000 });
  await alert.getByRole("button").click();
  await expect(alert).toHaveCount(0);
  for (const width of [768, 767]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator("body")).toHaveAttribute("data-mounts", "2");
    await expect(
      page.locator("ol").getByRole("button", { name: /Locked chapter/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Next lesson: Locked chapter/ }),
    ).toBeDisabled();
    await expect(
      page.locator('[aria-current="page"]').filter({ hasText: "First video" }),
    ).toBeVisible();
  }
  await expect
    .poll(() => writes.length, { timeout: 40000 })
    .toBeGreaterThanOrEqual(2);
  expect(writes[1]).toBeGreaterThan(writes[0]);
  expect(homework).toBe(1);
  await page.waitForTimeout(1200);
  await page.route("**/api/bff/progress/video", (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  const key = JSON.stringify(["lesson-watch", "learner", "course", "first"]);
  const recovered = await page.evaluate(
    (key) => Number(sessionStorage.getItem(key)),
    key,
  );
  expect(recovered).toBeGreaterThan(writes[1]);
  await page.unroute("**/api/bff/progress/video");
  await page.reload();
  await expect(alert).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect.poll(() => writes.at(-1)).toBeGreaterThanOrEqual(recovered);
  await page.getByRole("tab", { name: /Tests & Homework/ }).click();
  const retry = page
    .getByRole("alert")
    .filter({ hasText: "Homework could not be loaded" })
    .getByRole("button");
  await expect(retry).toHaveCount(1);
  expect(homework).toBe(2);
  await retry.click();
  for (const { title } of assignments)
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  expect(homework).toBe(3);
});
