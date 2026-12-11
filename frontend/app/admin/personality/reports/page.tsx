"use client";

import { useEffect, useRef, useState } from "react";
import {
  Building2,
  Calendar,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { getLocalizedApiError } from "@/lib/api-error";
import { toast } from "sonner";
import { InlineLoading, SectionLoading } from "@/components/ui/loading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePolling } from "@/hooks/usePolling";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { LocalizedPersonality } from "@/lib/personality";
import { cn } from "@/lib/utils";

type Suppressed = { suppressed: true };
type Status = "completed" | "inProgress" | "declined" | "notStarted";
type Report = {
  period: string;
  rows: {
    id: string | null;
    name: LocalizedPersonality | null;
    participation:
      | Suppressed
      | {
          suppressed: false;
          total: number;
          attempts: number;
          completionRate: number;
          statuses: Record<Status, number>;
        };
    personality:
      | Suppressed
      | {
          suppressed: false;
          distribution: Record<string, number>;
          groups: Record<string, number>;
          unknown: number;
        };
  }[];
};

const STATUS_TILE_STYLES: Record<Status, string> = {
  completed:
    "border-emerald-200/80 bg-emerald-50/60 dark:border-emerald-800/50 dark:bg-emerald-950/30",
  inProgress:
    "border-sky-200/80 bg-sky-50/60 dark:border-sky-800/50 dark:bg-sky-950/30",
  declined:
    "border-rose-200/80 bg-rose-50/60 dark:border-rose-800/50 dark:bg-rose-950/30",
  notStarted:
    "border-slate-200/80 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/40",
};

const STATUS_DOT_STYLES: Record<Status, string> = {
  completed: "bg-emerald-500",
  inProgress: "bg-sky-500",
  declined: "bg-rose-500",
  notStarted: "bg-slate-400",
};

function PrivacyNotice({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-dashed bg-muted/30 p-4">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <ShieldCheck aria-hidden="true" className="size-4" />
      </div>
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}

function CountBars({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts);
  const maximum = Math.max(1, ...Object.values(counts));
  return (
    <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map(([key, value]) => (
        <div
          key={key}
          className="grid grid-cols-[minmax(3.5rem,auto)_1fr_2.5rem] items-center gap-2.5 text-sm"
        >
          <dt className="truncate font-mono text-xs font-semibold text-foreground">
            {key}
          </dt>
          <dd
            aria-hidden
            className="h-2.5 overflow-hidden rounded-full bg-muted"
          >
            <span
              className="block h-full rounded-full bg-primary transition-all"
              style={{ width: `${(value / maximum) * 100}%` }}
            />
          </dd>
          <dd className="text-right text-xs font-semibold tabular-nums text-foreground">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default function PersonalityReportsPage() {
  const { t, locale } = useLocale();
  const s = t.personality;
  const ui = s.adminUi.reports;
  const [month, setMonth] = useState("");
  const report = useAdminResource<Report>(
    `/admin/personality/reports${month ? `?month=${month}` : ""}`,
    { keepPreviousData: true, preserveDataOnError: true },
  );
  const { reload } = report;
  const backgroundError = report.backgroundError;
  const lastBackgroundErrorRef = useRef<unknown>(null);
  useEffect(() => {
    if (!backgroundError) {
      lastBackgroundErrorRef.current = null;
      return;
    }
    if (lastBackgroundErrorRef.current === backgroundError) return;
    lastBackgroundErrorRef.current = backgroundError;
    toast.error(getLocalizedApiError(backgroundError, t));
  }, [backgroundError, t]);

  usePolling(reload, null, { refetchOnFocus: true, focusCooldownMs: 15000 });

  const percentFormat = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  });

  const activePeriod = month || report.data?.period || "";

  return (
    <section className="space-y-5">
      {/* Section Header + Toolbar */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {s.reports}
          </h2>
          <p className="text-sm text-muted-foreground">{ui.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5 rounded-xl border bg-card p-3 shadow-xs">
          <div className="space-y-1">
            <Label
              htmlFor="personality-report-month"
              className="flex items-center gap-1.5 text-xs text-muted-foreground"
            >
              <Calendar aria-hidden="true" className="size-3.5" />
              <span>{s.month}</span>
            </Label>
            <Input
              id="personality-report-month"
              type="month"
              className="h-9 w-44 bg-background"
              value={activePeriod}
              onChange={(e) => setMonth(e.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9"
            disabled={report.loading}
            onClick={reload}
          >
            <RefreshCw
              aria-hidden="true"
              className={cn("size-3.5", report.loading && "animate-spin")}
            />
            <span>{ui.refresh}</span>
          </Button>
        </div>
      </div>

      {/* States */}
      <InlineLoading active={report.isRefreshing} />
      {report.isInitialLoading ? (
        <SectionLoading variant="cards" label={s.loading} />
      ) : report.error ? (
        <ErrorState
          title={t.common.admin.errorTitle}
          message={getLocalizedApiError(report.error, t, { fallback: s.error })}
          retryLabel={s.retry}
          onRetry={reload}
        />
      ) : !report.isRefreshing && report.data?.rows.length === 0 ? (
        <EmptyState title={ui.emptyTitle} description={s.hidden} />
      ) : (
        <div className="space-y-5" aria-busy={report.isRefreshing || undefined}>
          {report.data?.rows.map(({ id, name, participation, personality }) => (
            <article
              key={id ?? "company"}
              className="overflow-hidden rounded-xl border bg-card shadow-xs"
            >
              {/* Scope Card Header */}
              <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 items-center justify-center rounded-lg border bg-background text-primary">
                    <Building2 aria-hidden="true" className="size-4" />
                  </div>
                  <h3 className="text-base font-semibold text-foreground">
                    {name?.[locale] ?? s.company}
                  </h3>
                </div>
                {report.data?.period ? (
                  <Badge variant="outline" className="font-mono text-xs">
                    {ui.periodLabel}: {report.data.period}
                  </Badge>
                ) : null}
              </header>

              <div className="space-y-6 p-5">
                {/* Participation Section */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <Users
                      aria-hidden="true"
                      className="size-4 text-muted-foreground"
                    />
                    <h4 className="text-sm font-semibold text-foreground">
                      {ui.participationTitle}
                    </h4>
                  </div>

                  {participation.suppressed ? (
                    <PrivacyNotice
                      title={ui.suppressedTitle}
                      message={s.hidden}
                    />
                  ) : (
                    <div className="space-y-3">
                      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border bg-muted/20 p-3.5">
                          <dt className="text-xs font-medium text-muted-foreground">
                            {s.total}
                          </dt>
                          <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                            {participation.total}
                          </dd>
                        </div>

                        <div className="rounded-xl border bg-muted/20 p-3.5">
                          <dt className="text-xs font-medium text-muted-foreground">
                            {s.completionRate}
                          </dt>
                          <dd className="mt-1 flex items-baseline justify-between gap-2">
                            <span className="text-2xl font-semibold tabular-nums text-foreground">
                              {percentFormat.format(
                                participation.completionRate,
                              )}
                            </span>
                          </dd>
                          <div
                            aria-hidden
                            className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className="h-full rounded-full bg-emerald-500 transition-all"
                              style={{
                                width: `${Math.min(100, Math.max(0, participation.completionRate * 100))}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="rounded-xl border bg-muted/20 p-3.5">
                          <dt className="text-xs font-medium text-muted-foreground">
                            {s.attempts}
                          </dt>
                          <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                            {participation.attempts}
                          </dd>
                        </div>
                      </dl>

                      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        {(
                          [
                            "completed",
                            "inProgress",
                            "declined",
                            "notStarted",
                          ] as const
                        ).map((key) => (
                          <div
                            key={key}
                            className={cn(
                              "rounded-xl border p-3",
                              STATUS_TILE_STYLES[key],
                            )}
                          >
                            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "size-2 rounded-full",
                                  STATUS_DOT_STYLES[key],
                                )}
                              />
                              <span>{s[key]}</span>
                            </dt>
                            <dd className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                              {participation.statuses[key]}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </div>

                {/* Personality Distribution Section */}
                <div className="space-y-3 border-t pt-5">
                  <h4 className="text-sm font-semibold text-foreground">
                    {ui.personalityTitle}
                  </h4>

                  {personality.suppressed ? (
                    <PrivacyNotice
                      title={ui.suppressedTitle}
                      message={s.hidden}
                    />
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {ui.groupsTitle}
                        </p>
                        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {Object.entries(personality.groups).map(
                            ([key, value]) => (
                              <div
                                key={key}
                                className="flex items-center justify-between rounded-xl border bg-muted/20 px-4 py-3"
                              >
                                <dt className="font-mono text-sm font-semibold text-foreground">
                                  {key}
                                </dt>
                                <dd className="text-lg font-semibold tabular-nums text-foreground">
                                  {value}
                                </dd>
                              </div>
                            ),
                          )}
                        </dl>
                      </div>

                      <div className="space-y-2.5 rounded-xl border bg-muted/10 p-4">
                        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                          {ui.distributionTitle}
                        </p>
                        <CountBars
                          counts={{
                            ...personality.distribution,
                            [s.unknown]: personality.unknown,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
