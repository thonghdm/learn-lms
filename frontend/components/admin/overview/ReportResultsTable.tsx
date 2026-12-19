"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LearningReport, ReportTab } from "@/types/admin-overview-logs";
import { DataTable, Metric, type CopyKey } from "./OverviewPrimitives";

export const REPORT_COLUMNS: Record<ReportTab, CopyKey[]> = {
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

export function getVisibleReportColumns(tab: ReportTab, mode: string): CopyKey[] {
  if (tab === "progress" && mode !== "chapter") {
    return REPORT_COLUMNS[tab].filter((col) => col !== "chapterTitle");
  }
  return REPORT_COLUMNS[tab];
}

export function ReportResultsTable({
  tab,
  mode,
  loading,
  isRefreshing,
  error,
  data,
  onRetry,
  onPageChange,
  onPageSizeChange,
}: {
  tab: ReportTab;
  mode: string;
  loading: boolean;
  isRefreshing: boolean;
  error: unknown;
  data?: LearningReport | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const { t, intlTag } = useLocale();
  const d = t.overviewLogs;
  const visibleColumns = getVisibleReportColumns(tab, mode);

  return (
    <EnterpriseState
      loading={loading}
      isRefreshing={isRefreshing}
      columns={visibleColumns.length}
      error={error}
      retry={onRetry}
    >
      {data && (
        <>
          {tab === "satisfaction" && data.privacy?.anonymousSuppressed ? (
            <p
              role="status"
              className="rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs font-medium text-foreground"
            >
              {d.satisfactionSuppressedBanner(data.privacy.minimumCohortSize)}
            </p>
          ) : null}
          <dl className="grid gap-3 sm:grid-cols-3">
            {Object.entries(data.summary).map(([key, value]) => (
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
          {data.items.length ? (
            <DataTable
              columns={visibleColumns}
              rows={data.items.map((r) => ({ ...r }))}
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
            pagination={data.pagination}
            disabled={loading || isRefreshing}
            onPage={onPageChange}
            onSize={onPageSizeChange}
          />
        </>
      )}
    </EnterpriseState>
  );
}
