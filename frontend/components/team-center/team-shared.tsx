"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { isAxiosError } from "axios";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import {
  EnterpriseSelect,
  EnterprisePagination,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import { exportTeamReportCsv } from "@/lib/team-center";
import type {
  TeamFilters,
  TeamQuery,
  TeamReportName,
} from "@/types/team-center";

export { EnterprisePagination as TeamPagination };
export function TeamState({
  loading,
  error,
  empty,
  retry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  empty?: boolean;
  retry: () => void;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const d = t.teamCenter;
  if (loading)
    return (
      <div role="status" aria-label={d.loading} className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  if (error)
    return (
      <ErrorState
        title={d.error}
        message={d.emptyHint}
        retryLabel={d.retry}
        onRetry={retry}
      />
    );
  if (empty) return <EmptyState title={d.empty} description={d.emptyHint} />;
  return children;
}
export function TeamReportFilters({
  filters,
  query,
  onChange,
  minViews = false,
}: {
  filters: TeamFilters;
  query: TeamQuery;
  onChange: (q: TeamQuery) => void;
  minViews?: boolean;
}) {
  const { t, locale } = useLocale();
  const d = t.teamCenter;
  const update = (next: Partial<TeamQuery>) =>
    onChange({ ...query, ...next, page: 1 });
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className="space-y-2 text-sm">
        <span>{d.unit}</span>
        <EnterpriseSelect
          searchable
          aria-label={d.unit}
          value={query.orgUnitId || "ALL"}
          onValueChange={(orgUnitId) => update({ orgUnitId })}
          options={[
            { value: "ALL", label: d.allUnits },
            ...filters.units.map((u) => ({
              value: u.id,
              label: resolveMultiLang(u.nameI18n, locale) || u.code,
            })),
          ]}
        />
      </label>
      <label className="space-y-2 text-sm">
        <span>{d.course}</span>
        <EnterpriseSelect
          searchable
          aria-label={d.course}
          value={query.courseId || "ALL"}
          onValueChange={(courseId) => update({ courseId })}
          options={[
            { value: "ALL", label: d.allCourses },
            ...filters.courses.map((c) => ({ value: c.id, label: c.title })),
          ]}
        />
      </label>
      <label className="space-y-2 text-sm">
        <span>{d.search}</span>
        <Input
          aria-label={d.search}
          placeholder={d.search}
          value={query.search || ""}
          onChange={(e) => update({ search: e.target.value })}
        />
      </label>
      {minViews ? (
        <label className="space-y-2 text-sm">
          <span>{d.minViews}</span>
          <Input
            aria-label={d.minViews}
            type="number"
            min={1}
            step={1}
            value={query.minViews ?? 2}
            onChange={(e) =>
              update({
                minViews: Math.max(1, Math.floor(Number(e.target.value) || 1)),
              })
            }
          />
        </label>
      ) : null}
    </div>
  );
}
export function TeamExport({
  token,
  report,
  query,
  locale,
}: {
  token: string;
  report: TeamReportName;
  query: TeamQuery;
  locale: string;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await exportTeamReportCsv(token, report, query, locale);
    } catch (error) {
      toast.error(
        isAxiosError(error) && error.response?.status === 413
          ? t.teamCenter.exportLimitError
          : t.teamCenter.exportError,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" disabled={busy} onClick={() => void download()}>
      {report === "units" ? t.teamCenter.exportUnits : t.teamCenter.exportCsv}
    </Button>
  );
}
export function TeamKpis({
  items,
}: {
  items: { label: string; value: ReactNode; hint?: string }[];
}) {
  return (
    <dl className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 lg:grid-cols-6">
      {items.map((item) => (
        <div key={item.label} className="space-y-2 bg-card p-4">
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{item.value}</dd>
          {item.hint ? (
            <p className="text-xs text-muted-foreground">{item.hint}</p>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
