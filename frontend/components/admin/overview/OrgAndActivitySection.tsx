"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import { formatBusinessBucket } from "@/lib/business-timezone";
import type { OverviewSummary } from "@/types/admin-overview-logs";

type ActivityPeriod = "day" | "week" | "month";

export function OrgAndActivitySection({ data }: { data: OverviewSummary }) {
  const { t, locale, intlTag } = useLocale();
  const d = t.overviewLogs;
  const [period, setPeriod] = useState<ActivityPeriod>("week");
  const rows = data.activeUsersChart[period];
  const max = Math.max(1, ...rows.map((row) => row.count));
  const highest = Math.max(...rows.map((row) => row.count));

  return (
    <section className="grid gap-4 lg:grid-cols-12">
      <article className="surface min-w-0 space-y-5 p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-foreground">{d.activity}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {d.trendPeriod(period, rows.length)}
            </p>
          </div>
          <SegmentedControl
            size="sm"
            surface="muted"
            ariaLabel={d.period}
            value={period}
            onValueChange={(next) => setPeriod(next as ActivityPeriod)}
            options={(["day", "week", "month"] as const).map((value) => ({
              value,
              label: d[value],
            }))}
          />
        </div>
        <p className="text-sm text-muted-foreground">{d.activityCoverage}</p>
        <div
          aria-label={d.activity}
          className="grid h-52 items-end gap-2 sm:gap-3"
          role="group"
          style={{
            gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`,
          }}
        >
          {rows.map((row, index) => {
            const label = formatBucket(row.label, period, intlTag);
            const tooltip = d.activityTooltip(d[period], label, row.count);
            const isCurrent = index === rows.length - 1;
            const isHighest = row.count === highest && row.count > 0;
            const barTone =
              period === "day" && isCurrent
                ? "bg-success"
                : isHighest
                  ? "bg-primary"
                  : "bg-primary/45";
            return (
              <div
                key={row.label}
                aria-label={tooltip}
                className="group relative flex h-full min-w-0 flex-col items-center justify-end gap-2"
                tabIndex={0}
                title={tooltip}
              >
                <span className="pointer-events-none absolute bottom-full z-10 mb-2 max-w-48 rounded-md bg-popover px-2.5 py-1.5 text-center text-xs text-popover-foreground opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  {tooltip}
                </span>
                <div className="flex h-[78%] w-full flex-col items-center justify-end gap-1 border-b border-border/70">
                  {row.count > 0 ? (
                    <>
                      <span className="text-[11px] font-semibold tabular-nums text-foreground">
                        {row.count.toLocaleString(intlTag)}
                      </span>
                      <div
                        className={`w-full max-w-12 rounded-t-md transition-[height] ${barTone}`}
                        style={{
                          height: `${Math.max(10, (row.count / max) * 84)}%`,
                        }}
                      />
                    </>
                  ) : (
                    <div className="h-1 w-full max-w-12 rounded-t-sm bg-muted" />
                  )}
                </div>
                <span className="w-full truncate text-center text-[11px] text-muted-foreground">
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </article>

      <article className="surface min-w-0 space-y-4 p-5 lg:col-span-5">
        <Tabs defaultValue="distribution">
          <TabsList
            aria-label={d.organizationBreakdown}
            className="grid h-auto w-full grid-cols-2"
          >
            <TabsTrigger value="distribution">{d.roleAndUnit}</TabsTrigger>
            <TabsTrigger value="top-units">{d.topUnits}</TabsTrigger>
          </TabsList>
          <TabsContent value="distribution" className="space-y-4 pt-3">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
              <DistributionBars
                label={d.byRole}
                rows={data.orgSnapshot.byRole.map((row) => ({
                  id: row.roleId,
                  label: resolveMultiLang(row.roleNameI18n, locale),
                  count: row.count,
                }))}
                color="bg-primary"
              />
              <DistributionBars
                label={d.byUnit}
                rows={data.orgSnapshot.byUnit.map((row) => ({
                  id: row.unitId,
                  label: resolveMultiLang(row.unitNameI18n, locale),
                  count: row.count,
                }))}
                color="bg-info"
              />
            </div>
            <dl className="flex flex-wrap gap-2 border-t pt-3">
              {(
                [
                  "totalUsers",
                  "units",
                  "roles",
                  "activeUsers",
                  "suspendedUsers",
                ] as const
              ).map((key) => {
                const count = data.orgSnapshot.totals[key];
                const tone =
                  key === "activeUsers" && count > 0
                    ? "bg-success-soft text-success"
                    : key === "suspendedUsers" && count > 0
                      ? "bg-destructive-soft text-destructive"
                      : "bg-muted text-foreground";
                return (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${tone}`}
                    key={key}
                  >
                    <dt className="opacity-85">{d[key]}</dt>
                    <dd className="font-semibold tabular-nums">{count}</dd>
                  </div>
                );
              })}
            </dl>
          </TabsContent>
          <TabsContent value="top-units" className="space-y-3 pt-3">
            <p className="text-xs text-muted-foreground">
              {d.unitCompletionHint}
            </p>
            {data.trainingKpis.topUnits.length ? (
              <ol className="divide-y">
                {data.trainingKpis.topUnits.map((unit, index) => {
                  const tone =
                    unit.completionRate >= 80
                      ? "bg-success"
                      : unit.completionRate >= 40
                        ? "bg-primary"
                        : "bg-info";
                  const rankTone =
                    index === 0
                      ? "bg-accent text-accent-foreground"
                      : "bg-muted text-foreground";
                  return (
                    <li className="space-y-1.5 py-2.5 first:pt-0 last:pb-0" key={unit.id}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold tabular-nums ${rankTone}`}>
                            {d.rank(index + 1)}
                          </span>
                          <span className="truncate text-sm font-medium text-foreground">
                            {resolveMultiLang(unit.nameI18n, locale)}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-baseline gap-2">
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {unit.memberCount.toLocaleString(intlTag)} {d.memberCount}
                          </span>
                          <span className="w-11 text-right text-xs font-semibold tabular-nums text-foreground">
                            {unit.completionRate}%
                          </span>
                        </div>
                      </div>
                      <div
                        aria-label={d.completionRate}
                        aria-valuemax={100}
                        aria-valuemin={0}
                        aria-valuenow={unit.completionRate}
                        className="h-1.5 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                      >
                        <div
                          className={`h-full rounded-full ${tone}`}
                          style={{
                            width: `${Math.min(100, Math.max(0, unit.completionRate))}%`,
                          }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {d.noData}
              </p>
            )}
          </TabsContent>
        </Tabs>
      </article>
    </section>
  );
}

function DistributionBars({
  label,
  rows,
  color,
}: {
  label: string;
  rows: { id: string; label: string; count: number }[];
  color: string;
}) {
  const { t, intlTag } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  const visible = expanded ? sorted : sorted.slice(0, 6);
  const hiddenCount = sorted.length - visible.length;
  const max = Math.max(1, ...sorted.map((row) => row.count));
  return (
    <section aria-label={label} className="min-w-0 space-y-2.5">
      <h3 className="text-xs font-semibold text-foreground">{label}</h3>
      {visible.length ? (
        <div className="space-y-2">
          {visible.map((row) => (
            <div className="space-y-1" key={row.id}>
              <div className="flex justify-between gap-2 text-xs">
                <span className="truncate text-foreground" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-foreground">
                  {row.count.toLocaleString(intlTag)}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${color}`}
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </div>
            </div>
          ))}
          {sorted.length > 6 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="text-xs font-medium text-primary hover:underline"
            >
              {expanded ? t.overviewLogs.collapse : `+${hiddenCount}`}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function formatBucket(label: string, period: ActivityPeriod, intlTag: string) {
  return formatBusinessBucket(label, period, intlTag);
}
