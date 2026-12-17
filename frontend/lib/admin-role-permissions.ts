import {
  RBAC_ACTIONS,
  type ModuleMatrix,
  type PermissionMatrix,
  type RbacAction,
  type RbacModule,
} from "@/types/admin-org-rbac";

export const PERMISSION_GROUPS = [
  { key: "organization", modules: ["employee", "org_unit", "role"] },
  {
    key: "training",
    modules: [
      "course",
      "course_assignment",
      "enrollment_management",
      "course_homework",
      "tag",
      "media",
    ],
  },
  {
    key: "assessment",
    modules: [
      "quiz",
      "quiz_assignment",
      "certificate",
      "personality_question",
      "personality_assessment",
      "personality_report",
      "personality_settings",
    ],
  },
  { key: "reporting", modules: ["dashboard", "announcement"] },
  {
    key: "system",
    modules: [
      "site_settings",
      "notification_settings",
      "audit_log",
      "email_log",
    ],
  },
] as const;
export type PermissionGroup = (typeof PERMISSION_GROUPS)[number]["key"];

export const PERMISSION_PRESETS = {
  learner: {},
  deputy: {
    employee: ["view"],
    org_unit: ["view"],
    course_homework: ["view", "update"],
    dashboard: ["view"],
    announcement: ["view"],
  },
  storeManager: {
    employee: ["view", "update"],
    org_unit: ["view"],
    enrollment_management: ["view", "create", "update"],
    course_homework: ["view", "update"],
    quiz_assignment: ["view", "create"],
    certificate: ["view"],
    dashboard: ["view"],
    announcement: ["view"],
  },
  regionalManager: {
    employee: ["view", "create", "update"],
    org_unit: ["view", "update"],
    enrollment_management: ["view", "create", "update", "delete"],
    course_homework: ["view", "update"],
    quiz_assignment: ["view", "create", "delete"],
    certificate: ["view"],
    dashboard: ["view"],
    announcement: ["view", "create", "update"],
  },
} as const satisfies Record<
  string,
  Partial<Record<RbacModule, readonly RbacAction[]>>
>;
export type PermissionPreset = keyof typeof PERMISSION_PRESETS;

export function groupPermissionModules(modules: ModuleMatrix) {
  const keys = Object.keys(modules) as RbacModule[];
  const known = new Set<string>(
    PERMISSION_GROUPS.flatMap((group) => [...group.modules]),
  );
  return PERMISSION_GROUPS.map((group) => ({
    key: group.key,
    modules: [
      ...group.modules.filter((key) => Object.hasOwn(modules, key)),
      ...(group.key === "system" ? keys.filter((key) => !known.has(key)) : []),
    ] as RbacModule[],
  }));
}

export function presetPermissions(
  preset: PermissionPreset,
  modules: ModuleMatrix,
): PermissionMatrix {
  const result: PermissionMatrix = {};
  const template: Partial<Record<RbacModule, readonly RbacAction[]>> =
    PERMISSION_PRESETS[preset];
  for (const moduleKey of Object.keys(modules) as RbacModule[]) {
    const actions = modules[moduleKey].filter((action) =>
      template[moduleKey]?.includes(action),
    );
    if (actions.length)
      result[moduleKey] = Object.fromEntries(
        actions.map((action) => [action, true]),
      );
  }
  return result;
}

export function permissionCounts(
  value: PermissionMatrix,
  modules: ModuleMatrix,
  fullAccess = false,
) {
  let enabled = 0,
    total = 0;
  for (const moduleKey of Object.keys(modules) as RbacModule[]) {
    for (const action of modules[moduleKey]) {
      total++;
      if (fullAccess || value[moduleKey]?.[action] === true) enabled++;
    }
  }
  return { enabled, total };
}

export function enabledPermissionCount(value: PermissionMatrix) {
  return Object.values(value).reduce(
    (count, actions) =>
      count +
      RBAC_ACTIONS.filter((action) => actions?.[action] === true).length,
    0,
  );
}

export function permissionSelection(
  cells: boolean[],
): boolean | "indeterminate" {
  if (!cells.length) return false;
  return cells.every(Boolean)
    ? true
    : cells.some(Boolean)
      ? "indeterminate"
      : false;
}

export function suggestRoleCode(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}
