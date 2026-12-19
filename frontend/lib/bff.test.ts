import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type * as BffModule from "./bff";

const {
  getAllowedMediaStorageRedirect,
  isMediaRedirectPath,
  isRedirectStatus,
  validateBffRedirectLocation,
} = (await import(new URL("./bff.ts", import.meta.url).href)) as typeof BffModule;

const ENV = {
  NODE_ENV: "test",
  B2_ENDPOINT: "https://s3.us-east-005.backblazeb2.com",
  B2_BUCKET_NAME: "navi-shop",
} satisfies NodeJS.ProcessEnv;

const EXPECTED_ORIGIN = "http://localhost:3000";

describe("isRedirectStatus", () => {
  it("accepts HTTP redirect statuses", () => {
    for (const status of [301, 302, 303, 307, 308]) {
      assert.equal(isRedirectStatus(status), true);
    }
  });

  it("rejects non-redirect statuses", () => {
    for (const status of [200, 206, 304, 401, 403, 404, 500]) {
      assert.equal(isRedirectStatus(status), false);
    }
  });
});

describe("isMediaRedirectPath", () => {
  it("matches media asset and homework file paths", () => {
    const validPaths = [
      "/media/assets/550e8400-e29b-41d4-a716-446655440000",
      "/admin/courses/c1/homework/assignments/a1/attachments/att1/file",
      "/admin/courses/c1/homework/submissions/s1/file",
      "/courses/c1/homework/attempts/att1/file",
      "/courses/c1/homework/submissions/s1/file",
      "/courses/c1/homework/attachments/a1/file",
    ];
    for (const path of validPaths) {
      assert.equal(isMediaRedirectPath(path), true, path);
    }
  });

  it("rejects non-media paths", () => {
    for (const path of [
      "/admin/settings",
      "/auth/me",
      "/media/assets",
      "/media/assets/123/extra",
      "/courses/c1/homework/submissions/s1/other",
    ]) {
      assert.equal(isMediaRedirectPath(path), false, path);
    }
  });
});

describe("getAllowedMediaStorageRedirect", () => {
  it("fails closed when B2_ENDPOINT is missing or invalid", () => {
    assert.equal(getAllowedMediaStorageRedirect({ NODE_ENV: "test" }), null);
    assert.equal(
      getAllowedMediaStorageRedirect({
        NODE_ENV: "test",
        B2_ENDPOINT: "http://s3.us-east-005.backblazeb2.com",
      }),
      null,
    );
    assert.equal(
      getAllowedMediaStorageRedirect({
        NODE_ENV: "test",
        B2_ENDPOINT: "https://user:pass@s3.us-east-005.backblazeb2.com",
      }),
      null,
    );
    assert.equal(
      getAllowedMediaStorageRedirect({
        NODE_ENV: "test",
        B2_ENDPOINT: "not-a-url",
      }),
      null,
    );
  });

  it("returns origin and bucket prefix for valid config", () => {
    assert.deepEqual(getAllowedMediaStorageRedirect(ENV), {
      origin: "https://s3.us-east-005.backblazeb2.com",
      bucketPrefix: "/navi-shop/",
    });
  });
});

describe("validateBffRedirectLocation", () => {
  it("preserves B2 signed URL byte-for-byte on media asset route", () => {
    const signedUrl =
      "https://s3.us-east-005.backblazeb2.com/navi-shop/lets-learn/2026-12-15/550e8400-e29b-41d4-a716-446655440000.png?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=005d7ed9bffcbd50000000001%2F20261215%2Fus-east-005%2Fs3%2Faws4_request&X-Amz-Date=20261215T100000Z&X-Amz-Expires=3600&X-Amz-SignedHeaders=host&response-content-disposition=inline%3B%20filename%3D%22cover%201.png%22&X-Amz-Signature=abcdef0123456789";

    const result = validateBffRedirectLocation(
      signedUrl,
      "/media/assets/550e8400-e29b-41d4-a716-446655440000",
      EXPECTED_ORIGIN,
      ENV,
    );
    assert.equal(result, signedUrl);
  });

  it("allows configured B2 signed URLs on all homework file routes", () => {
    const signedUrl =
      "https://s3.us-east-005.backblazeb2.com/navi-shop/lets-learn/2026-12-15/doc.pdf?X-Amz-Signature=abc";
    const homeworkRoutes = [
      "/admin/courses/c1/homework/assignments/a1/attachments/att1/file",
      "/admin/courses/c1/homework/submissions/s1/file",
      "/courses/c1/homework/attempts/att1/file",
      "/courses/c1/homework/submissions/s1/file",
      "/courses/c1/homework/attachments/a1/file",
    ];
    for (const route of homeworkRoutes) {
      assert.equal(
        validateBffRedirectLocation(signedUrl, route, EXPECTED_ORIGIN, ENV),
        signedUrl,
        route,
      );
    }
  });

  it("rejects disallowed external hosts, wrong buckets, and unsafe schemes", () => {
    const mediaPath = "/media/assets/550e8400-e29b-41d4-a716-446655440000";
    const invalidTargets = [
      null,
      "",
      "   ",
      "https://evil.example.com/navi-shop/file.png",
      "https://s3.us-east-005.backblazeb2.com/other-bucket/file.png",
      "http://s3.us-east-005.backblazeb2.com/navi-shop/file.png",
      "https://user:pass@s3.us-east-005.backblazeb2.com/navi-shop/file.png",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "//evil.example.com/file.png",
      "/\\evil.example.com/file.png",
      "https://s3.us-east-005.backblazeb2.com/navi-shop/file.png\r\nX-Injected: 1",
    ];
    for (const target of invalidTargets) {
      assert.equal(
        validateBffRedirectLocation(target, mediaPath, EXPECTED_ORIGIN, ENV),
        null,
        String(target),
      );
    }
  });

  it("rejects external B2 redirect on non-media routes and when B2_ENDPOINT is unset", () => {
    const signedUrl =
      "https://s3.us-east-005.backblazeb2.com/navi-shop/lets-learn/2026-12-15/a.png?X-Amz-Signature=abc";
    assert.equal(
      validateBffRedirectLocation(signedUrl, "/admin/settings", EXPECTED_ORIGIN, ENV),
      null,
    );
    assert.equal(
      validateBffRedirectLocation(
        signedUrl,
        "/media/assets/550e8400-e29b-41d4-a716-446655440000",
        EXPECTED_ORIGIN,
        { NODE_ENV: "test" },
      ),
      null,
    );
  });

  it("allows same-origin relative and absolute redirects", () => {
    assert.equal(
      validateBffRedirectLocation("/login?next=/admin", "/auth/me", EXPECTED_ORIGIN, ENV),
      "/login?next=/admin",
    );
    assert.equal(
      validateBffRedirectLocation(
        "http://localhost:3000/login?next=/admin",
        "/auth/me",
        EXPECTED_ORIGIN,
        ENV,
      ),
      "http://localhost:3000/login?next=/admin",
    );
  });
});

describe("BFF idempotency-key forwarding", () => {
  it("retains idempotency-key in FORWARDED_REQUEST_HEADERS", () => {
    const routeSource = readFileSync(
      new URL("../app/api/bff/[...path]/route.ts", import.meta.url),
      "utf8",
    );
    assert.match(routeSource, /FORWARDED_REQUEST_HEADERS\s*=\s*\[[\s\S]*?"idempotency-key"/);
  });
});
