"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OverviewSummary } from "@/types/admin-overview-logs";

const storageCategories = [
  { key: "media", color: "bg-sky-500" },
  { key: "videoTranscode", color: "bg-violet-500" },
  { key: "homeworkSignature", color: "bg-amber-500" },
  { key: "export", color: "bg-slate-400" },
] as const;

export function ResourceTelemetryCards({ data }: { data: OverviewSummary }) {
  const { t, intlTag } = useLocale();
  const d = t.overviewLogs;
  const number = (value: number) =>
    value.toLocaleString(intlTag, { maximumFractionDigits: 1 });
  const bytes = (value: number) =>
    new Intl.NumberFormat(intlTag, {
      style: "unit",
      unit: "gigabyte",
      maximumFractionDigits: 2,
    }).format(value / 1024 ** 3);
  const totalStorage = data.mediaStorage.totalBytes;
  const aiPoints7d = data.aiTokens.trend7d.reduce(
    (sum, day) => sum + day.points,
    0,
  );
  const securityRows = [
    { key: "failedLogins24h", value: data.security.failedLogins24h },
    { key: "distinctFailedIps24h", value: data.security.distinctFailedIps24h },
    { key: "writeEvents7d", value: data.security.writeEvents7d },
  ] as const;

  return (
    <section
      aria-label={d.resources}
      className="grid gap-4 lg:grid-cols-3"
    >
      <article className="surface min-w-0 space-y-4 p-5">
        <h2 className="font-semibold">{d.storage}</h2>
        <p className="text-2xl font-semibold tabular-nums">
          {bytes(totalStorage)}
          <span className="ml-1 text-sm font-normal text-muted-foreground">
            / {bytes(data.mediaStorage.limitBytes)}
          </span>
        </p>
        <div
          aria-hidden="true"
          className="flex h-3 overflow-hidden rounded-full bg-muted"
        >
          {storageCategories.map(({ key, color }) => (
            <div
              className={color}
              key={key}
              style={{
                width: `${(100 * data.mediaStorage.breakdown[key]) / (totalStorage || 1)}%`,
              }}
            />
          ))}
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {storageCategories.map(({ key, color }) => {
            const value = data.mediaStorage.breakdown[key];
            const share = totalStorage
              ? Math.round((100 * value) / totalStorage)
              : 0;
            return (
              <div className="flex min-w-0 items-center gap-2" key={key}>
                <span
                  aria-hidden="true"
                  className={`size-2 shrink-0 rounded-full ${color}`}
                />
                <dt className="truncate text-muted-foreground">{d[key]}</dt>
                <dd className="ml-auto shrink-0 tabular-nums">
                  {share.toLocaleString(intlTag)}%
                </dd>
              </div>
            );
          })}
        </dl>
      </article>

      <article className="surface min-w-0 space-y-4 p-5">
        <h2 className="font-semibold">{d.streaming}</h2>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tabular-nums">
              {number(data.videoStreaming.totalMinutes)}
            </p>
            <p className="text-sm text-muted-foreground">{d.totalMinutes}</p>
          </div>
          <MiniSparkline
            values={data.aiTokens.trend7d.map((day) => day.points)}
            label={d.trend}
          />
        </div>
        <dl className="grid grid-cols-2 gap-3 border-t pt-3">
          <div>
            <dt className="text-sm text-muted-foreground">{d.videoMinutes}</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {number(data.videoStreaming.videoMinutes)} {d.minutes}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{d.audioMinutes}</dt>
            <dd className="mt-1 font-medium tabular-nums">
              {number(data.videoStreaming.audioMinutes)} {d.minutes}
            </dd>
          </div>
        </dl>
        <p className="text-sm text-muted-foreground">
          {d.ai7d}:{" "}
          <span className="font-medium tabular-nums text-foreground">
            {number(aiPoints7d)}
          </span>
        </p>
      </article>

      <article className="surface min-w-0 space-y-4 p-5">
        <h2 className="font-semibold">{d.security}</h2>
        <dl className="space-y-3">
          {securityRows.map(({ key, value }) => (
            <div
              className="flex items-center justify-between gap-3"
              key={key}
            >
              <dt className="text-sm text-muted-foreground">{d[key]}</dt>
              <dd className="font-semibold tabular-nums">
                {value.toLocaleString(intlTag)}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          className="inline-flex items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          href="/admin/audit-logs"
        >
          {d.viewAuditLog}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      </article>
    </section>
  );
}

function MiniSparkline({
  values,
  label,
}: {
  values: number[];
  label: string;
}) {
  const max = Math.max(1, ...values);
  const points = values
    .map((value, index) => {
      const x = values.length > 1 ? (index / (values.length - 1)) * 100 : 50;
      const y = 28 - (value / max) * 24;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      aria-label={label}
      className="h-10 w-24 shrink-0 text-sky-600 dark:text-sky-400"
      role="img"
      viewBox="0 0 100 32"
    >
      <polyline
        fill="none"
        points={points}
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}
