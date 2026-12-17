"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";

export type OrgUnitTreeMember = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  username: string;
  employeeCode: string | null;
};

export type OrgUnitTreeItem = {
  id: string;
  code: string;
  nameI18n: LocalizedPersonality;
  parentId: string | null;
  memberCount?: number;
  users?: OrgUnitTreeMember[];
};

const MAX_CHIPS = 6;
const DEFAULT_VISIBLE_MEMBERS = 12;

export function collectDescendantUnitIds<T extends { id: string }>(
  unitId: string,
  childrenByParent: Map<string, T[]>,
): Set<string> {
  const descendants = new Set<string>();
  const stack = [...(childrenByParent.get(unitId) ?? [])];
  while (stack.length) {
    const child = stack.pop()!;
    if (descendants.has(child.id) || child.id === unitId) continue;
    descendants.add(child.id);
    for (const grandChild of childrenByParent.get(child.id) ?? []) {
      stack.push(grandChild);
    }
  }
  return descendants;
}

export function toggleHierarchicalUnitId<T extends { id: string }>(
  selectedIds: string[],
  unitId: string,
  childrenByParent: Map<string, T[]>,
): string[] {
  if (selectedIds.includes(unitId)) {
    return selectedIds.filter((id) => id !== unitId);
  }
  const descendants = collectDescendantUnitIds(unitId, childrenByParent);
  return [...selectedIds.filter((id) => !descendants.has(id)), unitId];
}

export function OrgUnitTreePicker({
  units,
  selectedIds,
  onChange,
  disabled = false,
  showMembers = false,
  searchPlaceholder,
  emptySelectionLabel,
  clearLabel,
  memberLabels,
}: {
  units: OrgUnitTreeItem[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  showMembers?: boolean;
  searchPlaceholder?: string;
  emptySelectionLabel?: string;
  clearLabel?: string;
  memberLabels?: {
    noMembers: string;
    moreMembers: (count: number) => string;
    collapseMembers: string;
  };
}) {
  const { t, locale } = useLocale();
  const copy = t.courseAssignments.studio.audience;

  const [unitSearch, setUnitSearch] = useState("");
  const [showEmptyUnits, setShowEmptyUnits] = useState(false);
  const [expandedUnits, setExpandedUnits] = useState<Set<string>>(
    () => new Set(units.map(({ id }) => id)),
  );
  const [expandedMemberUnitIds, setExpandedMemberUnitIds] = useState<string[]>(
    [],
  );

  const unitsById = useMemo(
    () => new Map(units.map((unit) => [unit.id, unit])),
    [units],
  );
  const selectedUnitSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const childrenByParent = useMemo(() => {
    const children = new Map<string, OrgUnitTreeItem[]>();
    for (const unit of units) {
      if (!unit.parentId || !unitsById.has(unit.parentId)) continue;
      const current = children.get(unit.parentId) ?? [];
      current.push(unit);
      children.set(unit.parentId, current);
    }
    return children;
  }, [units, unitsById]);

  const recursiveMemberCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const compute = (unitId: string, seen: Set<string>): number => {
      if (counts.has(unitId)) return counts.get(unitId)!;
      if (seen.has(unitId)) return 0;
      const nextSeen = new Set(seen);
      nextSeen.add(unitId);
      const unit = unitsById.get(unitId);
      const direct = unit?.users ? unit.users.length : (unit?.memberCount ?? 0);
      let total = direct;
      for (const child of childrenByParent.get(unitId) ?? []) {
        total += compute(child.id, nextSeen);
      }
      counts.set(unitId, total);
      return total;
    };
    for (const unit of units) {
      compute(unit.id, new Set());
    }
    return counts;
  }, [childrenByParent, units, unitsById]);

  const inheritedUnitSet = useMemo(() => {
    const inherited = new Set<string>();
    const stack = [...selectedIds];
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
  }, [childrenByParent, selectedIds]);

  const hasNestedUnits = childrenByParent.size > 0;
  const emptyUnitCount = useMemo(
    () =>
      units.filter((unit) => (recursiveMemberCounts.get(unit.id) ?? 0) === 0)
        .length,
    [recursiveMemberCounts, units],
  );

  const visibleUnits = useMemo(() => {
    const keyword = unitSearch.trim().toLocaleLowerCase(locale);
    const included = new Set<string>();
    for (const unit of units) {
      const selected = selectedUnitSet.has(unit.id);
      const memberCount = recursiveMemberCounts.get(unit.id) ?? 0;
      const unitMatches =
        !keyword ||
        `${resolveMultiLang(unit.nameI18n, locale)} ${unit.code}`
          .toLocaleLowerCase(locale)
          .includes(keyword);
      const memberMatches =
        Boolean(keyword) &&
        showMembers &&
        (unit.users ?? []).some((member) =>
          `${userName(member)} ${member.username} ${member.employeeCode ?? ""}`
            .toLocaleLowerCase(locale)
            .includes(keyword),
        );
      const shouldInclude = keyword
        ? unitMatches || memberMatches || selected
        : showEmptyUnits || memberCount > 0 || selected;
      if (!shouldInclude) continue;
      let current: OrgUnitTreeItem | undefined = unit;
      while (current && !included.has(current.id)) {
        included.add(current.id);
        current = current.parentId
          ? unitsById.get(current.parentId)
          : undefined;
      }
    }
    const flat: { unit: OrgUnitTreeItem; depth: number }[] = [];
    const visited = new Set<string>();
    const visit = (unit: OrgUnitTreeItem, depth: number) => {
      if (!included.has(unit.id) || visited.has(unit.id)) return;
      visited.add(unit.id);
      flat.push({ unit, depth });
      if (keyword || expandedUnits.has(unit.id)) {
        for (const child of childrenByParent.get(unit.id) ?? []) {
          visit(child, depth + 1);
        }
      }
    };
    for (const unit of units) {
      if (!unit.parentId || !unitsById.has(unit.parentId)) visit(unit, 0);
    }
    return flat;
  }, [
    childrenByParent,
    expandedUnits,
    locale,
    recursiveMemberCounts,
    selectedUnitSet,
    showEmptyUnits,
    showMembers,
    unitSearch,
    units,
    unitsById,
  ]);

  const selectedUnits = useMemo(
    () =>
      selectedIds.flatMap((id) => {
        const unit = unitsById.get(id);
        return unit
          ? [{ id, name: resolveMultiLang(unit.nameI18n, locale) }]
          : [];
      }),
    [locale, selectedIds, unitsById],
  );

  const toggleId = (id: string) => {
    if (disabled) return;
    if (!selectedUnitSet.has(id) && inheritedUnitSet.has(id)) return;
    onChange(toggleHierarchicalUnitId(selectedIds, id, childrenByParent));
  };

  const toggleAllUnits = (expand: boolean) => {
    setExpandedUnits(expand ? new Set(units.map(({ id }) => id)) : new Set());
  };

  const toggleMemberExpanded = (unitId: string) => {
    setExpandedMemberUnitIds((prev) =>
      prev.includes(unitId)
        ? prev.filter((id) => id !== unitId)
        : [...prev, unitId],
    );
  };

  const keyword = unitSearch.trim().toLocaleLowerCase(locale);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 ? (
            <Badge variant="secondary">
              {copy.selectedCount(selectedIds.length)}
            </Badge>
          ) : emptySelectionLabel ? (
            <Badge variant="secondary">{emptySelectionLabel}</Badge>
          ) : null}
          {selectedIds.length > 0 && clearLabel && !disabled ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={() => onChange([])}
            >
              {clearLabel}
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="relative min-w-[200px] flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            disabled={disabled}
            className="h-9 pl-9 pr-8"
            aria-label={searchPlaceholder ?? copy.searchUnits}
            placeholder={searchPlaceholder ?? copy.searchUnits}
            value={unitSearch}
            onChange={(event) => setUnitSearch(event.target.value)}
          />
          {unitSearch ? (
            <button
              type="button"
              aria-label={clearLabel ?? copy.searchUnits}
              onClick={() => setUnitSearch("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>

        {emptyUnitCount > 0 ? (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={showEmptyUnits}
              disabled={disabled}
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
              disabled={disabled}
              aria-label={copy.removeUnit(name)}
              onClick={() => toggleId(id)}
              className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/15 disabled:opacity-60"
            >
              <span className="max-w-[180px] truncate">{name}</span>
              <X aria-hidden="true" className="size-3 shrink-0" />
            </button>
          ))}
          {selectedUnits.length > MAX_CHIPS ? (
            <Badge variant="outline">+{selectedUnits.length - MAX_CHIPS}</Badge>
          ) : null}
        </div>
      ) : null}

      {visibleUnits.length > 0 ? (
        <div className="max-h-96 overflow-y-auto overscroll-contain rounded-lg border bg-background">
          <div className="divide-y">
            {visibleUnits.map(({ unit, depth }) => {
              const name = resolveMultiLang(unit.nameI18n, locale);
              const hasChildren =
                (childrenByParent.get(unit.id) ?? []).length > 0;
              const isExpanded = expandedUnits.has(unit.id);
              const isSelected = selectedUnitSet.has(unit.id);
              const isInherited = !isSelected && inheritedUnitSet.has(unit.id);
              const directCount = unit.users
                ? unit.users.length
                : (unit.memberCount ?? 0);
              const totalCount = recursiveMemberCounts.get(unit.id) ?? 0;
              const directMembers = unit.users ?? [];
              const membersExpanded =
                expandedMemberUnitIds.includes(unit.id) || Boolean(keyword);
              const visibleMembers = membersExpanded
                ? directMembers
                : directMembers.slice(0, DEFAULT_VISIBLE_MEMBERS);
              const remainingMembers =
                directMembers.length - visibleMembers.length;

              return (
                <div
                  key={unit.id}
                  className={cn(
                    "transition-colors",
                    isSelected
                      ? "bg-primary/8"
                      : isInherited
                        ? "bg-primary/4"
                        : "hover:bg-surface-hover",
                    disabled && "opacity-60",
                  )}
                  style={{
                    paddingInlineStart: `${0.75 + depth * 1.25}rem`,
                    paddingInlineEnd: "0.75rem",
                  }}
                >
                  <div className="flex min-h-10 items-center gap-2 py-1.5">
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
                      disabled={disabled || isInherited}
                      aria-pressed={isSelected}
                      title={isInherited ? copy.includedByParent : undefined}
                      onClick={() => toggleId(unit.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors",
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : isInherited
                              ? "border-primary/40 bg-primary/12 text-primary"
                              : "border-muted-foreground/35 bg-background",
                        )}
                      >
                        {isSelected || isInherited ? (
                          <Check className="size-3" />
                        ) : null}
                      </span>
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-sm font-medium",
                          isInherited && "text-foreground/80",
                        )}
                      >
                        {name}
                      </span>
                      {isInherited ? (
                        <span className="inline-flex shrink-0 items-center rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                          {copy.includedByParent}
                        </span>
                      ) : null}
                      <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                        {hasChildren && directCount !== totalCount
                          ? copy.subtreeMemberCount(totalCount, directCount)
                          : copy.memberCount(totalCount)}
                      </span>
                    </button>
                  </div>

                  {showMembers ? (
                    <div
                      className={cn(
                        "pb-2.5",
                        hasNestedUnits ? "pl-13" : "pl-6",
                      )}
                    >
                      {directMembers.length === 0 ? (
                        memberLabels ? (
                          <p className="text-xs italic text-muted-foreground">
                            {memberLabels.noMembers}
                          </p>
                        ) : null
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {visibleMembers.map((member) => {
                            const displayName = userName(member);
                            const highlighted =
                              Boolean(keyword) &&
                              `${displayName} ${member.username} ${member.employeeCode ?? ""}`
                                .toLocaleLowerCase(locale)
                                .includes(keyword);
                            return (
                              <span
                                key={member.id}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
                                  highlighted
                                    ? "border-primary/60 bg-primary/15 font-medium text-foreground"
                                    : "bg-muted/40 text-foreground/90",
                                )}
                              >
                                <span>{displayName}</span>
                                {member.employeeCode ? (
                                  <span className="font-mono text-[11px] text-muted-foreground">
                                    {member.employeeCode}
                                  </span>
                                ) : null}
                              </span>
                            );
                          })}
                          {remainingMembers > 0 && memberLabels ? (
                            <button
                              type="button"
                              onClick={() => toggleMemberExpanded(unit.id)}
                              className="rounded-md px-2 py-0.5 text-xs font-medium text-primary hover:bg-primary/10"
                            >
                              {memberLabels.moreMembers(remainingMembers)}
                            </button>
                          ) : directMembers.length > DEFAULT_VISIBLE_MEMBERS &&
                            !keyword &&
                            memberLabels ? (
                            <button
                              type="button"
                              onClick={() => toggleMemberExpanded(unit.id)}
                              className="rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {memberLabels.collapseMembers}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ) : null}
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
  );
}
