import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";
const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

// Compile the real TypeScript helpers without changing Next's tsconfig or adding a test dependency.
function loadTypeScript(file) {
  const loaded = { exports: {} };
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const localRequire = (id) => {
    if (id.startsWith("@/"))
      return loadTypeScript(resolve(root, `${id.slice(2)}.ts`));
    if (id.startsWith("."))
      return loadTypeScript(resolve(dirname(file), `${id}.ts`));
    return require(id);
  };
  new Function("require", "exports", "module", code)(
    localRequire,
    loaded.exports,
    loaded,
  );
  return loaded.exports;
}

const helpers = loadTypeScript(resolve(root, "lib/admin-role-permissions.ts"));
const { RBAC_MODULES: modules } = loadTypeScript(
  resolve(root, "../backend/src/rbac/rbac.constants.ts"),
);
let checks = 0;
const equal = (actual, expected) => {
  assert.deepEqual(actual, expected);
  checks++;
};
equal(Object.keys(modules).length, 17);
equal(helpers.permissionCounts({}, modules), { enabled: 0, total: 51 });
equal(helpers.permissionCounts({}, modules, true), { enabled: 51, total: 51 });
for (const [preset, expected] of [
  ["learner", 0],
  ["deputy", 6],
  ["storeManager", 13],
  ["regionalManager", 19],
]) {
  const result = helpers.presetPermissions(preset, modules);
  equal(helpers.permissionCounts(result, modules).enabled, expected);
  equal(
    Object.entries(result).every(([key, actions]) =>
      Object.entries(actions).every(
        ([action, enabled]) =>
          modules[key].includes(action) && enabled === true,
      ),
    ),
    true,
  );
}
equal(
  helpers.presetPermissions("regionalManager", {
    employee: ["view"],
    course_homework: ["view"],
  }),
  { employee: { view: true }, course_homework: { view: true } },
);
equal(helpers.presetPermissions("deputy", {}), {});
equal(helpers.permissionSelection([]), false);
equal(helpers.permissionSelection([false, false]), false);
equal(helpers.permissionSelection([true, false]), "indeterminate");
equal(helpers.permissionSelection([true, true]), true);
equal(
  helpers.suggestRoleCode(" Phó quản lý Cửa hàng Đà Nẵng! "),
  "PHO_QUAN_LY_CUA_HANG_DA_NANG",
);
equal(helpers.suggestRoleCode("G1 / G2"), "G1_G2");
equal(helpers.suggestRoleCode("!!!"), "");
const groups = helpers.groupPermissionModules({
  ...modules,
  future_module: ["view"],
});
equal(
  groups.map((group) => group.modules.length),
  [3, 5, 3, 2, 5],
);
equal(groups[3].modules, ["dashboard", "announcement"]);
equal(groups.at(-1).modules.at(-1), "future_module");
equal(new Set(groups.flatMap((group) => group.modules)).size, 18);
equal(
  helpers
    .groupPermissionModules({})
    .every((group) => group.modules.length === 0),
  true,
);
equal(
  helpers.enabledPermissionCount({
    employee: { view: true, create: false },
    org_unit: { update: true },
  }),
  2,
);
for (const [locale, exportName] of [
  ["vi", "vi"],
  ["en", "en"],
  ["zh-TW", "zhTW"],
]) {
  const messages = loadTypeScript(
    resolve(root, `lib/i18n/locales/${locale}.ts`),
  )[exportName].roles;
  equal(
    Object.keys(messages.moduleDescriptions).sort(),
    Object.keys(modules).sort(),
  );
  equal(
    Object.keys(messages.groups).sort(),
    groups.map((group) => group.key).sort(),
  );
  equal(
    Object.keys(messages.presets).sort(),
    Object.keys(helpers.PERMISSION_PRESETS).sort(),
  );
  equal(typeof messages.permissionCount(13, 51), "string");
}
console.log(JSON.stringify({ passed: true, checks }));
export { loadTypeScript, root, modules, helpers };
