"use client";
import { TableSkeleton } from "@/components/ui/loading";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchTeamFilters, fetchTeamUnits } from "@/lib/team-center";
import { useTeamResource } from "./use-team-resource";
import {
  TeamState,
  TeamKpis,
  TeamReportFilters,
  TeamExport,
} from "./team-shared";
import { TeamUnitTreeTable } from "./team-unit-tree-table";
import { TeamRepeatViewsTab } from "./team-repeat-views-tab";
import { TeamSatisfactionTab } from "./team-satisfaction-tab";
import type { TeamFilters, TeamQuery } from "@/types/team-center";

const loadTeamFilters = (
  token: string,
  _query: TeamQuery,
  signal: AbortSignal,
) => fetchTeamFilters(token, signal);

function TeamUnitsTab({
  token,
  filters,
}: {
  token: string;
  filters: TeamFilters;
}) {
  const { t, locale } = useLocale();
  const d = t.teamCenter;
  const [query, setQuery] = useState<TeamQuery>({});
  const search = useDebouncedValue(query.search || "");
  const effective = { ...query, search };
  const resource = useTeamResource(token, effective, fetchTeamUnits);
  const s = resource.data?.summary;
  return (
    <div className="space-y-5">
      <TeamReportFilters filters={filters} query={query} onChange={setQuery} />
      <div className="flex justify-end">
        <TeamExport
          token={token}
          report="units"
          query={effective}
          locale={locale}
        />
      </div>
      <TeamState
        {...resource}
        skeleton={<TableSkeleton columns={6} />}
        retry={resource.reload}
      >
        {s ? (
          <TeamKpis
            items={[
              {
                label: d.completionRate,
                value: (
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="size-5 text-success" aria-hidden />
                    {s.completionRate}%
                  </span>
                ),
              },
              {
                label: d.distinctEmployees,
                value: s.distinctEmployees,
                hint: d.distinctHint,
              },
              { label: d.totalEnrollments, value: s.totalEnrollments },
              { label: d.completedEnrollments, value: s.completedEnrollments },
              { label: d.overdueEnrollments, value: s.overdueEnrollments },
              { label: d.averageProgress, value: `${s.averageProgress}%` },
            ]}
          />
        ) : null}
        <TeamState
          loading={false}
          empty={!resource.isRefreshing && !resource.data?.tree.length}
          retry={resource.reload}
        >
          <TeamUnitTreeTable tree={resource.data?.tree ?? []} />
        </TeamState>
      </TeamState>
    </div>
  );
}
export function TeamDashboardPanel({ token }: { token: string }) {
  const { t } = useLocale();
  const d = t.teamCenter;
  const filters = useTeamResource(token, {}, loadTeamFilters);
  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold">{d.reports}</h2>
      <TeamState {...filters} retry={filters.reload}>
        {filters.data ? (
          <Tabs defaultValue="units" className="gap-5">
            <TabsList
              className="h-auto w-full flex-wrap justify-start"
              aria-label={d.reports}
            >
              <TabsTrigger value="units" className="min-h-10">
                {d.units}
              </TabsTrigger>
              <TabsTrigger value="repeat-views" className="min-h-10">
                {d.repeatViews}
              </TabsTrigger>
              <TabsTrigger value="satisfaction" className="min-h-10">
                {d.satisfaction}
              </TabsTrigger>
            </TabsList>
            <TabsContent value="units">
              <TeamUnitsTab token={token} filters={filters.data} />
            </TabsContent>
            <TabsContent value="repeat-views">
              <TeamRepeatViewsTab token={token} filters={filters.data} />
            </TabsContent>
            <TabsContent value="satisfaction">
              <TeamSatisfactionTab token={token} filters={filters.data} />
            </TabsContent>
          </Tabs>
        ) : null}
      </TeamState>
    </section>
  );
}
