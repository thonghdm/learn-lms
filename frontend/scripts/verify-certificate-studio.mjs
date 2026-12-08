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
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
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
  new Function("require", "module", "exports", code)(
    localRequire,
    loaded,
    loaded.exports,
  );
  return loaded.exports;
}
export const model = loadSource(resolve(root, "lib/certificate-layout.ts"));
const geometry = loadSource(resolve(root, "lib/certificate-geometry.ts"));
export const survey = loadSource(resolve(root, "lib/survey-builder.ts"));
let checks = 0;
const equal = (actual, expected) => {
  assert.deepEqual(actual, expected);
  checks++;
};
const near = (actual, expected) => {
  assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
  checks++;
};
const element = model.createElement("field", {
  id: "test",
  field: "studentName",
  x: 10,
  y: 20,
  width: 20,
  height: 10,
});
let result = geometry.snapMove(element, 39.8, 44.8, [], { x: 0.5, y: 0.5 });
equal(result.x, 40);
equal(result.y, 45);
equal(result.guides.x, 50);
equal(result.guides.y, 50);
result = geometry.snapMove(element, 39.8, 44.8, [], { x: 0.5, y: 0.5 }, true);
equal(result.x, 39.8);
equal(result.y, 44.8);
equal(result.guides, {});
result = geometry.snapMove(
  element,
  9.8,
  20,
  [{ ...element, id: "other", x: 30, y: 70 }],
  { x: 0.5, y: 0.5 },
);
equal(result.x, 10);
equal(result.guides.x, 30);
result = geometry.snapMove(element, -20, 150, [], { x: 0.5, y: 0.5 }, true);
equal(result.x, 0);
equal(result.y, 90);
const resized = geometry.resizeRotated(element, "se", 50, 35, 1000, 700);
near(resized.width, 25);
near(resized.height, 15);
near(resized.x, 10);
near(resized.y, 20);
const rotated = { ...element, x: 35, y: 35, rotation: 90 };
const rotatedResult = geometry.resizeRotated(rotated, "se", -35, 50, 1000, 700);
const oppositeAnchor = (item) => {
  const angle = (item.rotation * Math.PI) / 180,
    x = (-item.width * 1000) / 200,
    y = (-item.height * 700) / 200;
  return [
    (item.x + item.width / 2) * 10 + x * Math.cos(angle) - y * Math.sin(angle),
    (item.y + item.height / 2) * 7 + x * Math.sin(angle) + y * Math.cos(angle),
  ];
};
const before = oppositeAnchor(rotated),
  after = oppositeAnchor({ ...rotated, ...rotatedResult });
near(before[0], after[0]);
near(before[1], after[1]);
const image = { ...element, type: "image", keepAspect: true };
const imageResize = geometry.resizeRotated(image, "se", 100, 0, 1000, 700);
near(imageResize.width / imageResize.height, element.width / element.height);
const normalized = model.normalizeLayout({
  legacy: "keep",
  elements: [{ ...element, color: "url(evil)", width: 500, x: 90 }, element],
});
equal(normalized.legacy, "keep");
equal(normalized.elements[0].width, 100);
equal(normalized.elements[0].x, 0);
equal(normalized.elements[0].color, "#172554");
equal(new Set(normalized.elements.map((item) => item.id)).size, 2);
const duplicate = model.duplicateElement({ ...element, locked: true });
equal(duplicate.locked, false);
equal(duplicate.x, 12);
equal(duplicate.id === element.id, false);
const legacy = survey.normalizeSurveyQuestions([
  {
    id: "q1",
    prompt: "Legacy",
    type: "CHOICE",
    options: ["A", "B"],
    legacy: true,
  },
  { id: "q2", prompt: "Score", type: "NPS" },
]);
equal(legacy[0].type, "SINGLE_CHOICE");
equal(legacy[0].options, ["A", "B"]);
equal(legacy[0].legacy, true);
equal(legacy[1].type, "SCALE");
equal(survey.validSurveyQuestions(legacy), true);
equal(
  survey.validSurveyQuestions([{ ...legacy[0], options: ["A", " a "] }]),
  false,
);
equal(
  survey.validSurveyQuestions([{ ...legacy[0], options: ["A", ""] }]),
  false,
);
equal(survey.validSurveyQuestions([{ ...legacy[0], prompt: "" }]), false);
equal(survey.validSurveyQuestions([]), false);
for (const [locale, exportName] of [
  ["vi", "vi"],
  ["en", "en"],
  ["zh-TW", "zhTW"],
]) {
  const messages = loadSource(resolve(root, `lib/i18n/locales/${locale}.ts`))[
    exportName
  ];
  const d = messages.certificateStudio;
  equal(Object.keys(d.fieldNames).sort(), [...model.CERTIFICATE_FIELDS].sort());
  equal(
    Object.keys(d.sampleValues).sort(),
    [...model.CERTIFICATE_FIELDS].sort(),
  );
  const internal = model.starterLayout("internal", d.starterCopy);
  equal(
    new Set(
      internal.elements
        .filter((item) => item.type === "field")
        .map((item) => item.field),
    ).size,
    8,
  );
  equal(model.starterLayout("modern", d.starterCopy).border, "modern");
  for (const [preset, count] of [
    ["afterCourse", 5],
    ["instructor", 4],
    ["quick", 2],
  ]) {
    const questions = survey.surveyStarter(
      preset,
      d.surveyPresetQuestions,
      d.optionSamples,
    );
    equal(questions.length, count);
    equal(survey.validSurveyQuestions(questions), true);
    equal(new Set(questions.map((item) => item.id)).size, count);
  }
}
console.log(JSON.stringify({ passed: true, unitChecks: checks }));
