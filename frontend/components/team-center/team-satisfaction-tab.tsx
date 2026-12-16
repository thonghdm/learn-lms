"use client";
import { BUSINESS_TIMEZONE } from "@/lib/business-timezone";
import { TableSkeleton } from "@/components/ui/loading";
import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import {
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchTeamSatisfaction } from "@/lib/team-center";
import type { TeamFilters, TeamQuery } from "@/types/team-center";
import { useTeamActiveRefresh, useTeamResource } from "./use-team-resource";
import {
  TeamTable,
  TeamState,
  TeamReportFilters,
  TeamExport,
  TeamPagination,
  TeamKpis,
} from "./team-shared";

export function TeamSatisfactionTab({
  token,
  filters,
  scopeTotalEmployees,
}: {
  token: string;
  filters: TeamFilters;
  scopeTotalEmployees?: number;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.teamCenter;
  const [query, setQuery] = useState<TeamQuery>({ page: 1, pageSize: 10 });
  const search = useDebouncedValue(query.search || "");
  const effective = { ...query, search };
  const resource = useTeamResource(token, effective, fetchTeamSatisfaction);
  useTeamActiveRefresh(
    resource.reload,
    resource.loading,
    Boolean(token),
    scopeTotalEmployees,
  );
  const s = resource.data?.summary;
  return (
    <div className="space-y-5">
      <TeamReportFilters filters={filters} query={query} onChange={setQuery} />
      <div className="flex justify-end">
        <TeamExport
          ready={resource.status === "success"}
          search={query.search}
          token={token}
          report="satisfaction"
          query={effective}
          locale={locale}
        />
      </div>
      <TeamState
        {...resource}
        skeleton={<TableSkeleton columns={7} />}
        retry={resource.reload}
      >
        {resource.data?.privacy?.anonymousSuppressed ? (
          <div
            role="status"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs font-medium text-foreground"
          >
            <ShieldAlert
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-warning"
            />
            <span>
              {d.satisfactionSuppressedBanner(
                resource.data.privacy.minimumCohortSize,
              )}
            </span>
          </div>
        ) : null}
        {s ? (
          <TeamKpis
            items={[
              {
                label: d.averageRating,
                value:
                  s.averageRating === null
                    ? d.suppressedValue
                    : s.averageRating,
              },
              {
                label: d.npsScore,
                value: s.npsScore === null ? d.suppressedValue : s.npsScore,
              },
              {
                label: d.totalResponses,
                value:
                  s.totalResponses === null
                    ? d.suppressedValue
                    : s.totalResponses,
              },
            ]}
          />
        ) : null}
        <TeamState
          loading={false}
          empty={!resource.isRefreshing && resource.data?.items.length === 0}
          retry={resource.reload}
        >
          <TeamTable>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {[
                  d.employee,
                  d.employeeCode,
                  d.unit,
                  d.course,
                  d.rating,
                  d.comment,
                  d.submittedAt,
                ].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resource.data?.items.map((item, index) => (
                <TableRow
                  className="interactive-row hover:bg-surface-hover"
                  key={item.id ?? `anon-sat-${index}`}
                >
                  <TableCell>
                    {item.anonymous ? d.anonymous : item.username || d.unknown}
                  </TableCell>
                  <TableCell>
                    {item.anonymous
                      ? d.unknown
                      : item.employeeCode || d.unknown}
                  </TableCell>
                  <TableCell>
                    {resolveMultiLang(item.orgUnitName, locale) || d.unknown}
                  </TableCell>
                  <TableCell>{item.courseTitle}</TableCell>
                  <TableCell>{item.rating ?? d.unknown}</TableCell>
                  <TableCell className="max-w-sm whitespace-normal">
                    {item.comment || d.unknown}
                  </TableCell>
                  <TableCell>
                    {item.submittedAt
                      ? new Intl.DateTimeFormat(intlTag, {
                          timeZone: BUSINESS_TIMEZONE,
                          dateStyle: "medium",
                        }).format(new Date(item.submittedAt))
                      : d.timestampHidden}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </TeamTable>
        </TeamState>
      </TeamState>
      {resource.data ? (
        <TeamPagination
          disabled={resource.loading || resource.isRefreshing}
          pagination={resource.data.pagination}
          onPage={(page) => setQuery((q) => ({ ...q, page }))}
          onSize={(pageSize) => setQuery((q) => ({ ...q, page: 1, pageSize }))}
        />
      ) : null}
    </div>
  );
}
