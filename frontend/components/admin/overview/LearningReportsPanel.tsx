"use client";
import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SectionLoading } from "@/components/ui/loading";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import Link from "next/link";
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
export function LearningReportsPanel({ data }: { data: OverviewSummary }) {
  const { t } = useLocale();
  const [tab, setTab] = useState<ReportTab>("progress");
  return (
    <section className="surface space-y-5 p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{t.overviewLogs.reports}</h2>
      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          {tabs.map((v) => (
            <TabsTrigger key={v} value={v}>
              {t.overviewLogs[v]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={tab}>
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
  const { t, locale, intlTag } = useLocale(),
    d = t.overviewLogs;
  const initial = {
    mode: "course",
    orgUnitId: "",
    courseId: "",
    assessmentId: "",
    enrollmentType: "",
    status: "",
    search: "",
    minViews: "2",
  };
  const [draft, setDraft] = useState(initial),
    [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1),
    [pageSize, setSize] = useState(10);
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
  const update = (key: keyof typeof draft, value: string) =>
    setDraft((old) => ({ ...old, [key]: value }));
  function select(
    key: keyof typeof draft,
    label: CopyKey,
    options: { value: string; label: string }[],
  ) {
    return (
      <div className="space-y-2">
        <Label htmlFor={"report-" + key}>{d[label]}</Label>
        <EnterpriseSelect
          id={"report-" + key}
          aria-label={d[label]}
          value={draft[key] || "ALL"}
          onValueChange={(v) => update(key, v === "ALL" ? "" : v)}
          options={
            key === "mode"
              ? options
              : [{ value: "ALL", label: d.all }, ...options]
          }
        />
      </div>
    );
  }
  function lookup(
    key: "courseId" | "assessmentId",
    lookupResource: typeof courses,
  ) {
    if (lookupResource.loading)
      return <SectionLoading variant="form" count={1} />;
    const items = lookupResource.data?.items;
    return items ? (
      select(
        key,
        key,
        items.map((i) => ({ value: i.id, label: i.title })),
      )
    ) : (
      <div className="space-y-2">
        <Label htmlFor={"report-" + key}>{d[key]}</Label>
        <Input
          id={"report-" + key}
          value={draft[key]}
          onChange={(e) => update(key, e.target.value)}
        />
      </div>
    );
  }
  const exportParams = new URLSearchParams(cleanEntries);
  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setFilters({ ...draft });
        }}
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {tab === "progress" &&
          select(
            "mode",
            "mode",
            ["course", "chapter"].map((v) => ({
              value: v,
              label: d[v as "course" | "chapter"],
            })),
          )}
        {tab !== "satisfaction" &&
          select(
            "orgUnitId",
            "orgUnitId",
            data.orgSnapshot.byUnit.map((u) => ({
              value: u.unitId,
              label: resolveMultiLang(u.unitNameI18n, locale),
            })),
          )}
        {tab !== "units" && lookup("courseId", courses)}
        {tab === "assessments" && lookup("assessmentId", assessments)}
        {tab === "progress" &&
          select(
            "enrollmentType",
            "enrollmentType",
            ["PUBLIC", "ASSIGNED_ONLY", "APPROVAL_REQUIRED"].map((v) => ({
              value: v,
              label: d[v as CopyKey],
            })),
          )}
        {["progress", "assessments"].includes(tab) &&
          select(
            "status",
            "status",
            (tab === "progress"
              ? ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"]
              : ["PASSED", "FAILED"]
            ).map((v) => ({ value: v, label: d[v as CopyKey] })),
          )}
        {tab === "repeat-views" && (
          <div className="space-y-2">
            <Label htmlFor="report-minViews">{d.minViews}</Label>
            <Input
              id="report-minViews"
              type="number"
              min={1}
              max={2147483647}
              required
              value={draft.minViews}
              onChange={(e) => update("minViews", e.target.value)}
            />
          </div>
        )}
        {tab !== "satisfaction" && (
          <div className="space-y-2">
            <Label htmlFor="report-search">{d.search}</Label>
            <Input
              id="report-search"
              value={draft.search}
              onChange={(e) => update("search", e.target.value)}
            />
          </div>
        )}
        <div className="flex flex-wrap items-end gap-2 sm:col-span-2 lg:col-span-4">
          <div className="flex gap-2">
            <Button type="submit">{d.apply}</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDraft(initial);
                setFilters(initial);
                setPage(1);
              }}
            >
              {d.clear}
            </Button>
          </div>
          <div className="ml-auto">
            <ExportButton
              url={endpoint + "/export.csv?" + exportParams.toString()}
              filename={`${tab}-report.csv`}
            />
          </div>
        </div>
      </form>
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
