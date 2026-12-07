"use client";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/use-locale";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import type { OverviewSummary } from "@/types/admin-overview-logs";
import { Bars, Metric, type CopyKey } from "./OverviewPrimitives";
export function ResourceTelemetryCards({
  data,
  days,
  onDays,
}: {
  data: OverviewSummary;
  days: number;
  onDays: (days: number) => void;
}) {
  const { t, intlTag } = useLocale(),
    d = t.overviewLogs;
  const n = (value: number) =>
    value.toLocaleString(intlTag, { maximumFractionDigits: 2 });
  const bytes = (value: number) =>
    new Intl.NumberFormat(intlTag, {
      style: "unit",
      unit:
        value >= 1024 ** 3
          ? "gigabyte"
          : value >= 1024 ** 2
            ? "megabyte"
            : "kilobyte",
      maximumFractionDigits: 2,
    }).format(
      value /
        (value >= 1024 ** 3
          ? 1024 ** 3
          : value >= 1024 ** 2
            ? 1024 ** 2
            : 1024),
    );
  const ai = data.aiTokens,
    media = data.mediaStorage,
    v = data.videoStreaming;
  const categories = [
    "media",
    "videoTranscode",
    "homeworkSignature",
    "export",
  ] as const;
  const tones = [
    "bg-primary",
    "bg-primary/70",
    "bg-primary/40",
    "bg-primary/20",
  ];
  return (
    <section className="space-y-4" aria-label={d.resources}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {d.headline(
            data.orgHeadline.totalUsers,
            data.orgHeadline.totalOrgUnits,
          )}
        </p>
        <EnterpriseSelect
          aria-label={d.period}
          value={String(days)}
          onValueChange={(v) => onDays(Number(v))}
          options={[7, 14, 30].map((n) => ({
            value: String(n),
            label: d.days(n),
          }))}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <article className="surface space-y-4 p-5">
          <h2 className="font-semibold">{d.ai}</h2>
          <p className="text-2xl tabular-nums">
            {n(ai.usedPoints)} / {n(ai.quotaPoints)}{" "}
            <span className="text-sm text-muted-foreground">{d.points}</span>
          </p>
          <div
            role="progressbar"
            aria-label={d.ai}
            aria-valuenow={ai.usedPoints}
            aria-valuemax={Math.max(ai.usedPoints, ai.quotaPoints)}
            className="h-2 overflow-hidden rounded bg-muted"
          >
            <div
              className="h-full bg-primary"
              style={{
                width:
                  Math.min(100, (100 * ai.usedPoints) / (ai.quotaPoints || 1)) +
                  "%",
              }}
            />
          </div>
          <dl className="space-y-2">
            {ai.breakdownByFeature.map((f) => (
              <div
                key={f.feature}
                className="flex justify-between gap-2 text-sm"
              >
                <dt>{d[f.feature as CopyKey] ?? d.ai}</dt>
                <dd>
                  {n(f.points)} {d.points} · {n(f.tokens)} {d.tokens}
                </dd>
              </div>
            ))}
          </dl>
          <Bars
            label={d.trend}
            rows={ai.trend7d.map((r) => ({
              label: new Date(r.date).toLocaleDateString(intlTag),
              value: r.points,
            }))}
          />
        </article>
        <article className="surface space-y-4 p-5">
          <h2 className="font-semibold">{d.storage}</h2>
          <p className="text-2xl tabular-nums">
            {bytes(media.totalBytes)} / {bytes(media.limitBytes)}
          </p>
          <div
            className="flex h-3 overflow-hidden rounded bg-muted"
            aria-hidden
          >
            {categories.map((c, i) => (
              <div
                key={c}
                className={tones[i]}
                style={{
                  width:
                    (100 * media.breakdown[c]) / (media.totalBytes || 1) + "%",
                }}
              />
            ))}
          </div>
          <dl className="space-y-3">
            {categories.map((c, i) => (
              <div key={c} className="flex justify-between gap-2 text-sm">
                <dt className="flex items-center gap-2">
                  <span aria-hidden className={"size-2 rounded " + tones[i]} />
                  {d[c]}
                </dt>
                <dd>{bytes(media.breakdown[c])}</dd>
              </div>
            ))}
          </dl>
        </article>
        <article className="surface space-y-4 p-5">
          <h2 className="font-semibold">{d.streaming}</h2>
          <p className="text-xs text-muted-foreground">
            {new Date(v.periodStart).toLocaleDateString(intlTag)} –{" "}
            {new Date(v.periodEnd).toLocaleDateString(intlTag)}
          </p>
          <dl className="grid grid-cols-2 gap-3">
            {(
              [
                "totalMinutes",
                "videoMinutes",
                "audioMinutes",
                "activeViewers",
              ] as const
            ).map((k) => (
              <Metric key={k} label={d[k]} value={n(v[k])} />
            ))}
          </dl>
        </article>
      </div>
      <dl className="grid gap-4 sm:grid-cols-3">
        {(
          ["failedLogins24h", "distinctFailedIps24h", "writeEvents7d"] as const
        ).map((k) => (
          <Link
            key={k}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-ring"
            href={
              "/admin/audit-logs" +
              (k !== "writeEvents7d"
                ? "?action=AUTH.LOGIN_FAILED&status=FAILED"
                : "")
            }
          >
            <Metric label={d[k]} value={n(data.security[k])} />
          </Link>
        ))}
      </dl>
    </section>
  );
}
