"use client";
import { useLocale } from "@/lib/i18n/use-locale";
import { formatMediaSize } from "@/lib/admin-media";
import { MEDIA_CATEGORIES, type MediaResponse } from "@/types/admin-tags-media";

export function MediaStorageSummary({
  summary,
}: {
  summary: MediaResponse["storageSummary"];
}) {
  const { t, intlTag } = useLocale();
  const size = (bytes: number) =>
    formatMediaSize(bytes, intlTag, t.media.units);
  return (
    <section
      aria-label={t.media.storage}
      className="rounded-xl border bg-card p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium">{t.media.storage}</h2>
        <strong className="text-xl tabular-nums">
          {size(summary.totalBytes)}
        </strong>
      </div>
      <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
        {MEDIA_CATEGORIES.map((category) => (
          <div className="rounded-lg bg-muted/40 px-3 py-2" key={category}>
            <span>{t.media.categories[category]}</span>
            <p className="mt-1 font-medium tabular-nums text-foreground">
              {size(summary.breakdownByCategory[category] ?? 0)}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
