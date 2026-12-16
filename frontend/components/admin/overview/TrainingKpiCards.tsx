"use client";

import Link from "next/link";
import {
  BellRing,
  CheckCircle2,
  GraduationCap,
  Users,
} from "lucide-react";
import type { OverviewSummary } from "@/types/admin-overview-logs";
import { useLocale } from "@/lib/i18n/use-locale";

export function TrainingKpiCards({ data }: { data: OverviewSummary }) {
  const { t, intlTag } = useLocale();
  const d = t.overviewLogs;
  const number = (value: number) => value.toLocaleString(intlTag);
  const alerts = data.actionAlerts;
  const canViewTelemetry = Boolean(data.capabilities?.viewOperationalTelemetry);
  const alertCount =
    alerts.pendingCertificates +
    alerts.pendingEnrollments +
    (canViewTelemetry ? alerts.failedLogins24h : 0);
  const alertTone =
    alertCount > 0
      ? "border-warning/30 bg-warning-soft text-warning"
      : "border-success/30 bg-success-soft text-success";
  const completion = data.trainingKpis.completionRate;

  return (
    <section
      aria-label={d.training}
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      <article className="min-w-0 space-y-4 rounded-xl border bg-card p-5 text-card-foreground">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-success-soft text-success">
            <GraduationCap aria-hidden="true" className="size-5" />
          </span>
          <h2 className="font-medium text-muted-foreground">
            {d.completionRate}
          </h2>
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {number(completion)}%
        </p>
        <div
          aria-label={d.completionRate}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={completion}
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-success transition-[width]"
            style={{ width: `${Math.min(100, Math.max(0, completion))}%` }}
          />
        </div>
        <p className="text-sm text-muted-foreground">
          {d.completionOf(
            data.trainingKpis.completedEnrollments,
            data.trainingKpis.totalEnrollments,
          )}
        </p>
      </article>

      <article className="min-w-0 space-y-4 rounded-xl border bg-card p-5 text-card-foreground">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-info-soft text-info">
            <CheckCircle2 aria-hidden="true" className="size-5" />
          </span>
          <h2 className="font-medium text-muted-foreground">{d.passRate}</h2>
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {number(data.trainingKpis.passRate)}%
        </p>
        <p className="text-sm text-muted-foreground">
          {d.averageScore}:{" "}
          <span className="font-medium text-foreground tabular-nums">
            {number(data.trainingKpis.averageScore)}
          </span>
        </p>
        <p className="text-sm text-muted-foreground">
          {d.passBreakdown(
            data.trainingKpis.passedAttempts,
            data.trainingKpis.totalAttempts -
              data.trainingKpis.passedAttempts,
          )}
        </p>
      </article>

      <article className="min-w-0 space-y-4 rounded-xl border bg-card p-5 text-card-foreground">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent text-accent-foreground">
            <Users aria-hidden="true" className="size-5" />
          </span>
          <h2 className="font-medium text-muted-foreground">{d.activeStaff}</h2>
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {number(data.orgSnapshot.totals.activeUsers)}
        </p>
        <span className="inline-flex rounded-full bg-accent px-2.5 py-1 text-sm font-medium text-accent-foreground">
          {d.activeToday(data.trainingKpis.activeLearnersToday)}
        </span>
      </article>

      <article className="min-w-0 space-y-3 rounded-xl border bg-card p-5 text-card-foreground">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-10 place-items-center rounded-xl border ${alertTone}`}
          >
            <BellRing aria-hidden="true" className="size-5" />
          </span>
          <h2 className="font-medium text-muted-foreground">
            {d.actionRequired}
          </h2>
        </div>
        <p className="text-3xl font-semibold tabular-nums">
          {number(alertCount)}
        </p>
        <div className="space-y-1.5 text-sm">
          <AlertLink
            href="/admin/certificates"
            label={d.pendingCertificates}
            value={alerts.pendingCertificates}
            number={number}
          />
          <AlertLink
            href="/admin/courses?tab=enrollment-requests"
            label={d.pendingEnrollments}
            value={alerts.pendingEnrollments}
            number={number}
          />
          {canViewTelemetry ? (
            <AlertLink
              href="/admin/audit-logs?action=AUTH.LOGIN_FAILED&status=FAILED"
              label={d.failedLogins24h}
              value={alerts.failedLogins24h}
              number={number}
            />
          ) : null}
        </div>
      </article>
    </section>
  );
}

function AlertLink({
  href,
  label,
  value,
  number,
}: {
  href: string;
  label: string;
  value: number;
  number: (value: number) => string;
}) {
  return (
    <Link
      className="flex items-center justify-between gap-2 rounded-md py-0.5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      href={href}
    >
      <span className="truncate">{label}</span>
      <span className="shrink-0 font-medium tabular-nums text-foreground">
        {number(value)}
      </span>
    </Link>
  );
}
