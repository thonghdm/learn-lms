"use client";
import type { ReactNode } from "react";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError } from "@/lib/api-error";
import { ResourceState } from "@/components/ui/resource-state";
import { toast } from "sonner";
import { isAxiosError } from "axios";
import { ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  isRefreshing,
  error,
  backgroundError,
  errorMessage,
  empty,
  retry,
  skeleton,
  children,
}: {
  loading: boolean;
  isRefreshing?: boolean;
  error?: unknown;
  backgroundError?: unknown;
  errorMessage?: string;
  empty?: boolean;
  retry?: () => void;
  skeleton?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  const d = t.teamCenter;
  return (
    <>
      {backgroundError ? (
        <ErrorState
          title={d.error}
          message={getLocalizedApiError(backgroundError, t)}
          onRetry={retry}
        />
      ) : null}
      <ResourceState
        loading={loading}
        isRefreshing={isRefreshing}
        error={error}
        errorTitle={d.error}
        errorMessage={
          errorMessage ?? (error ? getLocalizedApiError(error, t) : undefined)
        }
        empty={empty}
        emptyTitle={d.empty}
        emptyDescription={d.emptyHint}
        retry={retry}
        skeleton={skeleton}
      >
        {children}
      </ResourceState>
    </>
  );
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
  const download = useSafeMutation(async () => {
    try {
      await exportTeamReportCsv(token, report, query, locale);
    } catch (error) {
      toast.error(
        isAxiosError(error) && error.response?.status === 413
          ? t.teamCenter.exportLimitError
          : getLocalizedApiError(error, t, {
              fallback: t.teamCenter.exportError,
            }),
      );
    }
  });
  return (
    <ButtonLoading
      variant="outline"
      loading={download.pending}
      loadingText={t.common.loading.exporting}
      onClick={() => void download.run()}
    >
      {report === "units" ? t.teamCenter.exportUnits : t.teamCenter.exportCsv}
    </ButtonLoading>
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
