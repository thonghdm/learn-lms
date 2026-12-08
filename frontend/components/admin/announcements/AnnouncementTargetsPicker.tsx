"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, LoaderCircle, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  AnnouncementTargetOptions,
  AnnouncementTargetUser,
} from "@/types/admin-settings";

const MAX_VISIBLE = 30;

let targetOptionsCache: AnnouncementTargetOptions | null = null;
let targetOptionsRequest: Promise<AnnouncementTargetOptions> | null = null;

function fetchTargetOptions() {
  if (targetOptionsCache) return Promise.resolve(targetOptionsCache);
  if (!targetOptionsRequest) {
    targetOptionsRequest = api
      .get<AnnouncementTargetOptions>("/admin/announcements/target-options")
      .then(({ data }) => {
        targetOptionsCache = data;
        return data;
      })
      .catch((error: unknown) => {
        targetOptionsRequest = null;
        throw error;
      });
  }
  return targetOptionsRequest;
}

const TONE_STYLES = {
  unit: {
    chip: "border-orange-500/30 bg-orange-500/10 text-orange-800 hover:bg-orange-500/20 dark:text-orange-200",
    row: "border-orange-500/35 bg-orange-500/10 text-orange-950 dark:text-orange-100",
    box: "border-orange-600 bg-orange-600 text-white",
  },
  role: {
    chip: "border-violet-500/30 bg-violet-500/10 text-violet-800 hover:bg-violet-500/20 dark:text-violet-200",
    row: "border-violet-500/35 bg-violet-500/10 text-violet-950 dark:text-violet-100",
    box: "border-violet-600 bg-violet-600 text-white",
  },
  user: {
    chip: "border-teal-500/30 bg-teal-500/10 text-teal-800 hover:bg-teal-500/20 dark:text-teal-200",
    row: "border-teal-500/35 bg-teal-500/10 text-teal-950 dark:text-teal-100",
    box: "border-teal-600 bg-teal-600 text-white",
  },
} as const;

type ChecklistItem = { id: string; label: string; meta?: string };

function TargetChecklistGroup({
  label,
  search,
  selectedIds,
  allItems,
  filteredItems,
  tone,
  wide = false,
  onSearch,
  onToggle,
  noResults,
  searchLabel,
  selectedLabel,
  summaryLabel,
}: {
  label: string;
  search: string;
  selectedIds: string[];
  allItems: ChecklistItem[];
  filteredItems: ChecklistItem[];
  tone: "unit" | "role" | "user";
  wide?: boolean;
  onSearch: (value: string) => void;
  onToggle: (id: string) => void;
  noResults: string;
  searchLabel: string;
  selectedLabel: string;
  summaryLabel: (shown: number, total: number) => string;
}) {
  const style = TONE_STYLES[tone];
  const selectedSet = new Set(selectedIds);
  const byId = useMemo(
    () => new Map(allItems.map((item) => [item.id, item])),
    [allItems],
  );
  const visible = filteredItems.slice(0, MAX_VISIBLE);

  return (
    <section
      className={`space-y-2.5 rounded-xl border bg-card p-3 ${wide ? "sm:col-span-2" : ""}`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          {selectedLabel}
        </span>
      </div>

      {selectedIds.length > 0 ? (
        <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto rounded-lg bg-muted/30 p-2">
          {selectedIds.map((id) => {
            const item = byId.get(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => onToggle(id)}
                className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors ${style.chip}`}
              >
                <span className="truncate">{item?.label ?? id}</span>
                <X aria-hidden="true" className="size-3 shrink-0" />
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="relative">
        <Search
          aria-hidden="true"
          className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label={searchLabel}
          placeholder={searchLabel}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          className="h-8 pl-8 text-xs"
        />
      </div>

      {visible.length ? (
        <div
          className={`grid max-h-40 gap-1 overflow-y-auto pe-0.5 ${wide ? "sm:grid-cols-2" : ""}`}
        >
          {visible.map((item) => {
            const isSelected = selectedSet.has(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onToggle(item.id)}
                className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected
                    ? style.row
                    : "border-border/70 bg-background text-foreground hover:bg-muted/60"
                }`}
              >
                <span
                  className={`inline-flex size-4 shrink-0 items-center justify-center rounded border ${
                    isSelected ? style.box : "border-border bg-card"
                  }`}
                >
                  {isSelected ? (
                    <Check aria-hidden="true" className="size-3" />
                  ) : null}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">
                  {item.label}
                </span>
                {item.meta ? (
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {item.meta}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="py-2 text-xs text-muted-foreground">{noResults}</p>
      )}

      {filteredItems.length > MAX_VISIBLE ? (
        <p className="text-[11px] text-muted-foreground">
          {summaryLabel(visible.length, filteredItems.length)}
        </p>
      ) : null}
    </section>
  );
}

export function AnnouncementTargetsPicker({
  value,
  onChange,
  selectedUsers,
}: {
  value: {
    orgUnitIds: string[];
    roleIds: string[];
    userIds: string[];
  };
  onChange: (value: {
    orgUnitIds: string[];
    roleIds: string[];
    userIds: string[];
  }) => void;
  selectedUsers: AnnouncementTargetUser[];
}) {
  const { t, locale, intlTag } = useLocale();
  const m = t.announcementsAdmin.modal;
  const [options, setOptions] = useState<AnnouncementTargetOptions | null>(
    targetOptionsCache,
  );
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(!targetOptionsCache);
  const [attempt, setAttempt] = useState(0);
  const [unitSearch, setUnitSearch] = useState("");
  const [roleSearch, setRoleSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");

  useEffect(() => {
    let active = true;
    void fetchTargetOptions()
      .then((result) => {
        if (active) setOptions(result);
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const allUnitItems = useMemo<ChecklistItem[]>(
    () =>
      (options?.orgUnits ?? []).map((unit) => ({
        id: unit.id,
        label: resolveMultiLang(unit.nameI18n, locale),
        meta: unit.code,
      })),
    [options, locale],
  );

  const allRoleItems = useMemo<ChecklistItem[]>(
    () =>
      (options?.roles ?? []).map((role) => ({
        id: role.id,
        label: resolveMultiLang(role.nameI18n, locale),
        meta: role.code,
      })),
    [options, locale],
  );

  const allUserItems = useMemo<ChecklistItem[]>(() => {
    if (!options) return [];
    const byId = new Map(options.users.map((user) => [user.id, user]));
    for (const user of selectedUsers) byId.set(user.id, user);
    return [...byId.values()].map((user) => ({
      id: user.id,
      label: userName(user),
      meta: user.employeeCode || user.username,
    }));
  }, [options, selectedUsers]);

  const filterList = (items: ChecklistItem[], query: string) => {
    const needle = query.trim().toLocaleLowerCase(locale);
    if (!needle) return items;
    return items.filter((item) =>
      `${item.label} ${item.meta ?? ""}`
        .toLocaleLowerCase(locale)
        .includes(needle),
    );
  };

  const unitItems = filterList(allUnitItems, unitSearch);
  const roleItems = filterList(allRoleItems, roleSearch);
  const userItems = filterList(allUserItems, userSearch);

  const formatCount = (count: number) =>
    new Intl.NumberFormat(intlTag).format(count);
  const summaryLabel = (shown: number, total: number) =>
    t.common.admin.paginationSummary(1, shown, total);

  const toggle = (field: "orgUnitIds" | "roleIds" | "userIds", id: string) => {
    const ids = value[field];
    onChange({
      ...value,
      [field]: ids.includes(id)
        ? ids.filter((current) => current !== id)
        : [...ids, id],
    });
  };

  if (loading)
    return (
      <div className="flex items-center gap-2 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        {m.targetOptionsLoading}
      </div>
    );

  if (error || !options)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm"
      >
        <span className="text-destructive">{m.targetOptionsError}</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setLoading(true);
            setError(false);
            setAttempt((current) => current + 1);
          }}
        >
          {m.retryLoad}
        </Button>
      </div>
    );

  const selectedTotal =
    value.orgUnitIds.length + value.roleIds.length + value.userIds.length;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TargetChecklistGroup
          label={t.announcementsAdmin.targets.orgUnits}
          search={unitSearch}
          selectedIds={value.orgUnitIds}
          allItems={allUnitItems}
          filteredItems={unitItems}
          tone="unit"
          onSearch={setUnitSearch}
          onToggle={(id) => toggle("orgUnitIds", id)}
          noResults={m.noTargetResults}
          searchLabel={m.searchWithin(t.announcementsAdmin.targets.orgUnits)}
          selectedLabel={m.selectedCount(formatCount(value.orgUnitIds.length))}
          summaryLabel={summaryLabel}
        />
        <TargetChecklistGroup
          label={t.announcementsAdmin.targets.roles}
          search={roleSearch}
          selectedIds={value.roleIds}
          allItems={allRoleItems}
          filteredItems={roleItems}
          tone="role"
          onSearch={setRoleSearch}
          onToggle={(id) => toggle("roleIds", id)}
          noResults={m.noTargetResults}
          searchLabel={m.searchWithin(t.announcementsAdmin.targets.roles)}
          selectedLabel={m.selectedCount(formatCount(value.roleIds.length))}
          summaryLabel={summaryLabel}
        />
        <TargetChecklistGroup
          label={t.announcementsAdmin.targets.users}
          search={userSearch}
          selectedIds={value.userIds}
          allItems={allUserItems}
          filteredItems={userItems}
          tone="user"
          wide
          onSearch={setUserSearch}
          onToggle={(id) => toggle("userIds", id)}
          noResults={m.noTargetResults}
          searchLabel={m.searchWithin(t.announcementsAdmin.targets.users)}
          selectedLabel={m.selectedCount(formatCount(value.userIds.length))}
          summaryLabel={summaryLabel}
        />
      </div>
      <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs font-medium text-primary">
        {m.targetSummary(formatCount(selectedTotal))}
      </p>
    </div>
  );
}
