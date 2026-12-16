import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  testMatch:
    /fl(28-support-contact|19-site-settings|10-certificates)\.spec\.ts$/,
  webServer: {
    env: {
      NEXTAUTH_SECRET: randomBytes(48).toString("hex"),
      INTERNAL_API_KEY: randomBytes(48).toString("hex"),
      NEXTAUTH_URL: "http://127.0.0.1:3188",
    },
    command: "pnpm exec next start --hostname 127.0.0.1 --port 3188",
    url: "http://127.0.0.1:3188/help",
  },
});
