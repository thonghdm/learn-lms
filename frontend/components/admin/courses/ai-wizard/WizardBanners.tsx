"use client";
import { AlertTriangle, Info, RefreshCw, Sparkles } from "lucide-react";
import { InlineLoading } from "@/components/ui/loading";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AiWizardStatusResponse } from "@/types/admin-ai-wizard";

export function WizardBanners({
  status,
  statusLoading,
  statusError,
  onRetryStatus,
  totalTokens,
  totalPoints,
}: {
  status: AiWizardStatusResponse | null;
  statusLoading: boolean;
  statusError: unknown;
  onRetryStatus: () => void;
  totalTokens: number;
  totalPoints: number;
}) {
  const { t, intlTag } = useLocale();
  const b = t.aiWizard.banners;
  const formatInt = (value: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 0 }).format(value);
  const formatPoints = (value: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 4 }).format(value);

  return (
    <div className="space-y-3">
      <InlineLoading active={statusLoading} />
      <div
        role="note"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning"
      >
        <div className="flex items-center gap-2.5">
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          <span className="font-medium">{b.costNotice}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {status?.configured && status.model ? (
            <Badge variant="outline" className="border-warning/30 bg-card text-foreground">
              <Sparkles aria-hidden="true" className="size-3 text-primary" />
              {b.modelBadge(status.model)}
            </Badge>
          ) : null}
          {totalTokens > 0 ? (
            <Badge
              variant="outline"
              className="border-warning/30 bg-card tabular-nums text-foreground"
            >
              {b.usageSummary(formatInt(totalTokens), formatPoints(totalPoints))}
            </Badge>
          ) : null}
        </div>
      </div>

      {!statusLoading && status && !status.configured ? (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-info/30 bg-info-soft px-4 py-3 text-sm text-info"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">{b.unconfiguredTitle}</p>
            <p className="leading-6 opacity-90">{b.unconfiguredDescription}</p>
          </div>
        </div>
      ) : null}

      {!statusLoading && statusError ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
        >
          <span>{b.statusError}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRetryStatus}
          >
            <RefreshCw aria-hidden="true" />
            {t.common.admin.retry}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
