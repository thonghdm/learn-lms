"use client";

import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OverviewSummary } from "@/types/admin-overview-logs";

type ActivityPeriod = "day" | "week" | "month";

export function OrgAndActivitySection({ data }: { data: OverviewSummary }) {
  const { t, locale, intlTag } = useLocale();
  const d = t.overviewLogs;
  const [period, setPeriod] = useState<ActivityPeriod>("day");
  const rows = data.activeUsersChart[period];
  const max = Math.max(1, ...rows.map((row) => row.count));
  const highest = Math.max(...rows.map((row) => row.count));

  return (
    <section className="grid gap-4 lg:grid-cols-12">
      <article className="surface min-w-0 space-y-5 p-5 lg:col-span-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">{d.activity}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{d.trend}</p>
          </div>
          <div aria-label={d.period} className="flex gap-1" role="group">
            {(["day", "week", "month"] as const).map((value) => (
              <Button
                key={value}
                aria-pressed={value === period}
                onClick={() => setPeriod(value)}
                size="sm"
                variant={value === period ? "default" : "outline"}
              >
                {d[value]}
              </Button>
            ))}
          </div>
        </div>
        <div
          aria-label={d.activity}
          className="grid h-52 items-end gap-1.5 sm:gap-3"
          role="group"
          style={{
            gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`,
          }}
        >
          {rows.map((row, index) => {
            const label = formatBucket(row.label, period, intlTag);
            const tooltip = d.activityTooltip(d[period], label, row.count);
            const isToday = period === "day" && index === rows.length - 1;
            const isHighest = row.count === highest && row.count > 0;
            const barTone = isToday
              ? "bg-emerald-500"
              : isHighest
                ? "bg-sky-600 dark:bg-sky-400"
                : "bg-sky-500/45 dark:bg-sky-400/40";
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
                <div className="flex h-[78%] w-full flex-col items-center justify-end gap-1 rounded-t-md bg-muted/40">
                  {row.count > 0 ? (
                    <span className="text-[11px] font-semibold tabular-nums text-foreground">
                      {row.count.toLocaleString(intlTag)}
                    </span>
                  ) : null}
                  <div
                    className={`w-full rounded-t-md transition-all ${barTone}`}
                    style={{
                      height: `${row.count ? Math.max(8, (row.count / max) * 85) : 0}%`,
                    }}
                  />
                </div>
                <span className="w-full truncate text-center text-[10px] text-muted-foreground sm:text-xs">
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
            <div className="grid grid-cols-2 gap-3">
              <DistributionBars
                label={d.byRole}
                rows={data.orgSnapshot.byRole.map((row) => ({
                  id: row.roleId,
                  label: resolveMultiLang(row.roleNameI18n, locale),
                  count: row.count,
                }))}
                color="bg-violet-500"
              />
              <DistributionBars
                label={d.byUnit}
                rows={data.orgSnapshot.byUnit.map((row) => ({
                  id: row.unitId,
                  label: resolveMultiLang(row.unitNameI18n, locale),
                  count: row.count,
                }))}
                color="bg-sky-500"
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
              ).map((key) => (
                <div
                  className="rounded-full bg-muted px-2.5 py-1 text-xs"
                  key={key}
                >
                  <dt className="sr-only">{d[key]}</dt>
                  <dd>
                    {d[key]}{" "}
                    <span className="font-semibold tabular-nums">
                      {data.orgSnapshot.totals[key]}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </TabsContent>
          <TabsContent value="top-units" className="space-y-4 pt-3">
            <p className="text-sm text-muted-foreground">
              {d.unitCompletionHint}
            </p>
            {data.trainingKpis.topUnits.length ? (
              <ol className="space-y-4">
                {data.trainingKpis.topUnits.map((unit, index) => {
                  const tone =
                    unit.completionRate >= 80
                      ? "bg-emerald-500"
                      : unit.completionRate >= 40
                        ? "bg-sky-500"
                        : "bg-amber-500";
                  return (
                    <li className="space-y-2" key={unit.id}>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tabular-nums">
                            {d.rank(index + 1)}
                          </span>
                          <span className="truncate text-sm font-medium">
                            {resolveMultiLang(unit.nameI18n, locale)}
                          </span>
                        </div>
                        <span className="shrink-0 text-sm font-semibold tabular-nums">
                          {unit.completionRate}%
                        </span>
                      </div>
                      <div
                        aria-label={d.completionRate}
                        aria-valuemax={100}
                        aria-valuemin={0}
                        aria-valuenow={unit.completionRate}
                        className="h-2 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                      >
                        <div
                          className={`h-full rounded-full ${tone}`}
                          style={{
                            width: `${Math.min(100, Math.max(0, unit.completionRate))}%`,
                          }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {unit.memberCount.toLocaleString(intlTag)}{" "}
                        {d.memberCount}
                      </p>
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
  const { intlTag } = useLocale();
  const [expanded, setExpanded] = useState(false);
  const sorted = [...rows].sort((a, b) => b.count - a.count);
  const visible = expanded ? sorted : sorted.slice(0, 6);
  const hiddenCount = sorted.length - visible.length;
  const max = Math.max(1, ...sorted.map((row) => row.count));
  return (
    <section aria-label={label} className="min-w-0 space-y-2.5">
      <h3 className="text-sm font-medium">{label}</h3>
      {visible.length ? (
        <div className="space-y-2.5">
          {visible.map((row) => (
            <div className="space-y-1" key={row.id}>
              <div className="flex justify-between gap-2 text-xs">
                <span className="truncate" title={row.label}>
                  {row.label}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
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
              {expanded ? "−" : `+${hiddenCount}`}
            </button>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">0</p>
      )}
    </section>
  );
}

function formatBucket(value: string, period: ActivityPeriod, locale: string) {
  const date = new Date(`${value}T12:00:00`);
  return new Intl.DateTimeFormat(locale, {
    ...(period === "month"
      ? { month: "short", year: "2-digit" }
      : { month: "numeric", day: "numeric" }),
  }).format(date);
}
