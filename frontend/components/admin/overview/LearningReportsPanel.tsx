"use client";

import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import type {
  LearningReport,
  OverviewSummary,
  ReportTab,
} from "@/types/admin-overview-logs";
import type { CopyKey } from "./OverviewPrimitives";
import { ReportFilterBar } from "./ReportFilterBar";
import { ReportResultsTable } from "./ReportResultsTable";
import {
  projectReportFilters,
  type ReportFilterKey,
  type ReportFilterValues,
} from "./report-filter-chips";

const tabs: ReportTab[] = [
  "progress",
  "assessments",
  "units",
  "repeat-views",
  "satisfaction",
];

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

const INITIAL_FILTERS: ReportFilterValues = {
  mode: "course",
  orgUnitId: "",
  courseId: "",
  assessmentId: "",
  enrollmentType: "",
  status: "",
  search: "",
  minViews: "2",
};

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
  const { t, locale } = useLocale();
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

  const updateDraft = (key: ReportFilterKey, value: string) =>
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

  const clearSingleFilter = (key: ReportFilterKey) => {
    const fallback = INITIAL_FILTERS[key];
    setDraft((prev) => ({ ...prev, [key]: fallback }));
    setFilters((prev) => ({ ...prev, [key]: fallback }));
    setPage(1);
  };

  const handleDirectFilterChange = (key: ReportFilterKey, value: string) => {
    const next = { ...draft, [key]: value };
    setDraft(next);
    setFilters(next);
    setPage(1);
  };

  const { activeSecondaryCount, activeChips } = projectReportFilters({
    tab,
    filters,
    defaults: INITIAL_FILTERS,
    labels: {
      orgUnitId: d.orgUnitId,
      courseId: d.courseId,
      assessmentId: d.assessmentId,
      enrollmentType: d.enrollmentType,
      status: d.status,
      minViews: d.minViews,
      search: d.search,
    },
    units: data.orgSnapshot.byUnit.map((u) => ({
      id: u.unitId,
      label: resolveMultiLang(u.unitNameI18n, locale),
    })),
    courses: (courses.data?.items ?? []).map((c) => ({
      id: c.id,
      label: c.title,
    })),
    assessments: (assessments.data?.items ?? []).map((a) => ({
      id: a.id,
      label: a.title,
    })),
    resolveEnumLabel: (rawValue) => d[rawValue as CopyKey] ?? rawValue,
  });

  const exportParams = new URLSearchParams(cleanEntries);

  return (
    <div className="space-y-4">
      <ReportFilterBar
        tab={tab}
        data={data}
        draft={draft}
        filters={filters}
        courses={courses}
        assessments={assessments}
        activeSecondaryCount={activeSecondaryCount}
        activeChips={activeChips}
        desktopFiltersOpen={desktopFiltersOpen}
        mobileSheetOpen={mobileSheetOpen}
        exportUrl={endpoint + "/export.csv?" + exportParams.toString()}
        onToggleDesktopFilters={() => setDesktopFiltersOpen((prev) => !prev)}
        onMobileSheetOpenChange={setMobileSheetOpen}
        onUpdateDraft={updateDraft}
        onApplyFilters={applyFilters}
        onResetFilters={resetFilters}
        onClearSingleFilter={clearSingleFilter}
        onDirectFilterChange={handleDirectFilterChange}
      />

      <ReportResultsTable
        tab={tab}
        mode={filters.mode}
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        error={resource.error}
        data={resource.data}
        onRetry={resource.reload}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setSize(n);
          setPage(1);
        }}
      />
    </div>
  );
}
