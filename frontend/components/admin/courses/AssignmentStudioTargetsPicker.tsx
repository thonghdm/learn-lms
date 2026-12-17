"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Info,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pillStyles } from "@/components/ui/pill-styles";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { toggleHierarchicalUnitId } from "@/components/admin/shared/OrgUnitTreePicker";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentPayload,
  AssignmentUserOption,
  CourseAssignmentOptions,
} from "@/types/admin-course-builder";

export type AssignmentAudienceSelection = Pick<
  AssignmentPayload,
  "targetType" | "orgUnitIds" | "roleIds" | "userIds"
>;

const USER_RENDER_BATCH = 50;
const MAX_CHIPS = 6;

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

export function AssignmentStudioTargetsPicker<
  T extends AssignmentAudienceSelection,
>({
  value,
  onChange,
  options,
  mode = "course",
  groupDescriptionOverride,
  individualDescriptionOverride,
}: {
  value: T;
  onChange: (value: T) => void;
  options: CourseAssignmentOptions;
  mode?: "course" | "program";
  groupDescriptionOverride?: string;
  individualDescriptionOverride?: string;
}) {
  const { t, locale } = useLocale();
  const a = t.courseAssignments;
  const copy = a.studio.audience;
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
  }, [bothGroupTypesSelected, selectedRoleSet, selectedUnitSet, users]);

  const childrenByParent = useMemo(() => {
    const children = new Map<string, typeof orgUnits>();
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

  const visibleUnits = useMemo(() => {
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
      let current: (typeof orgUnits)[number] | undefined = unit;
      while (current && !included.has(current.id)) {
        included.add(current.id);
        current = current.parentId
          ? unitsById.get(current.parentId)
          : undefined;
      }
    }
    const flat: { unit: (typeof orgUnits)[number]; depth: number }[] = [];
    const visit = (unit: (typeof orgUnits)[number], depth: number) => {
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
  }, [
    childrenByParent,
    expandedUnits,
    locale,
    orgUnits,
    selectedUnitSet,
    showEmptyUnits,
    unitSearch,
    unitsById,
  ]);

  const filteredRoles = useMemo(() => {
    const keyword = roleSearch.trim().toLocaleLowerCase(locale);
    if (!keyword) return roles;
    return roles.filter((role) =>
      `${resolveMultiLang(role.nameI18n, locale)} ${role.code}`
        .toLocaleLowerCase(locale)
        .includes(keyword),
    );
  }, [locale, roleSearch, roles]);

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

  const filteredUsers = useMemo(() => {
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
  }, [
    locale,
    onlySelectedUsers,
    selectedUserSet,
    unitsById,
    userSearch,
    userUnitFilter,
    users,
  ]);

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

  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-lg border bg-muted/40 p-1">
        <button
          type="button"
          onClick={() => updateTargetType("GROUP")}
          aria-pressed={value.targetType === "GROUP"}
          className={`rounded-md px-4 py-1.5 text-sm font-medium ${pillStyles(value.targetType === "GROUP")}`}
        >
          {a.group}
        </button>
        <button
          type="button"
          onClick={() => updateTargetType("INDIVIDUAL")}
          aria-pressed={value.targetType === "INDIVIDUAL"}
          className={`rounded-md px-4 py-1.5 text-sm font-medium ${pillStyles(value.targetType === "INDIVIDUAL")}`}
        >
          {a.individual}
        </button>
      </div>

      {value.targetType === "GROUP" ? (
        <div className="space-y-5">
          <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-5 text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {groupDescriptionOverride ??
                (mode === "program"
                  ? copy.programGroupDescription
                  : copy.groupDescription)}
              {!groupDescriptionOverride && <> {a.groupUnionHint}</>}
            </span>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {a.orgUnits}
              </h3>
              {value.orgUnitIds.length > 0 ? (
                <Badge variant="secondary">
                  {copy.selectedCount(value.orgUnitIds.length)}
                </Badge>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="relative min-w-[200px] flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  className="h-9 pl-9"
                  aria-label={copy.searchUnits}
                  placeholder={copy.searchUnits}
                  value={unitSearch}
                  onChange={(event) => setUnitSearch(event.target.value)}
                />
              </div>

              {emptyUnitCount > 0 ? (
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Switch
                    checked={showEmptyUnits}
                    onCheckedChange={setShowEmptyUnits}
                  />
                  <span>{copy.showEmptyUnits}</span>
                  {!showEmptyUnits ? (
                    <span className="hidden text-muted-foreground/75 sm:inline">
                      · {copy.hiddenEmptyUnits(emptyUnitCount)}
                    </span>
                  ) : null}
                </label>
              ) : null}

              {hasNestedUnits ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => toggleAllUnits(true)}
                    className="font-medium text-primary hover:underline"
                  >
                    {copy.expandAll}
                  </button>
                  <span aria-hidden="true" className="text-muted-foreground/50">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleAllUnits(false)}
                    className="font-medium text-primary hover:underline"
                  >
                    {copy.collapseAll}
                  </button>
                </div>
              ) : null}
            </div>

            {selectedUnits.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {selectedUnits.slice(0, MAX_CHIPS).map(({ id, name }) => (
                  <button
                    key={id}
                    type="button"
                    aria-label={copy.removeUnit(name)}
                    onClick={() => toggleId("orgUnitIds", id)}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
                  >
                    <span className="max-w-[180px] truncate">{name}</span>
                    <X aria-hidden="true" className="size-3 shrink-0" />
                  </button>
                ))}
                {selectedUnits.length > MAX_CHIPS ? (
                  <Badge variant="outline">
                    +{selectedUnits.length - MAX_CHIPS}
                  </Badge>
                ) : null}
              </div>
            ) : null}

            {visibleUnits.length > 0 ? (
              <div className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border bg-background">
                <div className="divide-y">
                  {visibleUnits.map(({ unit, depth }) => {
                    const name = resolveMultiLang(unit.nameI18n, locale);
                    const hasChildren =
                      (childrenByParent.get(unit.id) ?? []).length > 0;
                    const isExpanded = expandedUnits.has(unit.id);
                    const isSelected = selectedUnitSet.has(unit.id);
                    const isInherited =
                      !isSelected && inheritedUnitSet.has(unit.id);
                    const directCount = directMemberCounts.get(unit.id) ?? 0;
                    return (
                      <div
                        key={unit.id}
                        className={`flex min-h-10 items-center gap-2 px-3 py-1.5 transition-colors ${
                          isSelected
                            ? "bg-primary/8"
                            : isInherited
                              ? "bg-primary/4"
                              : "hover:bg-surface-hover"
                        }`}
                        style={{
                          paddingInlineStart: `${0.75 + depth * 1.25}rem`,
                        }}
                      >
                        {hasNestedUnits ? (
                          <button
                            type="button"
                            disabled={!hasChildren}
                            aria-label={copy.toggleUnit(name)}
                            onClick={() =>
                              setExpandedUnits((current) => {
                                const next = new Set(current);
                                if (next.has(unit.id)) next.delete(unit.id);
                                else next.add(unit.id);
                                return next;
                              })
                            }
                            className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted disabled:pointer-events-none disabled:opacity-0"
                          >
                            {hasChildren ? (
                              isExpanded ? (
                                <ChevronDown
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              ) : (
                                <ChevronRight
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              )
                            ) : null}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          disabled={isInherited}
                          aria-pressed={isSelected}
                          title={isInherited ? copy.includedByParent : undefined}
                          onClick={() => toggleId("orgUnitIds", unit.id)}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                        >
                          <span
                            aria-hidden="true"
                            className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                              isSelected
                                ? "border-primary bg-primary text-primary-foreground"
                                : isInherited
                                  ? "border-primary/40 bg-primary/12 text-primary"
                                  : "border-muted-foreground/35 bg-background"
                            }`}
                          >
                            {isSelected || isInherited ? (
                              <Check className="size-3" />
                            ) : null}
                          </span>
                          <span
                            className={`min-w-0 flex-1 truncate text-sm font-medium ${
                              isInherited ? "text-foreground/80" : ""
                            }`}
                          >
                            {name}
                          </span>
                          {isInherited ? (
                            <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                              {copy.includedByParent}
                            </span>
                          ) : null}
                          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                            {hasChildren && directCount !== unit.memberCount
                              ? copy.subtreeMemberCount(
                                  unit.memberCount,
                                  directCount,
                                )
                              : copy.memberCount(unit.memberCount)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground">
                {copy.noUnits}
              </p>
            )}
          </div>

          <div className="flex items-center py-0.5" role="separator">
            <div className="h-px flex-1 bg-border" />
            <span className="mx-3 inline-flex items-center rounded-full border bg-muted/70 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
              {copy.orDivider}
            </span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {a.roles}
              </h3>
              {value.roleIds.length > 0 ? (
                <Badge variant="secondary">
                  {copy.selectedCount(value.roleIds.length)}
                </Badge>
              ) : null}
            </div>

            {roles.length > 9 ? (
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  className="h-9 pl-9"
                  aria-label={copy.searchRoles}
                  placeholder={copy.searchRoles}
                  value={roleSearch}
                  onChange={(event) => setRoleSearch(event.target.value)}
                />
              </div>
            ) : null}

            {filteredRoles.length > 0 ? (
              <div className="max-h-56 overflow-y-auto overscroll-contain pr-0.5">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredRoles.map((role) => {
                    const name = resolveMultiLang(role.nameI18n, locale);
                    const isSelected = value.roleIds.includes(role.id);
                    return (
                      <button
                        key={role.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleId("roleIds", role.id)}
                        className={`flex h-11 min-w-0 items-center justify-between gap-2 rounded-lg border px-3 text-left transition-colors ${
                          isSelected
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border bg-background hover:bg-surface-hover"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {isSelected ? (
                            <Check
                              aria-hidden="true"
                              className="size-3.5 shrink-0"
                            />
                          ) : null}
                          <span className="truncate text-sm font-medium">
                            {name}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {copy.memberCount(role.memberCount)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-lg border border-dashed py-5 text-center text-sm text-muted-foreground">
                {copy.noRoles}
              </p>
            )}
          </div>

          {groupAudienceCounts ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-2.5 text-xs leading-5 text-foreground"
            >
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-warning"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-warning">
                  {copy.bothGroupsTitle}
                </p>
                <p className="tabular-nums text-foreground/90">
                  {copy.bothGroupsSummary(
                    groupAudienceCounts.unitUsers,
                    groupAudienceCounts.roleUsers,
                    groupAudienceCounts.totalUsers,
                  )}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs leading-5 text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>
              {individualDescriptionOverride ??
                (mode === "program"
                  ? copy.programIndividualDescription
                  : copy.individualDescription)}
            </span>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                className="h-10 pl-9"
                aria-label={copy.searchUsers}
                placeholder={copy.searchUsers}
                value={userSearch}
                onChange={(event) => {
                  setUserSearch(event.target.value);
                  setUserRenderLimit(USER_RENDER_BATCH);
                }}
              />
            </div>
            <div className="w-full shrink-0 sm:w-56">
              <Select
                value={userUnitFilter}
                onValueChange={(next) => {
                  setUserUnitFilter(next);
                  setUserRenderLimit(USER_RENDER_BATCH);
                }}
              >
                <SelectTrigger
                  className="h-10 w-full"
                  aria-label={copy.filterUnit}
                >
                  <SelectValue placeholder={copy.allUnits} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{copy.allUnits}</SelectItem>
                  {orgUnits.map((unit) => (
                    <SelectItem key={unit.id} value={unit.id}>
                      {resolveMultiLang(unit.nameI18n, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={!filteredUsers.length}
                onClick={toggleAllFilteredUsers}
                className="inline-flex items-center gap-2 font-medium text-primary hover:underline disabled:pointer-events-none disabled:opacity-50"
              >
                <span
                  aria-hidden="true"
                  className={`inline-flex size-4 items-center justify-center rounded border ${
                    allFilteredSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-muted-foreground/35 bg-background"
                  }`}
                >
                  {allFilteredSelected ? <Check className="size-3" /> : null}
                </span>
                {copy.selectAllFiltered(filteredUsers.length)}
              </button>
              {value.userIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setOnlySelectedUsers((current) => !current)}
                  className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                    onlySelectedUsers
                      ? "bg-primary/15 text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {copy.selectedOnlyUsers(value.userIds.length)}
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-muted-foreground">
              <span>{copy.selectedUsersCount(value.userIds.length)}</span>
              {value.userIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    onChange({ ...value, userIds: [] });
                    setOnlySelectedUsers(false);
                  }}
                  className="font-medium text-primary hover:underline"
                >
                  {copy.clearSelectedUsers}
                </button>
              ) : null}
            </div>
          </div>

          {selectedUsers.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {selectedUsers.slice(0, MAX_CHIPS).map((user) => {
                const name = userName(user);
                return (
                  <button
                    key={user.id}
                    type="button"
                    aria-label={copy.removeUser(name)}
                    onClick={() => toggleId("userIds", user.id)}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
                  >
                    <span className="max-w-[160px] truncate">{name}</span>
                    <X aria-hidden="true" className="size-3 shrink-0" />
                  </button>
                );
              })}
              {selectedUsers.length > MAX_CHIPS ? (
                <Badge variant="outline">
                  +{selectedUsers.length - MAX_CHIPS}
                </Badge>
              ) : null}
            </div>
          ) : null}

          {visibleUsers.length > 0 ? (
            <div className="max-h-72 overflow-y-auto overscroll-contain rounded-lg border bg-background">
              <div className="divide-y">
                {visibleUsers.map((user: AssignmentUserOption) => {
                  const isSelected = selectedUserSet.has(user.id);
                  const unitName = user.orgUnitId
                    ? resolveMultiLang(
                        unitsById.get(user.orgUnitId)?.nameI18n,
                        locale,
                      )
                    : null;
                  return (
                    <button
                      key={user.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleId("userIds", user.id)}
                      className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left transition-colors ${
                        isSelected
                          ? "bg-primary/8 hover:bg-primary/12"
                          : "hover:bg-surface-hover"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground/35 bg-background"
                        }`}
                      >
                        {isSelected ? <Check className="size-3" /> : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {userName(user)}
                        </span>
                        {user.employeeCode || user.username ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {user.employeeCode ?? user.username}
                          </span>
                        ) : null}
                      </span>
                      {unitName ? (
                        <span className="max-w-[180px] shrink-0 truncate text-xs text-muted-foreground">
                          {unitName}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              {remainingUsers > 0 ? (
                <div className="border-t p-2 text-center">
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      setUserRenderLimit(
                        (current) => current + USER_RENDER_BATCH,
                      )
                    }
                  >
                    {copy.loadMoreUsers(remainingUsers)}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="rounded-lg border border-dashed py-6 text-center text-sm text-muted-foreground">
              {copy.noUsers}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
