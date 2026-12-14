"use client";

import { useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AdminHomeworkGraderOption } from "@/types/course-homework";

const UNASSIGNED_UNIT_KEY = "__UNASSIGNED__";

export function HomeworkGraderPicker({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: AdminHomeworkGraderOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const { t, locale } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const aud = t.courseAssignments.studio.audience;
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(
    () => new Set(),
  );

  const selectedSet = useMemo(() => new Set(value), [value]);
  const optionById = useMemo(
    () => new Map(options.map((u) => [u.id, u])),
    [options],
  );

  const selectedUsers = useMemo(
    () =>
      value.flatMap((id) => {
        const found = optionById.get(id);
        return found ? [found] : [];
      }),
    [optionById, value],
  );

  const groups = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase(locale);
    const map = new Map<
      string,
      { key: string; label: string; users: AdminHomeworkGraderOption[] }
    >();

    for (const user of options) {
      const unitLabel = user.orgUnit
        ? resolveMultiLang(user.orgUnit.nameI18n, locale)
        : hw.graders.noOrgUnit;
      const roleLabels = user.userRoles.map((r) =>
        resolveMultiLang(r.role.nameI18n, locale),
      );
      if (keyword) {
        const hay = [
          userName(user),
          user.username,
          user.employeeCode ?? "",
          unitLabel,
          ...roleLabels,
        ]
          .join(" ")
          .toLocaleLowerCase(locale);
        if (!hay.includes(keyword)) continue;
      }
      const key = user.orgUnit?.id ?? UNASSIGNED_UNIT_KEY;
      const existing = map.get(key);
      if (existing) existing.users.push(user);
      else map.set(key, { key, label: unitLabel, users: [user] });
    }

    return [...map.values()].sort((a, b) => {
      if (a.key === UNASSIGNED_UNIT_KEY) return 1;
      if (b.key === UNASSIGNED_UNIT_KEY) return -1;
      return a.label.localeCompare(b.label, locale);
    });
  }, [hw.graders.noOrgUnit, locale, options, search]);

  const toggleUser = (id: string) => {
    if (disabled) return;
    onChange(
      selectedSet.has(id)
        ? value.filter((item) => item !== id)
        : [...value, id],
    );
  };

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const isSearching = search.trim().length > 0;

  return (
    <div className="space-y-3">
      {selectedUsers.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {selectedUsers.map((user) => {
            const label = userName(user);
            return (
              <button
                key={user.id}
                type="button"
                disabled={disabled}
                aria-label={hw.graders.remove(label)}
                onClick={() => toggleUser(user.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/15 disabled:opacity-50"
              >
                <span className="max-w-[180px] truncate">{label}</span>
                <X aria-hidden="true" className="size-3 shrink-0" />
              </button>
            );
          })}
        </div>
      ) : null}

      {!open ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen(true);
            if (expandedGroups.size === 0 && groups[0]) {
              setExpandedGroups(new Set([groups[0].key]));
            }
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-primary/40 bg-primary/5 px-3.5 text-xs font-medium text-primary transition-colors hover:border-primary/60 hover:bg-primary/10 disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          {hw.graders.addButton}
        </button>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-background">
          <div className="flex flex-wrap items-center gap-2 border-b bg-muted/25 px-3 py-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                className="h-9 bg-background pl-9"
                aria-label={hw.graders.searchPlaceholder}
                placeholder={hw.graders.searchPlaceholder}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            {groups.length > 1 ? (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedGroups(new Set(groups.map((g) => g.key)))
                  }
                  className="font-medium text-primary hover:underline"
                >
                  {aud.expandAll}
                </button>
                <span aria-hidden="true" className="text-muted-foreground/50">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => setExpandedGroups(new Set())}
                  className="font-medium text-primary hover:underline"
                >
                  {aud.collapseAll}
                </button>
              </div>
            ) : null}
          </div>

          {groups.length > 0 ? (
            <div className="max-h-72 divide-y overflow-y-auto overscroll-contain">
              {groups.map((group) => {
                const expanded = isSearching || expandedGroups.has(group.key);
                const selectedInGroup = group.users.filter((u) =>
                  selectedSet.has(u.id),
                ).length;
                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className="flex w-full items-center justify-between gap-2 bg-muted/30 px-3 py-2 text-left text-xs font-semibold transition-colors hover:bg-surface-hover"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {expanded ? (
                          <ChevronDown
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-primary"
                          />
                        ) : (
                          <ChevronRight
                            aria-hidden="true"
                            className="size-3.5 shrink-0 text-muted-foreground"
                          />
                        )}
                        <span className="truncate">{group.label}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {selectedInGroup > 0 ? (
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium tabular-nums text-primary">
                            {selectedInGroup}/{group.users.length}
                          </span>
                        ) : (
                          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal tabular-nums text-muted-foreground">
                            {hw.graders.memberCount(group.users.length)}
                          </span>
                        )}
                      </span>
                    </button>

                    {expanded ? (
                      <div className="divide-y">
                        {group.users.map((user) => {
                          const selected = selectedSet.has(user.id);
                          const primaryRole = user.userRoles[0]
                            ? resolveMultiLang(
                                user.userRoles[0].role.nameI18n,
                                locale,
                              )
                            : null;
                          return (
                            <button
                              key={user.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleUser(user.id)}
                              className={`flex w-full items-center gap-3 px-3.5 py-2 text-left transition-colors ${
                                selected
                                  ? "bg-primary/8 hover:bg-primary/12"
                                  : "hover:bg-surface-hover"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`inline-flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                  selected
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-muted-foreground/40 bg-background"
                                }`}
                              >
                                {selected ? <Check className="size-3" /> : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span
                                  className={`block truncate text-sm font-medium ${
                                    selected
                                      ? "text-primary"
                                      : "text-foreground"
                                  }`}
                                >
                                  {userName(user)}
                                </span>
                                {user.employeeCode || user.username ? (
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {user.employeeCode ?? user.username}
                                  </span>
                                ) : null}
                              </span>
                              {primaryRole ? (
                                <Badge
                                  variant="outline"
                                  className="max-w-[160px] shrink-0 truncate bg-muted/40 text-[11px] font-medium"
                                >
                                  {primaryRole}
                                </Badge>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-muted-foreground">
              {hw.graders.empty}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t bg-muted/20 px-3 py-2">
            <span className="text-xs text-muted-foreground">
              {hw.graders.memberCount(value.length)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setOpen(false)}
            >
              <Check aria-hidden="true" className="size-3.5" />
              {hw.graders.done}
            </Button>
          </div>
        </div>
      )}

      <p className="text-xs leading-5 text-muted-foreground">
        {hw.graders.hint}
      </p>
    </div>
  );
}
