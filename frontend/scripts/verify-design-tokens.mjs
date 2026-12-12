import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const cssPath = fileURLToPath(
  new URL("../app/globals.css", import.meta.url),
);
const css = readFileSync(cssPath, "utf8");

function extractBlocks(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([\\s\\S]*?)\\}`, "g");
  const vars = {};
  let match;
  while ((match = regex.exec(source)) !== null) {
    const body = match[1];
    const declRegex = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
    let decl;
    while ((decl = declRegex.exec(body)) !== null) {
      vars[decl[1].trim()] = decl[2].trim();
    }
  }
  return vars;
}

function parseHex(hex) {
  const clean = hex.replace("#", "").trim();
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean;
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(c) {
  const clamped = Math.min(1, Math.max(0, c));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function rgbToOklab([r, g, b]) {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToRgb([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function mixOklab(c1, w1, c2) {
  const lab1 = rgbToOklab(c1);
  const lab2 = rgbToOklab(c2);
  return oklabToRgb([
    lab1[0] * w1 + lab2[0] * (1 - w1),
    lab1[1] * w1 + lab2[1] * (1 - w1),
    lab1[2] * w1 + lab2[2] * (1 - w1),
  ]);
}

function blendAlpha(fg, alpha, bg) {
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
  ];
}

function luminance([r, g, b]) {
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(c1, c2) {
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function resolveVar(name, tokens, seen = new Set()) {
  if (seen.has(name)) {
    throw new Error(`Circular variable reference: ${name}`);
  }
  const raw = tokens[name];
  if (!raw) {
    throw new Error(`Missing token: ${name}`);
  }
  const nextSeen = new Set(seen);
  nextSeen.add(name);
  if (raw.startsWith("#")) {
    return parseHex(raw);
  }
  if (raw === "black") return [0, 0, 0];
  if (raw === "white") return [1, 1, 1];
  const varMatch = raw.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (varMatch) {
    return resolveVar(varMatch[1], tokens, nextSeen);
  }
  const mixMatch = raw.match(
    /^color-mix\(in oklab,\s*([^,]+?)\s+(\d+(?:\.\d+)?)%,\s*([^)]+?)\s*\)$/i,
  );
  if (mixMatch) {
    const first = resolveExpr(mixMatch[1].trim(), tokens, nextSeen);
    const weight = parseFloat(mixMatch[2]) / 100;
    const second = resolveExpr(mixMatch[3].trim(), tokens, nextSeen);
    return mixOklab(first, weight, second);
  }
  throw new Error(`Unsupported color expression for ${name}: ${raw}`);
}

function resolveExpr(expr, tokens, seen = new Set()) {
  if (expr.startsWith("#")) return parseHex(expr);
  if (expr === "black") return [0, 0, 0];
  if (expr === "white") return [1, 1, 1];
  const varMatch = expr.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (varMatch) return resolveVar(varMatch[1], tokens, seen);
  throw new Error(`Unsupported color sub-expression: ${expr}`);
}

function checkTheme(label, tokens) {
  const results = [];
  const check = (name, fgColor, bgColor, minRatio) => {
    const ratio = contrastRatio(fgColor, bgColor);
    results.push({
      name,
      ratio,
      minRatio,
      pass: ratio >= minRatio,
    });
  };
  const get = (k) => resolveVar(k, tokens);

  check("foreground / background", get("--foreground"), get("--background"), 4.5);
  check("foreground / card", get("--foreground"), get("--card"), 4.5);
  check("muted-foreground / background", get("--muted-foreground"), get("--background"), 4.5);
  check("muted-foreground / card", get("--muted-foreground"), get("--card"), 4.5);
  check("muted-foreground / muted", get("--muted-foreground"), get("--muted"), 4.5);
  check("primary / card", get("--primary"), get("--card"), 4.5);
  check("primary / background", get("--primary"), get("--background"), 4.5);
  check("primary / popover", get("--primary"), get("--popover"), 4.5);
  check("primary-foreground / primary", get("--primary-foreground"), get("--primary"), 4.5);
  check("primary-foreground / primary-hover", get("--primary-foreground"), get("--primary-hover"), 4.5);
  check("accent-foreground / accent", get("--accent-foreground"), get("--accent"), 4.5);
  check("destructive-foreground / destructive", get("--destructive-foreground"), get("--destructive"), 4.5);
  check("destructive / destructive-soft", get("--destructive"), get("--destructive-soft"), 4.5);
  check("success-foreground / success", get("--success-foreground"), get("--success"), 4.5);
  check("warning-foreground / warning", get("--warning-foreground"), get("--warning"), 4.5);
  check("info-foreground / info", get("--info-foreground"), get("--info"), 4.5);
  check("input / card (UI 3:1)", get("--input"), get("--card"), 3.0);
  check("input / background (UI 3:1)", get("--input"), get("--background"), 3.0);

  const fg = get("--foreground");
  const muted = get("--muted");
  const card = get("--card");
  for (const tone of ["--success", "--warning", "--destructive", "--info"]) {
    const pillText = mixOklab(get(tone), 0.55, fg);
    check(`badge ${tone.slice(2)} text / muted`, pillText, muted, 4.5);
  }

  const ringSelected = get("--accent-foreground");
  check(
    "selected ring 65% / card (UI 3:1)",
    blendAlpha(ringSelected, 0.65, get("--accent")),
    card,
    3.0,
  );
  check(
    "selected ring 65% / muted (UI 3:1)",
    blendAlpha(ringSelected, 0.65, get("--accent")),
    muted,
    3.0,
  );

  console.log(`\n=== ${label} ===`);
  let failed = 0;
  for (const r of results) {
    const tag = r.pass ? "PASS" : "FAIL";
    if (!r.pass) failed += 1;
    console.log(
      `[${tag}] ${r.name.padEnd(40)} ${r.ratio.toFixed(2)}:1 (min ${r.minRatio.toFixed(1)}:1)`,
    );
  }
  return failed;
}

const rootTokens = extractBlocks(css, ":root");
const darkBaseTokens = { ...rootTokens, ...extractBlocks(css, ".dark") };
const v2LightTokens = {
  ...rootTokens,
  ...extractBlocks(css, 'body:has([data-brand="v2"])'),
};
const v2DarkTokens = {
  ...darkBaseTokens,
  ...extractBlocks(css, '.dark body:has([data-brand="v2"])'),
};

const totalFailures =
  checkTheme("Brand v2 Light", v2LightTokens) +
  checkTheme("Brand v2 Dark", v2DarkTokens);

const darkDestructiveRatio = contrastRatio(
  resolveVar("--destructive", darkBaseTokens),
  resolveVar("--destructive-soft", darkBaseTokens),
);
const darkDestructiveFgRatio = contrastRatio(
  resolveVar("--destructive-foreground", darkBaseTokens),
  resolveVar("--destructive", darkBaseTokens),
);
console.log("\n=== Global .dark destructive check ===");
console.log(
  `[${darkDestructiveRatio >= 4.5 ? "PASS" : "FAIL"}] .dark destructive / destructive-soft   ${darkDestructiveRatio.toFixed(2)}:1 (min 4.5:1)`,
);
console.log(
  `[${darkDestructiveFgRatio >= 4.5 ? "PASS" : "FAIL"}] .dark destructive-foreground / destructive ${darkDestructiveFgRatio.toFixed(2)}:1 (min 4.5:1)`,
);

if (
  totalFailures > 0 ||
  darkDestructiveRatio < 4.5 ||
  darkDestructiveFgRatio < 4.5
) {
  process.exit(1);
}
