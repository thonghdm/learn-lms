"use client";
import { useState } from "react";
import { useLocale } from "@/lib/i18n/use-locale";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { OverviewSummary } from "@/types/admin-overview-logs";
import { Bars } from "./OverviewPrimitives";
export function OrgAndActivitySection({ data }: { data: OverviewSummary }) {
  const { t, locale } = useLocale(),
    d = t.overviewLogs;
  const [period, setPeriod] = useState<"day" | "week" | "month">("day");
  const org = data.orgSnapshot;
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <article className="surface space-y-5 p-5">
        <h2 className="font-semibold">{d.org}</h2>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(org.totals) as (keyof typeof org.totals)[]).map((k) => (
            <Badge variant="outline" key={k}>
              {d[k]} · {org.totals[k]}
            </Badge>
          ))}
        </div>
        <h3 className="text-sm font-medium">{d.byRole}</h3>
        <Bars
          label={d.byRole}
          rows={org.byRole.map((r) => ({
            label: resolveMultiLang(r.roleNameI18n, locale),
            value: r.count,
          }))}
        />
        <h3 className="text-sm font-medium">{d.byUnit}</h3>
        <Bars
          label={d.byUnit}
          rows={org.byUnit.map((r) => ({
            label: resolveMultiLang(r.unitNameI18n, locale),
            value: r.count,
          }))}
        />
      </article>
      <article className="surface space-y-5 p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <h2 className="font-semibold">{d.activity}</h2>
          <div role="group" aria-label={d.period} className="flex gap-1">
            {(["day", "week", "month"] as const).map((v) => (
              <Button
                size="sm"
                variant={v === period ? "default" : "outline"}
                aria-pressed={v === period}
                key={v}
                onClick={() => setPeriod(v)}
              >
                {d[v]}
              </Button>
            ))}
          </div>
        </div>
        <Bars
          label={d.activity}
          rows={data.activeUsersChart[period].map((r) => ({
            label: r.label,
            value: r.count,
          }))}
        />
      </article>
    </section>
  );
}
