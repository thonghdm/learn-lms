"use client";

import { Search, SlidersHorizontal, X } from "lucide-react";
import { SectionLoading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import type { OverviewSummary, ReportTab } from "@/types/admin-overview-logs";
import { ExportButton, type CopyKey } from "./OverviewPrimitives";
import type {
  ReportFilterChip,
  ReportFilterKey,
  ReportFilterValues,
} from "./report-filter-chips";

type LookupItem = { id: string; title: string };

type LookupResource = {
  loading: boolean;
  data?: { items: LookupItem[] } | null;
};

export function ReportFilterBar({
  tab,
  data,
  draft,
  filters,
  courses,
  assessments,
  activeSecondaryCount,
  activeChips,
  desktopFiltersOpen,
  mobileSheetOpen,
  exportUrl,
  onToggleDesktopFilters,
  onMobileSheetOpenChange,
  onUpdateDraft,
  onApplyFilters,
  onResetFilters,
  onClearSingleFilter,
  onDirectFilterChange,
}: {
  tab: ReportTab;
  data: OverviewSummary;
  draft: ReportFilterValues;
  filters: ReportFilterValues;
  courses: LookupResource;
  assessments: LookupResource;
  activeSecondaryCount: number;
  activeChips: ReportFilterChip[];
  desktopFiltersOpen: boolean;
  mobileSheetOpen: boolean;
  exportUrl: string;
  onToggleDesktopFilters: () => void;
  onMobileSheetOpenChange: (open: boolean) => void;
  onUpdateDraft: (key: ReportFilterKey, value: string) => void;
  onApplyFilters: (next?: ReportFilterValues) => void;
  onResetFilters: () => void;
  onClearSingleFilter: (key: ReportFilterKey) => void;
  onDirectFilterChange: (key: ReportFilterKey, value: string) => void;
}) {
  const { t, locale } = useLocale();
  const d = t.overviewLogs;

  function renderSelect(
    key: ReportFilterKey,
    label: CopyKey,
    options: { value: string; label: string }[],
    onDirectChange?: (value: string) => void,
  ) {
    const value = onDirectChange ? filters[key] : draft[key];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={"report-" + key} className="text-xs font-medium">
          {d[label]}
        </Label>
        <EnterpriseSelect
          id={"report-" + key}
          aria-label={d[label]}
          value={value || "ALL"}
          onValueChange={(v) => {
            const normalized = v === "ALL" ? "" : v;
            if (onDirectChange) {
              onDirectChange(normalized);
            } else {
              onUpdateDraft(key, normalized);
            }
          }}
          options={
            key === "mode"
              ? options
              : [{ value: "ALL", label: d.all }, ...options]
          }
        />
      </div>
    );
  }

  function renderLookup(
    key: "courseId" | "assessmentId",
    lookupResource: LookupResource,
    onDirectChange?: (value: string) => void,
  ) {
    if (lookupResource.loading)
      return <SectionLoading variant="form" count={1} />;
    const items = lookupResource.data?.items;
    return items ? (
      renderSelect(
        key,
        key,
        items.map((i) => ({ value: i.id, label: i.title })),
        onDirectChange,
      )
    ) : (
      <div className="space-y-1.5">
        <Label htmlFor={"report-" + key} className="text-xs font-medium">
          {d[key]}
        </Label>
        <Input
          id={"report-" + key}
          className="text-base md:text-sm"
          value={onDirectChange ? filters[key] : draft[key]}
          onChange={(e) =>
            onDirectChange
              ? onDirectChange(e.target.value)
              : onUpdateDraft(key, e.target.value)
          }
        />
      </div>
    );
  }

  const secondaryFields = (
    <>
      {tab !== "satisfaction" &&
        renderSelect(
          "orgUnitId",
          "orgUnitId",
          data.orgSnapshot.byUnit.map((u) => ({
            value: u.unitId,
            label: resolveMultiLang(u.unitNameI18n, locale),
          })),
        )}
      {tab !== "units" && tab !== "satisfaction" && renderLookup("courseId", courses)}
      {tab === "assessments" && renderLookup("assessmentId", assessments)}
      {tab === "progress" &&
        renderSelect(
          "enrollmentType",
          "enrollmentType",
          ["PUBLIC", "ASSIGNED_ONLY", "APPROVAL_REQUIRED"].map((v) => ({
            value: v,
            label: d[v as CopyKey],
          })),
        )}
      {["progress", "assessments"].includes(tab) &&
        renderSelect(
          "status",
          "status",
          (tab === "progress"
            ? ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"]
            : ["PASSED", "FAILED"]
          ).map((v) => ({ value: v, label: d[v as CopyKey] })),
        )}
      {tab === "repeat-views" && (
        <div className="space-y-1.5">
          <Label htmlFor="report-minViews" className="text-xs font-medium">
            {d.minViews}
          </Label>
          <Input
            id="report-minViews"
            type="number"
            min={1}
            max={2147483647}
            required
            className="text-base md:text-sm"
            value={draft.minViews}
            onChange={(e) => onUpdateDraft("minViews", e.target.value)}
          />
        </div>
      )}
    </>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {tab !== "satisfaction" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onApplyFilters({ ...filters, search: draft.search });
            }}
            className="relative min-w-[12rem] flex-1"
          >
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="report-search"
              aria-label={d.search}
              placeholder={d.searchPlaceholder}
              className="h-9 pl-8 pr-8 text-base md:text-sm"
              value={draft.search}
              onChange={(e) => onUpdateDraft("search", e.target.value)}
            />
            {draft.search ? (
              <button
                type="button"
                aria-label={d.clear}
                onClick={() => onClearSingleFilter("search")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </form>
        ) : (
          <div className="min-w-[14rem] flex-1 sm:max-w-xs">
            {renderLookup("courseId", courses, (val) =>
              onDirectFilterChange("courseId", val),
            )}
          </div>
        )}

        {tab === "progress" ? (
          <SegmentedControl
            size="sm"
            surface="muted"
            ariaLabel={d.mode}
            value={filters.mode}
            onValueChange={(nextMode) => onDirectFilterChange("mode", nextMode)}
            options={[
              { value: "course", label: d.course },
              { value: "chapter", label: d.chapter },
            ]}
          />
        ) : null}

        {tab !== "satisfaction" ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onToggleDesktopFilters}
              aria-expanded={desktopFiltersOpen}
              className="hidden h-9 gap-1.5 md:inline-flex"
            >
              <SlidersHorizontal aria-hidden="true" className="size-3.5" />
              <span>{d.filters}</span>
              {activeSecondaryCount > 0 ? (
                <Badge variant="default" className="px-1.5 py-0">
                  {activeSecondaryCount}
                </Badge>
              ) : null}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onMobileSheetOpenChange(true)}
              className="h-9 gap-1.5 md:hidden"
            >
              <SlidersHorizontal aria-hidden="true" className="size-3.5" />
              <span>{d.filters}</span>
              {activeSecondaryCount > 0 ? (
                <Badge variant="default" className="px-1.5 py-0">
                  {activeSecondaryCount}
                </Badge>
              ) : null}
            </Button>
          </>
        ) : null}

        <div className="ml-auto">
          <ExportButton
            variant="default"
            size="sm"
            url={exportUrl}
            filename={`${tab}-report.csv`}
          />
        </div>
      </div>

      {activeChips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1 rounded-full border border-accent-foreground/25 bg-accent px-2.5 py-0.5 text-xs text-accent-foreground"
            >
              <span className="opacity-80">{chip.label}:</span>
              <span className="max-w-36 truncate font-semibold">
                {chip.value}
              </span>
              <button
                type="button"
                aria-label={`${d.clear} ${chip.label}`}
                onClick={() => onClearSingleFilter(chip.key)}
                className="ml-0.5 rounded-full p-0.5 text-accent-foreground/80 hover:bg-accent-foreground/15 hover:text-accent-foreground"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onResetFilters}
            className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {d.clear}
          </Button>
        </div>
      ) : null}

      {tab !== "satisfaction" && desktopFiltersOpen ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onApplyFilters();
          }}
          className="hidden space-y-4 rounded-xl border bg-muted/35 p-4 md:block"
        >
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {secondaryFields}
          </div>
          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onResetFilters}
            >
              {d.clear}
            </Button>
            <Button type="submit" size="sm">
              {d.apply}
            </Button>
          </div>
        </form>
      ) : null}

      <Sheet open={mobileSheetOpen} onOpenChange={onMobileSheetOpenChange}>
        <SheetContent
          side="bottom"
          closeLabel={t.shell.header.closeMenu}
          className="flex max-h-[85dvh] flex-col p-0"
        >
          <SheetHeader className="border-b px-4 py-3.5 pr-14">
            <SheetTitle className="text-base">{d.filters}</SheetTitle>
          </SheetHeader>
          <form
            id="mobile-report-filters"
            onSubmit={(e) => {
              e.preventDefault();
              onApplyFilters();
            }}
            className="flex-1 space-y-4 overflow-y-auto px-4 py-4"
          >
            {secondaryFields}
          </form>
          <div className="flex items-center gap-2 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              onClick={onResetFilters}
              className="min-h-11 flex-1"
            >
              {d.clear}
            </Button>
            <Button
              type="submit"
              form="mobile-report-filters"
              className="min-h-11 flex-1"
            >
              {d.apply}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
