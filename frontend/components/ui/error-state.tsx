"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

interface ErrorStateProps {
  title?: string;
  /** Human-readable explanation. Say what happened and what the user can do. */
  message?: React.ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
  /** Extra actions, e.g. a link back to a safe page. */
  action?: React.ReactNode;
  className?: string;
}

function ErrorState({
  title,
  message,
  onRetry,
  retryLabel,
  retrying = false,
  action,
  className,
}: ErrorStateProps) {
  const { t } = useLocale();
  const copy = t.common.loading;
  return (
    <div
      role="alert"
      data-slot="error-state"
      className={cn(
        "flex flex-col items-center justify-center gap-4 rounded-xl border border-destructive/30 bg-destructive-soft px-6 py-12 text-center",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-full bg-card text-destructive">
        <AlertTriangle aria-hidden="true" className="size-5" />
      </span>
      <div className="space-y-1.5">
        <p className="text-base font-semibold text-foreground">
          {title ?? copy.errorTitle}
        </p>
        <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">
          {message ?? copy.errorFallback}
        </p>
      </div>
      {onRetry || action ? (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button
              type="button"
              variant="outline"
              onClick={onRetry}
              loading={retrying}
            >
              {retrying ? null : <RotateCcw aria-hidden="true" />}
              {retryLabel ?? copy.retry}
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}

export { ErrorState };
