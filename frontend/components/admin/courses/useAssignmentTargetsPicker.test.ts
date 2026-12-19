import assert from "node:assert/strict";
import test from "node:test";
import type {
  AssignmentOrgUnitOption,
  AssignmentRoleOption,
  AssignmentUserOption,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";
import {
  buildVisibleUnits,
  computeGroupAudienceCounts,
  estimateAssignmentRecipients,
  filterRoles,
  filterUsers,
} from "./useAssignmentTargetsPicker";

const orgUnits: AssignmentOrgUnitOption[] = [
  {
    id: "root",
    code: "ROOT",
    nameI18n: { en: "Headquarters", vi: "Trụ sở", "zh-TW": "總部" },
    parentId: null,
    memberCount: 2,
  },
  {
    id: "child-ops",
    code: "OPS",
    nameI18n: { en: "Operations", vi: "Vận hành", "zh-TW": "營運部" },
    parentId: "root",
    memberCount: 1,
  },
  {
    id: "child-empty",
    code: "EMPTY",
    nameI18n: { en: "Empty Unit", vi: "Đơn vị trống", "zh-TW": "空部門" },
    parentId: "root",
    memberCount: 0,
  },
];

const roles: AssignmentRoleOption[] = [
  {
    id: "role-1",
    code: "STAFF",
    nameI18n: { en: "Staff", vi: "Nhân viên", "zh-TW": "員工" },
    level: 1,
    memberCount: 2,
  },
  {
    id: "role-2",
    code: "LEAD",
    nameI18n: { en: "Team Lead", vi: "Trưởng nhóm", "zh-TW": "組長" },
    level: 2,
    memberCount: 1,
  },
];

const users: AssignmentUserOption[] = [
  {
    id: "u1",
    username: "alice",
    firstName: "Alice",
    lastName: "Nguyen",
    employeeCode: "E001",
    orgUnitId: "root",
    orgUnitPathIds: ["root"],
    roleIds: ["role-1"],
  },
  {
    id: "u2",
    username: "bob",
    firstName: "Bob",
    lastName: "Tran",
    employeeCode: "E002",
    orgUnitId: "child-ops",
    orgUnitPathIds: ["root", "child-ops"],
    roleIds: ["role-1", "role-2"],
  },
];

const options: CourseAssignmentOptions = {
  orgUnits,
  roles,
  users,
};

test("estimateAssignmentRecipients handles GROUP union and INDIVIDUAL mode", () => {
  assert.equal(
    estimateAssignmentRecipients(options, {
      targetType: "GROUP",
      orgUnitIds: ["child-ops"],
      roleIds: ["role-1"],
      userIds: [],
    }),
    2,
  );
  assert.equal(
    estimateAssignmentRecipients(options, {
      targetType: "INDIVIDUAL",
      orgUnitIds: ["root"],
      roleIds: ["role-1"],
      userIds: ["u2"],
    }),
    1,
  );
});

test("computeGroupAudienceCounts counts unit, role, and union totals", () => {
  const counts = computeGroupAudienceCounts(
    users,
    new Set(["child-ops"]),
    new Set(["role-1"]),
  );
  assert.deepEqual(counts, { unitUsers: 1, roleUsers: 2, totalUsers: 2 });
});

test("buildVisibleUnits respects showEmptyUnits, search, and hierarchy", () => {
  const unitsById = new Map(orgUnits.map((u) => [u.id, u]));
  const childrenByParent = new Map<string, AssignmentOrgUnitOption[]>([
    ["root", [orgUnits[1], orgUnits[2]]],
  ]);

  const defaultVisible = buildVisibleUnits({
    orgUnits,
    unitsById,
    childrenByParent,
    selectedUnitSet: new Set(),
    expandedUnits: new Set(["root"]),
    unitSearch: "",
    showEmptyUnits: false,
    locale: "en",
  });
  assert.deepEqual(
    defaultVisible.map((v) => [v.unit.id, v.depth]),
    [
      ["root", 0],
      ["child-ops", 1],
    ],
  );

  const searchVisible = buildVisibleUnits({
    orgUnits,
    unitsById,
    childrenByParent,
    selectedUnitSet: new Set(),
    expandedUnits: new Set(),
    unitSearch: "empty",
    showEmptyUnits: false,
    locale: "en",
  });
  assert.deepEqual(
    searchVisible.map((v) => [v.unit.id, v.depth]),
    [
      ["root", 0],
      ["child-empty", 1],
    ],
  );
});

test("filterRoles and filterUsers match localized names and unit filters", () => {
  assert.deepEqual(
    filterRoles(roles, "lead", "en").map((r) => r.id),
    ["role-2"],
  );
  const unitsById = new Map(orgUnits.map((u) => [u.id, u]));
  assert.deepEqual(
    filterUsers({
      users,
      unitsById,
      selectedUserSet: new Set(["u1"]),
      onlySelectedUsers: false,
      userUnitFilter: "child-ops",
      userSearch: "bob",
      locale: "en",
    }).map((u) => u.id),
    ["u2"],
  );
});
