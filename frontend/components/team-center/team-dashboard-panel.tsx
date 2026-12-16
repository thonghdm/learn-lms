"use client";
import { TableSkeleton } from "@/components/ui/loading";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchTeamFilters, fetchTeamUnits } from "@/lib/team-center";
import { useTeamActiveRefresh, useTeamResource } from "./use-team-resource";
import {
  TeamState,
  TeamKpis,
  TeamTabsList,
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
  scopeTotalEmployees,
}: {
  token: string;
  filters: TeamFilters;
  scopeTotalEmployees?: number;
}) {
  const { t, locale } = useLocale();
  const d = t.teamCenter;
  const [query, setQuery] = useState<TeamQuery>({});
  const search = useDebouncedValue(query.search || "");
  const effective = { ...query, search };
  const resource = useTeamResource(token, effective, fetchTeamUnits);
  useTeamActiveRefresh(
    resource.reload,
    resource.loading,
    Boolean(token),
    scopeTotalEmployees,
  );
  const s = resource.data?.summary;
  return (
    <div className="space-y-5">
      <TeamReportFilters
        filters={filters}
        query={query}
        onChange={setQuery}
        searchPlaceholder={d.searchEmployees}
      />
      <div className="flex justify-end">
        <TeamExport
          ready={resource.status === "success"}
          search={query.search}
          token={token}
          report="units"
          query={effective}
          locale={locale}
        />
      </div>
      <TeamState
        {...resource}
        skeleton={<TableSkeleton columns={8} />}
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
export function TeamDashboardPanel({
  token,
  scopeTotalEmployees,
}: {
  token: string;
  scopeTotalEmployees?: number;
}) {
  const { t } = useLocale();
  const d = t.teamCenter;
  const [report, setReport] = useState("units");
  const filters = useTeamResource(token, {}, loadTeamFilters);
  return (
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">{d.reports}</h2>
      <TeamState {...filters} retry={filters.reload}>
        {filters.data ? (
          <Tabs value={report} onValueChange={setReport} className="gap-5">
            <TeamTabsList
              label={d.reports}
              value={report}
              tabs={[
                { id: "units", label: d.units },
                { id: "repeat-views", label: d.repeatViews },
                { id: "satisfaction", label: d.satisfaction },
              ]}
            />
            <TabsContent value="units">
              <TeamUnitsTab
                token={token}
                filters={filters.data}
                scopeTotalEmployees={scopeTotalEmployees}
              />
            </TabsContent>
            <TabsContent value="repeat-views">
              <TeamRepeatViewsTab
                token={token}
                filters={filters.data}
                scopeTotalEmployees={scopeTotalEmployees}
              />
            </TabsContent>
            <TabsContent value="satisfaction">
              <TeamSatisfactionTab
                token={token}
                filters={filters.data}
                scopeTotalEmployees={scopeTotalEmployees}
              />
            </TabsContent>
          </Tabs>
        ) : null}
      </TeamState>
    </section>
  );
}
