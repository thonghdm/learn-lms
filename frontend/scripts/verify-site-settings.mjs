import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
export const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
export function loadSource(file) {
  const loaded = { exports: {} };
  const output = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const localRequire = (id) =>
    id.startsWith("@/")
      ? loadSource(resolve(root, `${id.slice(2)}.ts`))
      : id.startsWith(".")
        ? loadSource(resolve(dirname(file), `${id}.ts`))
        : require(id);
  new Function("require", "module", "exports", output)(
    localRequire,
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}
export const config = loadSource(resolve(root, "lib/site-settings.ts"));
const youtube = loadSource(resolve(root, "lib/youtube-player.ts"));
let checks = 0;
const equal = (a, b) => {
  assert.deepEqual(a, b);
  checks++;
};
for (const value of [0, 60, 900, 7200])
  equal(config.validIdleTimeout(value), true);
for (const value of [-1, 1, 59, 60.5, 7201, NaN, Infinity])
  equal(config.validIdleTimeout(value), false);
equal(
  config.resolveDefaultCover(" /images/own.png ", "/images/default.png"),
  "/images/own.png",
);
equal(
  config.resolveDefaultCover("", "/media/default.png"),
  "/media/default.png",
);
equal(config.resolveDefaultCover(null, null), null);
const payload = config.settingsPayload({
  ...config.DEFAULT_SITE_SETTINGS,
  id: "default",
  autoIssueCertificates: false,
  updatedAt: "now",
  videoIdleTimeoutSeconds: 0,
  mbtiEnabled: false,
  myCoursesDefaultTab: "COURSES",
});
equal(payload.videoIdleTimeoutSeconds, 0);
equal(payload.mbtiEnabled, false);
equal(payload.myCoursesDefaultTab, "COURSES");
equal(Object.hasOwn(payload, "id"), false);
equal(Object.hasOwn(payload, "autoIssueCertificates"), false);
equal(
  youtube.youtubeVideoId("https://www.youtube.com/watch?v=abcdefghijk"),
  "abcdefghijk",
);
equal(
  youtube.youtubeVideoId("https://youtu.be/abcdefghijk?t=4"),
  "abcdefghijk",
);
equal(
  youtube.youtubeVideoId("https://www.youtube-nocookie.com/embed/abcdefghijk"),
  "abcdefghijk",
);
equal(
  youtube.youtubeVideoId(
    "https://youtube.com.evil.invalid/watch?v=abcdefghijk",
  ),
  null,
);
equal(youtube.youtubeVideoId("/media/lesson.mp4"), null);
for (const [locale, key] of [
  ["vi", "vi"],
  ["en", "en"],
  ["zh-TW", "zhTW"],
]) {
  const dict = loadSource(resolve(root, `lib/i18n/locales/${locale}.ts`))[key];
  equal(typeof dict.siteSettings.appliesImmediately, "string");
  equal(typeof dict.learningUi.idleDescription, "string");
}
console.log(JSON.stringify({ passed: true, unitChecks: checks }));
