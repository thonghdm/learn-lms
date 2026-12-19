"use client";

import { Check, ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import type { Locale, Messages } from "@/lib/i18n/types";
import type { AssignmentOrgUnitOption } from "@/types/admin-course-builder";
import { MAX_CHIPS } from "./useAssignmentTargetsPicker";

type AudienceCopy = Messages["courseAssignments"]["studio"]["audience"];

export function SelectedTargetChips({
  items,
  maxWidthClass,
  getRemoveLabel,
  onRemove,
}: {
  items: { id: string; name: string }[];
  maxWidthClass: string;
  getRemoveLabel: (name: string) => string;
  onRemove: (id: string) => void;
}) {
  if (!items.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {items.slice(0, MAX_CHIPS).map(({ id, name }) => (
        <button
          key={id}
          type="button"
          aria-label={getRemoveLabel(name)}
          onClick={() => onRemove(id)}
          className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/15"
        >
          <span className={`${maxWidthClass} truncate`}>{name}</span>
          <X aria-hidden="true" className="size-3 shrink-0" />
        </button>
      ))}
      {items.length > MAX_CHIPS ? (
        <Badge variant="outline">+{items.length - MAX_CHIPS}</Badge>
      ) : null}
    </div>
  );
}

export function TargetOrgUnitSection({
  title,
  copy,
  locale,
  selectedCount,
  unitSearch,
  onUnitSearchChange,
  showEmptyUnits,
  onShowEmptyUnitsChange,
  emptyUnitCount,
  hasNestedUnits,
  onToggleAllUnits,
  selectedUnits,
  visibleUnits,
  childrenByParent,
  expandedUnits,
  selectedUnitSet,
  inheritedUnitSet,
  directMemberCounts,
  onToggleUnitExpanded,
  onToggleUnit,
}: {
  title: string;
  copy: AudienceCopy;
  locale: Locale;
  selectedCount: number;
  unitSearch: string;
  onUnitSearchChange: (value: string) => void;
  showEmptyUnits: boolean;
  onShowEmptyUnitsChange: (value: boolean) => void;
  emptyUnitCount: number;
  hasNestedUnits: boolean;
  onToggleAllUnits: (expand: boolean) => void;
  selectedUnits: { id: string; name: string }[];
  visibleUnits: { unit: AssignmentOrgUnitOption; depth: number }[];
  childrenByParent: Map<string, AssignmentOrgUnitOption[]>;
  expandedUnits: Set<string>;
  selectedUnitSet: Set<string>;
  inheritedUnitSet: Set<string>;
  directMemberCounts: Map<string, number>;
  onToggleUnitExpanded: (unitId: string) => void;
  onToggleUnit: (unitId: string) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h3>
        {selectedCount > 0 ? (
          <Badge variant="secondary">{copy.selectedCount(selectedCount)}</Badge>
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
            onChange={(event) => onUnitSearchChange(event.target.value)}
          />
        </div>

        {emptyUnitCount > 0 ? (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <Switch
              checked={showEmptyUnits}
              onCheckedChange={onShowEmptyUnitsChange}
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
              onClick={() => onToggleAllUnits(true)}
              className="font-medium text-primary hover:underline"
            >
              {copy.expandAll}
            </button>
            <span aria-hidden="true" className="text-muted-foreground/50">
              ·
            </span>
            <button
              type="button"
              onClick={() => onToggleAllUnits(false)}
              className="font-medium text-primary hover:underline"
            >
              {copy.collapseAll}
            </button>
          </div>
        ) : null}
      </div>

      <SelectedTargetChips
        items={selectedUnits}
        maxWidthClass="max-w-[180px]"
        getRemoveLabel={copy.removeUnit}
        onRemove={onToggleUnit}
      />

      {visibleUnits.length > 0 ? (
        <div className="max-h-64 overflow-y-auto overscroll-contain rounded-lg border bg-background">
          <div className="divide-y">
            {visibleUnits.map(({ unit, depth }) => {
              const name = resolveMultiLang(unit.nameI18n, locale);
              const hasChildren =
                (childrenByParent.get(unit.id) ?? []).length > 0;
              const isExpanded = expandedUnits.has(unit.id);
              const isSelected = selectedUnitSet.has(unit.id);
              const isInherited = !isSelected && inheritedUnitSet.has(unit.id);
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
                      onClick={() => onToggleUnitExpanded(unit.id)}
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
                    onClick={() => onToggleUnit(unit.id)}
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
                        ? copy.subtreeMemberCount(unit.memberCount, directCount)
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
  );
}
