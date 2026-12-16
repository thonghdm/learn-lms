"use client";
import { TableSkeleton } from "@/components/ui/loading";
import { useState } from "react";
import {
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchTeamRepeatViews } from "@/lib/team-center";
import type { TeamFilters, TeamQuery } from "@/types/team-center";
import { useTeamActiveRefresh, useTeamResource } from "./use-team-resource";
import {
  TeamTable,
  TeamState,
  TeamReportFilters,
  TeamExport,
  TeamPagination,
} from "./team-shared";

export function TeamRepeatViewsTab({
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
  const [query, setQuery] = useState<TeamQuery>({
    page: 1,
    pageSize: 10,
    minViews: 2,
  });
  const search = useDebouncedValue(query.search || "");
  const effective = { ...query, search };
  const resource = useTeamResource(token, effective, fetchTeamRepeatViews);
  useTeamActiveRefresh(
    resource.reload,
    resource.loading,
    Boolean(token),
    scopeTotalEmployees,
  );
  return (
    <div className="space-y-5">
      <TeamReportFilters
        filters={filters}
        query={query}
        onChange={setQuery}
        minViews
        searchPlaceholder={d.searchEmployees}
      />
      <div className="flex justify-end">
        <TeamExport
          ready={resource.status === "success"}
          search={query.search}
          token={token}
          report="repeat-views"
          query={effective}
          locale={locale}
        />
      </div>
      <TeamState
        {...resource}
        skeleton={<TableSkeleton columns={8} />}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        <TeamTable>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {[
                d.employeeCode,
                d.employee,
                d.unit,
                d.course,
                d.chapter,
                d.viewCount,
                d.watchTime,
                d.status,
              ].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {resource.data?.items.map((item) => (
              <TableRow
                className="interactive-row hover:bg-surface-hover"
                key={item.id}
              >
                <TableCell>{item.employeeCode || d.unknown}</TableCell>
                <TableCell>{item.username}</TableCell>
                <TableCell>
                  {resolveMultiLang(item.orgUnitName, locale) || d.unknown}
                </TableCell>
                <TableCell>{item.courseTitle}</TableCell>
                <TableCell>{item.chapterTitle}</TableCell>
                <TableCell>{item.viewCount}</TableCell>
                <TableCell>{item.watchTime}</TableCell>
                <TableCell>
                  <Badge dot variant={item.completed ? "success" : "secondary"}>
                    {item.completed
                      ? d.completedEnrollments
                      : d.notCompletedEnrollments}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </TeamTable>
      </TeamState>
      {resource.data ? (
        <TeamPagination
          disabled={resource.loading}
          pagination={resource.data.pagination}
          onPage={(page) => setQuery((q) => ({ ...q, page }))}
          onSize={(pageSize) => setQuery((q) => ({ ...q, page: 1, pageSize }))}
        />
      ) : null}
    </div>
  );
}
