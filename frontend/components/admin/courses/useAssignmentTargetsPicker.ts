import { useMemo, useState } from "react";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { toggleHierarchicalUnitId } from "@/components/admin/shared/OrgUnitTreePicker";
import { userName } from "@/lib/admin-enterprise";
import type { Locale } from "@/lib/i18n/types";
import type {
  AssignmentOrgUnitOption,
  AssignmentPayload,
  AssignmentRoleOption,
  AssignmentUserOption,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";

export type AssignmentAudienceSelection = Pick<
  AssignmentPayload,
  "targetType" | "orgUnitIds" | "roleIds" | "userIds"
>;

export const USER_RENDER_BATCH = 50;
export const MAX_CHIPS = 6;

export function estimateAssignmentRecipients(
  options: CourseAssignmentOptions,
  value: AssignmentAudienceSelection,
) {
  const unitIds = new Set(value.orgUnitIds);
  const roleIds = new Set(value.roleIds);
  const userIds = new Set(value.userIds);
  return options.users.filter((user) =>
    value.targetType === "GROUP"
      ? user.orgUnitPathIds.some((unitId) => unitIds.has(unitId)) ||
        user.roleIds.some((roleId) => roleIds.has(roleId))
      : userIds.has(user.id),
  ).length;
}

export function computeGroupAudienceCounts(
  users: AssignmentUserOption[],
  selectedUnitSet: Set<string>,
  selectedRoleSet: Set<string>,
) {
  let unitUsers = 0;
  let roleUsers = 0;
  let totalUsers = 0;
  for (const user of users) {
    const inUnit = user.orgUnitPathIds.some((id) => selectedUnitSet.has(id));
    const inRole = user.roleIds.some((id) => selectedRoleSet.has(id));
    if (inUnit) unitUsers += 1;
    if (inRole) roleUsers += 1;
    if (inUnit || inRole) totalUsers += 1;
  }
  return { unitUsers, roleUsers, totalUsers };
}

export function buildVisibleUnits(params: {
  orgUnits: AssignmentOrgUnitOption[];
  unitsById: Map<string, AssignmentOrgUnitOption>;
  childrenByParent: Map<string, AssignmentOrgUnitOption[]>;
  selectedUnitSet: Set<string>;
  expandedUnits: Set<string>;
  unitSearch: string;
  showEmptyUnits: boolean;
  locale: Locale;
}) {
  const {
    orgUnits,
    unitsById,
    childrenByParent,
    selectedUnitSet,
    expandedUnits,
    unitSearch,
    showEmptyUnits,
    locale,
  } = params;
  const keyword = unitSearch.trim().toLocaleLowerCase(locale);
  const included = new Set<string>();
  for (const unit of orgUnits) {
    const selected = selectedUnitSet.has(unit.id);
    const matches =
      !keyword ||
      `${resolveMultiLang(unit.nameI18n, locale)} ${unit.code}`
        .toLocaleLowerCase(locale)
        .includes(keyword);
    const shouldInclude = keyword
      ? matches || selected
      : showEmptyUnits || unit.memberCount > 0 || selected;
    if (!shouldInclude) continue;
    let current: AssignmentOrgUnitOption | undefined = unit;
    while (current && !included.has(current.id)) {
      included.add(current.id);
      current = current.parentId
        ? unitsById.get(current.parentId)
        : undefined;
    }
  }
  const flat: { unit: AssignmentOrgUnitOption; depth: number }[] = [];
  const visit = (unit: AssignmentOrgUnitOption, depth: number) => {
    if (!included.has(unit.id)) return;
    flat.push({ unit, depth });
    if (keyword || expandedUnits.has(unit.id)) {
      for (const child of childrenByParent.get(unit.id) ?? []) {
        visit(child, depth + 1);
      }
    }
  };
  for (const unit of orgUnits) {
    if (!unit.parentId || !unitsById.has(unit.parentId)) visit(unit, 0);
  }
  return flat;
}

export function filterRoles(
  roles: AssignmentRoleOption[],
  roleSearch: string,
  locale: Locale,
) {
  const keyword = roleSearch.trim().toLocaleLowerCase(locale);
  if (!keyword) return roles;
  return roles.filter((role) =>
    `${resolveMultiLang(role.nameI18n, locale)} ${role.code}`
      .toLocaleLowerCase(locale)
      .includes(keyword),
  );
}

export function filterUsers(params: {
  users: AssignmentUserOption[];
  unitsById: Map<string, AssignmentOrgUnitOption>;
  selectedUserSet: Set<string>;
  onlySelectedUsers: boolean;
  userUnitFilter: string;
  userSearch: string;
  locale: Locale;
}) {
  const {
    users,
    unitsById,
    selectedUserSet,
    onlySelectedUsers,
    userUnitFilter,
    userSearch,
    locale,
  } = params;
  const keyword = userSearch.trim().toLocaleLowerCase(locale);
  return users.filter((user) => {
    if (onlySelectedUsers && !selectedUserSet.has(user.id)) return false;
    if (
      userUnitFilter !== "ALL" &&
      (!user.orgUnitId || !user.orgUnitPathIds.includes(userUnitFilter))
    ) {
      return false;
    }
    if (!keyword) return true;
    const unitName = user.orgUnitId
      ? resolveMultiLang(unitsById.get(user.orgUnitId)?.nameI18n, locale)
      : "";
    return `${userName(user)} ${user.username} ${user.employeeCode ?? ""} ${unitName}`
      .toLocaleLowerCase(locale)
      .includes(keyword);
  });
}

export function useAssignmentTargetsPicker<
  T extends AssignmentAudienceSelection,
>({
  value,
  onChange,
  options,
  locale,
}: {
  value: T;
  onChange: (value: T) => void;
  options: CourseAssignmentOptions;
  locale: Locale;
}) {
  const { orgUnits, roles, users } = options;

  const [unitSearch, setUnitSearch] = useState("");
  const [showEmptyUnits, setShowEmptyUnits] = useState(false);
  const [roleSearch, setRoleSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userUnitFilter, setUserUnitFilter] = useState("ALL");
  const [onlySelectedUsers, setOnlySelectedUsers] = useState(false);
  const [userRenderLimit, setUserRenderLimit] = useState(USER_RENDER_BATCH);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(
    () => new Set(orgUnits.map(({ id }) => id)),
  );

  const unitsById = useMemo(
    () => new Map(orgUnits.map((unit) => [unit.id, unit])),
    [orgUnits],
  );

  const selectedUnitSet = useMemo(
    () => new Set(value.orgUnitIds),
    [value.orgUnitIds],
  );
  const selectedRoleSet = useMemo(
    () => new Set(value.roleIds),
    [value.roleIds],
  );
  const selectedUserSet = useMemo(() => new Set(value.userIds), [value.userIds]);

  const bothGroupTypesSelected =
    value.targetType === "GROUP" &&
    value.orgUnitIds.length > 0 &&
    value.roleIds.length > 0;

  const groupAudienceCounts = useMemo(() => {
    if (!bothGroupTypesSelected) return null;
    return computeGroupAudienceCounts(users, selectedUnitSet, selectedRoleSet);
  }, [bothGroupTypesSelected, selectedRoleSet, selectedUnitSet, users]);

  const childrenByParent = useMemo(() => {
    const children = new Map<string, AssignmentOrgUnitOption[]>();
    for (const unit of orgUnits) {
      if (!unit.parentId || !unitsById.has(unit.parentId)) continue;
      const current = children.get(unit.parentId) ?? [];
      current.push(unit);
      children.set(unit.parentId, current);
    }
    return children;
  }, [orgUnits, unitsById]);

  const directMemberCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const user of users) {
      if (!user.orgUnitId) continue;
      counts.set(user.orgUnitId, (counts.get(user.orgUnitId) ?? 0) + 1);
    }
    return counts;
  }, [users]);

  const inheritedUnitSet = useMemo(() => {
    const inherited = new Set<string>();
    const stack = [...value.orgUnitIds];
    while (stack.length) {
      const parentId = stack.pop()!;
      for (const child of childrenByParent.get(parentId) ?? []) {
        if (!inherited.has(child.id)) {
          inherited.add(child.id);
          stack.push(child.id);
        }
      }
    }
    return inherited;
  }, [childrenByParent, value.orgUnitIds]);

  const hasNestedUnits = childrenByParent.size > 0;
  const emptyUnitCount = useMemo(
    () => orgUnits.filter((unit) => unit.memberCount === 0).length,
    [orgUnits],
  );

  const visibleUnits = useMemo(
    () =>
      buildVisibleUnits({
        orgUnits,
        unitsById,
        childrenByParent,
        selectedUnitSet,
        expandedUnits,
        unitSearch,
        showEmptyUnits,
        locale,
      }),
    [
      childrenByParent,
      expandedUnits,
      locale,
      orgUnits,
      selectedUnitSet,
      showEmptyUnits,
      unitSearch,
      unitsById,
    ],
  );

  const filteredRoles = useMemo(
    () => filterRoles(roles, roleSearch, locale),
    [locale, roleSearch, roles],
  );

  const selectedUnits = useMemo(
    () =>
      value.orgUnitIds.flatMap((id) => {
        const unit = unitsById.get(id);
        return unit
          ? [{ id, name: resolveMultiLang(unit.nameI18n, locale) }]
          : [];
      }),
    [locale, unitsById, value.orgUnitIds],
  );

  const selectedUsers = useMemo(
    () => users.filter((user) => selectedUserSet.has(user.id)),
    [selectedUserSet, users],
  );

  const filteredUsers = useMemo(
    () =>
      filterUsers({
        users,
        unitsById,
        selectedUserSet,
        onlySelectedUsers,
        userUnitFilter,
        userSearch,
        locale,
      }),
    [
      locale,
      onlySelectedUsers,
      selectedUserSet,
      unitsById,
      userSearch,
      userUnitFilter,
      users,
    ],
  );

  const visibleUsers = filteredUsers.slice(0, userRenderLimit);
  const remainingUsers = Math.max(
    0,
    filteredUsers.length - visibleUsers.length,
  );
  const allFilteredSelected =
    filteredUsers.length > 0 &&
    filteredUsers.every((user) => selectedUserSet.has(user.id));

  const updateTargetType = (targetType: "GROUP" | "INDIVIDUAL") => {
    if (value.targetType === targetType) return;
    onChange({
      ...value,
      targetType,
      orgUnitIds: [],
      roleIds: [],
      userIds: [],
    });
    setOnlySelectedUsers(false);
    setUserRenderLimit(USER_RENDER_BATCH);
  };

  const toggleId = (
    field: "orgUnitIds" | "roleIds" | "userIds",
    id: string,
  ) => {
    const current = value[field];
    if (field === "orgUnitIds") {
      if (!selectedUnitSet.has(id) && inheritedUnitSet.has(id)) return;
      onChange({
        ...value,
        orgUnitIds: toggleHierarchicalUnitId(current, id, childrenByParent),
      });
      return;
    }
    onChange({
      ...value,
      [field]: current.includes(id)
        ? current.filter((valueId) => valueId !== id)
        : [...current, id],
    });
  };

  const toggleAllFilteredUsers = () => {
    if (!filteredUsers.length) return;
    const filteredIds = filteredUsers.map((user) => user.id);
    if (allFilteredSelected) {
      const removeSet = new Set(filteredIds);
      onChange({
        ...value,
        userIds: value.userIds.filter((id) => !removeSet.has(id)),
      });
    } else {
      onChange({
        ...value,
        userIds: [...new Set([...value.userIds, ...filteredIds])],
      });
    }
  };

  const toggleAllUnits = (expand: boolean) => {
    setExpandedUnits(expand ? new Set(orgUnits.map(({ id }) => id)) : new Set());
  };

  const toggleUnitExpanded = (unitId: string) => {
    setExpandedUnits((current) => {
      const next = new Set(current);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const updateUserSearch = (next: string) => {
    setUserSearch(next);
    setUserRenderLimit(USER_RENDER_BATCH);
  };

  const updateUserUnitFilter = (next: string) => {
    setUserUnitFilter(next);
    setUserRenderLimit(USER_RENDER_BATCH);
  };

  const clearSelectedUsers = () => {
    onChange({ ...value, userIds: [] });
    setOnlySelectedUsers(false);
  };

  const loadMoreUsers = () => {
    setUserRenderLimit((current) => current + USER_RENDER_BATCH);
  };

  return {
    unitSearch,
    setUnitSearch,
    showEmptyUnits,
    setShowEmptyUnits,
    roleSearch,
    setRoleSearch,
    userSearch,
    updateUserSearch,
    userUnitFilter,
    updateUserUnitFilter,
    onlySelectedUsers,
    setOnlySelectedUsers,
    expandedUnits,
    toggleUnitExpanded,
    toggleAllUnits,
    unitsById,
    selectedUnitSet,
    selectedUserSet,
    groupAudienceCounts,
    childrenByParent,
    directMemberCounts,
    inheritedUnitSet,
    hasNestedUnits,
    emptyUnitCount,
    visibleUnits,
    filteredRoles,
    selectedUnits,
    selectedUsers,
    filteredUsers,
    visibleUsers,
    remainingUsers,
    allFilteredSelected,
    updateTargetType,
    toggleId,
    toggleAllFilteredUsers,
    clearSelectedUsers,
    loadMoreUsers,
  };
}
