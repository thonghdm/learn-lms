import { getLocalizedApiError } from "@/lib/api-error";
import { InlineLoading } from "@/components/ui/loading";
import { cn } from "@/lib/utils";
import { BarChart3, CalendarClock, Download } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SelectField } from "@/components/ui/select-field";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { displayDate, panel } from "@/lib/organizations";
import type { ReadyOrganizationWorkspace } from "./useOrganizationWorkspace";

const reportStatusVariant: Record<string, BadgeProps["variant"]> = {
  completed: "success",
  "in-progress": "info",
  overdue: "destructive",
  cancelled: "secondary",
};
export function OrganizationReportsTab({
  t,
  data,
  filters,
  setFilters,
  query,
  reports,
  report,
  reportError,
  exportCsv,
  showError,
  org,
}: Pick<
  ReadyOrganizationWorkspace,
  | "t"
  | "data"
  | "filters"
  | "setFilters"
  | "query"
  | "reports"
  | "report"
  | "reportError"
  | "exportCsv"
  | "showError"
  | "org"
>) {
  const { intlTag } = useLocale();
  const copy = t.organizationWorkspaceDetail;
  const summaryLabels: Record<string, string> = copy.reportSummaryLabels;
  return (
    <div className="space-y-6">
      {report ? (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {Object.entries(report.summary).map(([key, value]) => (
            <div key={key} className="rounded-xl border bg-card p-4">
              <dt className="text-xs font-semibold text-foreground">
                {summaryLabels[key] ?? key}
              </dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      <section className={panel} aria-labelledby="report-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="report-heading" className="text-lg font-semibold">
          {copy.employeeProgress}
        </h2>
        <ButtonLoading
          loading={exportCsv.pending}
          loadingText={t.common.loading.exporting}
          variant="outline"
          onClick={() => void exportCsv.run().catch(showError)}
        >
          <Download aria-hidden="true" />
          {copy.exportCsv}
        </ButtonLoading>
      </div>

      <fieldset>
        <legend className="sr-only">{copy.filterReport}</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              key: "userId",
              label: copy.employee,
              values: data.members.map((m) => ({
                id: m.userId,
                name: m.user.username,
              })),
            },
            {
              key: "departmentId",
              label: copy.department,
              values: data.departments,
            },
            { key: "teamId", label: copy.team, values: data.teams },
            {
              key: "courseId",
              label: copy.course,
              values: data.courses.map((c) => ({
                id: c.id,
                name: c.title,
              })),
            },
            {
              key: "status",
              label: copy.status,
              values: [
                { id: "in-progress", name: copy.inProgress },
                { id: "completed", name: copy.completed },
                { id: "overdue", name: copy.overdue },
                { id: "cancelled", name: copy.cancelled },
              ],
            },
          ].map((filter) => (
            <SelectField
              key={filter.key}
              label={filter.label}
              value={filters[filter.key] || ""}
              onValueChange={(value) =>
                setFilters({ ...filters, [filter.key]: value })
              }
              options={[
                { value: "", label: copy.all },
                ...filter.values.map((value) => ({
                  value: value.id,
                  label: value.name,
                })),
              ]}
            />
          ))}
        </div>
      </fieldset>

      {reportError ? (
        <ErrorState
          message={getLocalizedApiError(reportError, t)}
          onRetry={reports.reload}
          retrying={reports.isRefreshing}
        />
      ) : null}
      <InlineLoading active={reports.isRefreshing} />
      <div
        aria-busy={reports.isRefreshing || undefined}
        className={cn("space-y-4", reports.isRefreshing && "opacity-80")}
      >
        {report ? (
          <>
            {report.rows.length === 0 ? (
              <EmptyState
                size="sm"
                icon={BarChart3}
                title={copy.noReportMatches}
                description={copy.clearFiltersHint}
                action={
                  query ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setFilters({})}
                    >
                      {copy.clearFilters}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">
                    {copy.reportCaption(report.rows.length)}
                  </caption>
                  <thead className="border-y bg-muted/40 text-muted-foreground">
                    <tr>
                      {[
                        copy.employee,
                        copy.courseCycle,
                        copy.progress,
                        copy.quiz,
                        copy.status,
                        copy.certification,
                        copy.deadline,
                      ].map((label) => (
                        <th
                          key={label}
                          scope="col"
                          className="whitespace-nowrap px-4 py-2.5 font-semibold first:pl-5 sm:first:pl-6"
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {report.rows.map((row) => (
                      <tr key={row.assignmentId} className="align-top">
                        <td className="px-4 py-3 pl-5 sm:pl-6">
                          <p className="font-medium">{row.employee}</p>
                          <p className="text-muted-foreground">
                            {row.department}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <p>{row.course}</p>
                          <p className="text-muted-foreground">
                            {copy.cycleLabel(row.cycle)}
                          </p>
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {row.progress}%
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          {row.quizScore === null
                            ? "—"
                            : `${Math.round(row.quizScore)}%`}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            dot
                            variant={
                              reportStatusVariant[row.status] ?? "secondary"
                            }
                            className="capitalize"
                          >
                            {row.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <p>{row.certification}</p>
                          <p className="text-muted-foreground">
                            {displayDate(row.expiresAt, org.timezone, intlTag)}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                              row.status === "overdue"
                                ? "bg-destructive-soft text-destructive"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
                            <span>{displayDate(row.dueAt, org.timezone, intlTag)}</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : reports.isInitialLoading ? (
          <LoadingRegion label={t.common.loading.section} className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </LoadingRegion>
        ) : null}
      </div>
    </section>
    </div>
  );
}
