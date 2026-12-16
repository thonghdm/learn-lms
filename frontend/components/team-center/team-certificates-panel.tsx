"use client";
import { BUSINESS_TIMEZONE } from "@/lib/business-timezone";
import { TableSkeleton } from "@/components/ui/loading";
import { usePolling } from "@/hooks/usePolling";
import { useEffect, useRef, useState } from "react";
import {
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { useDebouncedValue } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchTeamCertificates } from "@/lib/team-center";
import type {
  TeamQuery,
  TeamCertificateItem,
  CertificateSource,
  CertificateStatus,
} from "@/types/team-center";
import { useTeamResource } from "./use-team-resource";
import { TeamTable, TeamState, TeamPagination } from "./team-shared";
import { TeamCertificateDialog } from "./team-certificate-dialog";

export function TeamCertificatesPanel({
  token,
  scopeTotalEmployees,
}: {
  token: string;
  scopeTotalEmployees?: number;
}) {
  const { t, intlTag } = useLocale();
  const d = t.teamCenter;
  const [query, setQuery] = useState<TeamQuery>({
    page: 1,
    pageSize: 10,
    status: "ALL",
    source: "ALL",
  });
  const [selected, setSelected] = useState<TeamCertificateItem | null>(null);
  const search = useDebouncedValue(query.search || "");
  const resource = useTeamResource(
    token,
    { ...query, search },
    fetchTeamCertificates,
  );
  usePolling(
    () => {
      if (!resource.loading) resource.reload();
    },
    30_000,
    { enabled: !selected, refetchOnFocus: true },
  );
  const previousEmployees = useRef<number | undefined>(scopeTotalEmployees);
  const { loading: certificatesLoading, reload: reloadCertificates } = resource;
  useEffect(() => {
    if (scopeTotalEmployees === undefined) return;
    if (previousEmployees.current === undefined) {
      previousEmployees.current = scopeTotalEmployees;
      return;
    }
    if (
      previousEmployees.current !== scopeTotalEmployees &&
      !selected &&
      !certificatesLoading
    ) {
      previousEmployees.current = scopeTotalEmployees;
      reloadCertificates();
    }
  }, [scopeTotalEmployees, selected, certificatesLoading, reloadCertificates]);
  const update = (q: Partial<TeamQuery>) =>
    setQuery((current) => ({ ...current, ...q, page: 1 }));
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(intlTag, {
          timeZone: BUSINESS_TIMEZONE,
          dateStyle: "medium",
        }).format(new Date(value))
      : d.unknown;
  const statuses: Record<CertificateStatus, string> = {
    PENDING: d.pending,
    APPROVED: d.approved,
    REJECTED: d.rejected,
  };
  return (
    <section className="space-y-5 rounded-xl border bg-card p-4 sm:p-6">
      <header>
        <h2 className="text-lg font-semibold">{d.certificates}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {d.certificateHint}
        </p>
        {resource.data ? (
          <p className="mt-2 text-sm font-medium">
            {d.total(resource.data.pagination.total)}
          </p>
        ) : null}
      </header>
      <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-2 text-sm">
          <span>{d.search}</span>
          <Input
            placeholder={d.search}
            aria-label={d.search}
            value={query.search || ""}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <label className="space-y-2 text-sm">
          <span>{d.status}</span>
          <EnterpriseSelect
            aria-label={d.status}
            value={query.status}
            onValueChange={(status) =>
              update({ status: status as CertificateStatus | "ALL" })
            }
            options={[
              { value: "ALL", label: d.allStatuses },
              ...Object.entries(statuses).map(([value, label]) => ({
                value,
                label,
              })),
            ]}
          />
        </label>
        <label className="space-y-2 text-sm">
          <span>{d.source}</span>
          <EnterpriseSelect
            aria-label={d.source}
            value={query.source}
            onValueChange={(source) =>
              update({ source: source as CertificateSource | "ALL" })
            }
            options={[
              { value: "ALL", label: d.allSources },
              { value: "COURSE", label: d.courseSource },
              { value: "EXTERNAL", label: d.externalSource },
            ]}
          />
        </label>
        <ButtonLoading
          variant="outline"
          loading={resource.isRefreshing}
          disabled={resource.isInitialLoading}
          preserveWidth
          onClick={resource.reload}
        >
          {d.refresh}
        </ButtonLoading>
      </div>
      <TeamState
        {...resource}
        skeleton={<TableSkeleton columns={6} />}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        <TeamTable>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {[
                d.employee,
                d.course,
                d.createdAt,
                d.issuedAt,
                d.status,
                d.actions,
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
                <TableCell>
                  <p className="font-medium">
                    {[item.user.firstName, item.user.lastName]
                      .filter(Boolean)
                      .join(" ") || item.user.username}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {item.user.employeeCode || item.user.id}
                  </p>
                </TableCell>
                <TableCell>{item.courseTitle}</TableCell>
                <TableCell>{date(item.createdAt)}</TableCell>
                <TableCell>{date(item.issuedAt)}</TableCell>
                <TableCell>
                  <Badge
                    dot
                    variant={
                      item.approvalStatus === "APPROVED"
                        ? "success"
                        : item.approvalStatus === "PENDING"
                          ? "warning"
                          : "destructive"
                    }
                  >
                    {statuses[item.approvalStatus]}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelected(item)}
                    >
                      {item.canReview ? d.review : d.preview}
                    </Button>
                    {item.isSelf && item.approvalStatus === "PENDING" ? (
                      <>
                        <span className="text-xs text-warning">
                          {d.cannotSelfReview}
                        </span>
                        <Button size="sm" disabled>
                          {d.approve}
                        </Button>
                      </>
                    ) : null}
                  </div>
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
      {selected && resource.data ? (
        <TeamCertificateDialog
          key={selected.id}
          token={token}
          item={selected}
          onClose={() => {
            setSelected(null);
            resource.reload();
          }}
          onReviewed={() => {
            setSelected(null);
            resource.reload();
          }}
        />
      ) : null}
    </section>
  );
}
