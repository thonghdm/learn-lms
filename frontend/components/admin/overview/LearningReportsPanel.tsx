"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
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
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import type {
  LearningReport,
  OverviewSummary,
  ReportTab,
} from "@/types/admin-overview-logs";
import {
  DataTable,
  ExportButton,
  Metric,
  type CopyKey,
} from "./OverviewPrimitives";

const tabs: ReportTab[] = [
  "progress",
  "assessments",
  "units",
  "repeat-views",
  "satisfaction",
];

const columns: Record<ReportTab, CopyKey[]> = {
  progress: [
    "username",
    "employeeCode",
    "orgUnitName",
    "email",
    "courseTitle",
    "chapterTitle",
    "enrollmentType",
    "progress",
    "status",
    "watchTime",
  ],
  assessments: [
    "username",
    "employeeCode",
    "orgUnitName",
    "email",
    "assessmentTitle",
    "score",
    "maxScore",
    "passed",
    "submittedAt",
  ],
  units: [
    "orgUnitName",
    "totalUsers",
    "totalEnrollments",
    "completedEnrollments",
    "averageProgress",
  ],
  "repeat-views": [
    "username",
    "employeeCode",
    "orgUnitName",
    "email",
    "courseTitle",
    "chapterTitle",
    "viewCount",
    "watchTime",
    "completed",
  ],
  satisfaction: [
    "courseTitle",
    "employeeCode",
    "orgUnitName",
    "averageRating",
    "npsScore",
    "submittedAt",
  ],
};

const allowedFilterKeys: Record<ReportTab, readonly string[]> = {
  progress: [
    "mode",
    "orgUnitId",
    "courseId",
    "enrollmentType",
    "status",
    "search",
  ],
  assessments: ["orgUnitId", "courseId", "assessmentId", "status", "search"],
  units: ["orgUnitId", "search"],
  "repeat-views": ["orgUnitId", "courseId", "minViews", "search"],
  satisfaction: ["courseId"],
};

const INITIAL_FILTERS = {
  mode: "course",
  orgUnitId: "",
  courseId: "",
  assessmentId: "",
  enrollmentType: "",
  status: "",
  search: "",
  minViews: "2",
};

type FilterKey = keyof typeof INITIAL_FILTERS;

export function LearningReportsPanel({ data }: { data: OverviewSummary }) {
  const { t } = useLocale();
  const [tab, setTab] = useState<ReportTab>("progress");
  return (
    <section className="surface space-y-4 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{t.overviewLogs.reports}</h2>
      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="inline-flex h-auto w-max min-w-full justify-start sm:w-auto">
            {tabs.map((v) => (
              <TabsTrigger
                key={v}
                value={v}
                className="shrink-0 whitespace-nowrap"
              >
                {t.overviewLogs[v]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={tab} className="pt-2">
          <ReportContent key={tab} tab={tab} data={data} />
        </TabsContent>
      </Tabs>
    </section>
  );
}

function ReportContent({
  tab,
  data,
}: {
  tab: ReportTab;
  data: OverviewSummary;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.overviewLogs;

  const [draft, setDraft] = useState(INITIAL_FILTERS);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(10);
  const [desktopFiltersOpen, setDesktopFiltersOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  const allowedKeys = new Set(allowedFilterKeys[tab]);
  const cleanEntries = Object.entries(filters).filter(
    ([key, value]) => allowedKeys.has(key) && Boolean(value),
  );
  const params = new URLSearchParams([
    ...cleanEntries,
    ["page", String(page)],
    ["pageSize", String(pageSize)],
  ]);
  const endpoint = "/admin/overview/reports/" + tab;
  const resource = useAdminResource<LearningReport>(
    endpoint + "?" + params.toString(),
    { keepPreviousData: true },
  );
  const courses = useAdminResource<{ items: { id: string; title: string }[] }>(
    ["progress", "assessments", "repeat-views", "satisfaction"].includes(tab)
      ? "/admin/courses?paginated=true&pageSize=50"
      : null,
  );
  const assessments = useAdminResource<{
    items: { id: string; title: string }[];
  }>(tab === "assessments" ? "/admin/assessments?pageSize=100" : null);

  const updateDraft = (key: FilterKey, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }));

  const applyFilters = (next = draft) => {
    setPage(1);
    setFilters({ ...next });
    setMobileSheetOpen(false);
  };

  const resetFilters = () => {
    setDraft(INITIAL_FILTERS);
    setFilters(INITIAL_FILTERS);
    setPage(1);
    setMobileSheetOpen(false);
  };

  const clearSingleFilter = (key: FilterKey) => {
    const fallback = INITIAL_FILTERS[key];
    const nextDraft = { ...draft, [key]: fallback };
    const nextFilters = { ...filters, [key]: fallback };
    setDraft(nextDraft);
    setFilters(nextFilters);
    setPage(1);
  };

  const unitLabelMap = new Map(
    data.orgSnapshot.byUnit.map((u) => [
      u.unitId,
      resolveMultiLang(u.unitNameI18n, locale),
    ]),
  );
  const courseLabelMap = new Map(
    (courses.data?.items ?? []).map((c) => [c.id, c.title]),
  );
  const assessmentLabelMap = new Map(
    (assessments.data?.items ?? []).map((a) => [a.id, a.title]),
  );

  const secondaryFilterKeys: FilterKey[] = (
    [
      tab !== "satisfaction" ? "orgUnitId" : null,
      tab !== "units" && tab !== "satisfaction" ? "courseId" : null,
      tab === "assessments" ? "assessmentId" : null,
      tab === "progress" ? "enrollmentType" : null,
      ["progress", "assessments"].includes(tab) ? "status" : null,
      tab === "repeat-views" ? "minViews" : null,
    ] as (FilterKey | null)[]
  ).filter((k): k is FilterKey => k !== null);

  const activeSecondaryCount = secondaryFilterKeys.filter(
    (key) => filters[key] !== INITIAL_FILTERS[key],
  ).length;

  const activeChips: { key: FilterKey; label: string; value: string }[] = [];
  if (filters.orgUnitId && tab !== "satisfaction") {
    activeChips.push({
      key: "orgUnitId",
      label: d.orgUnitId,
      value: unitLabelMap.get(filters.orgUnitId) ?? filters.orgUnitId,
    });
  }
  if (filters.courseId && tab !== "units") {
    activeChips.push({
      key: "courseId",
      label: d.courseId,
      value: courseLabelMap.get(filters.courseId) ?? filters.courseId,
    });
  }
  if (filters.assessmentId && tab === "assessments") {
    activeChips.push({
      key: "assessmentId",
      label: d.assessmentId,
      value:
        assessmentLabelMap.get(filters.assessmentId) ?? filters.assessmentId,
    });
  }
  if (filters.enrollmentType && tab === "progress") {
    activeChips.push({
      key: "enrollmentType",
      label: d.enrollmentType,
      value: d[filters.enrollmentType as CopyKey] ?? filters.enrollmentType,
    });
  }
  if (filters.status && ["progress", "assessments"].includes(tab)) {
    activeChips.push({
      key: "status",
      label: d.status,
      value: d[filters.status as CopyKey] ?? filters.status,
    });
  }
  if (
    tab === "repeat-views" &&
    filters.minViews !== INITIAL_FILTERS.minViews
  ) {
    activeChips.push({
      key: "minViews",
      label: d.minViews,
      value: filters.minViews,
    });
  }
  if (filters.search && tab !== "satisfaction") {
    activeChips.push({
      key: "search",
      label: d.search,
      value: filters.search,
    });
  }

  function renderSelect(
    key: FilterKey,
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
              updateDraft(key, normalized);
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
    lookupResource: typeof courses,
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
              : updateDraft(key, e.target.value)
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
            onChange={(e) => updateDraft("minViews", e.target.value)}
          />
        </div>
      )}
    </>
  );

  const exportParams = new URLSearchParams(cleanEntries);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {tab !== "satisfaction" ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFilters({ ...filters, search: draft.search });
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
              onChange={(e) => updateDraft("search", e.target.value)}
            />
            {draft.search ? (
              <button
                type="button"
                aria-label={d.clear}
                onClick={() => clearSingleFilter("search")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            ) : null}
          </form>
        ) : (
          <div className="min-w-[14rem] flex-1 sm:max-w-xs">
            {renderLookup("courseId", courses, (val) => {
              const next = { ...draft, courseId: val };
              setDraft(next);
              setFilters(next);
              setPage(1);
            })}
          </div>
        )}

        {tab === "progress" ? (
          <SegmentedControl
            size="sm"
            surface="muted"
            ariaLabel={d.mode}
            value={filters.mode}
            onValueChange={(nextMode) => {
              const next = { ...draft, mode: nextMode };
              setDraft(next);
              setFilters(next);
              setPage(1);
            }}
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
              onClick={() => setDesktopFiltersOpen((prev) => !prev)}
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
              onClick={() => setMobileSheetOpen(true)}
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
            url={endpoint + "/export.csv?" + exportParams.toString()}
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
              <span className="max-w-36 truncate font-semibold">{chip.value}</span>
              <button
                type="button"
                aria-label={`${d.clear} ${chip.label}`}
                onClick={() => clearSingleFilter(chip.key)}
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
            onClick={resetFilters}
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
            applyFilters();
          }}
          className="hidden space-y-4 rounded-xl border bg-muted/35 p-4 md:block"
        >
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {secondaryFields}
          </div>
          <div className="flex items-center justify-end gap-2 border-t pt-3">
            <Button type="button" variant="outline" size="sm" onClick={resetFilters}>
              {d.clear}
            </Button>
            <Button type="submit" size="sm">
              {d.apply}
            </Button>
          </div>
        </form>
      ) : null}

      <Sheet open={mobileSheetOpen} onOpenChange={setMobileSheetOpen}>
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
              applyFilters();
            }}
            className="flex-1 space-y-4 overflow-y-auto px-4 py-4"
          >
            {secondaryFields}
          </form>
          <div className="flex items-center gap-2 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              variant="outline"
              onClick={resetFilters}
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

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={
          tab === "progress" && filters.mode !== "chapter"
            ? columns[tab].length - 1
            : columns[tab].length
        }
        error={resource.error}
        retry={resource.reload}
      >
        {resource.data && (
          <>
            {tab === "satisfaction" &&
            resource.data.privacy?.anonymousSuppressed ? (
              <p
                role="status"
                className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs font-medium text-foreground"
              >
                {d.satisfactionSuppressedBanner(
                  resource.data.privacy.minimumCohortSize,
                )}
              </p>
            ) : null}
            <dl className="grid gap-3 sm:grid-cols-3">
              {Object.entries(resource.data.summary).map(([key, value]) => (
                <Metric
                  key={key}
                  label={d[key as CopyKey]}
                  value={
                    value === null || value === undefined
                      ? d.suppressedValue
                      : Number(value).toLocaleString(intlTag, {
                          maximumFractionDigits: 2,
                        })
                  }
                />
              ))}
            </dl>
            {resource.data.items.length ? (
              <DataTable
                columns={
                  tab === "progress" && filters.mode !== "chapter"
                    ? columns[tab].filter((col) => col !== "chapterTitle")
                    : columns[tab]
                }
                rows={resource.data.items.map((r) => ({ ...r }))}
              />
            ) : (
              <div
                role="status"
                className="space-y-3 py-10 text-center text-muted-foreground"
              >
                <p>{tab === "satisfaction" ? d.noSurvey : d.noData}</p>
                {tab === "satisfaction" ? (
                  <Button asChild variant="outline">
                    <Link href="/admin/certificates">{d.createSurvey}</Link>
                  </Button>
                ) : null}
              </div>
            )}
            <EnterprisePagination
              pagination={resource.data.pagination}
              disabled={resource.loading || resource.isRefreshing}
              onPage={setPage}
              onSize={(n) => {
                setSize(n);
                setPage(1);
              }}
            />
          </>
        )}
      </EnterpriseState>
    </div>
  );
}
