"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useDelayedLoading } from "@/hooks/useAsyncLifecycle";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { Progress } from "./progress";
import { LoadingRegion, Skeleton } from "./skeleton";
import { Spinner } from "./spinner";

export { ButtonLoading } from "./button";
export { LoadingRegion, Skeleton, Spinner };

type LoadingProps = { label?: string; className?: string };
type SectionVariant = "cards" | "list" | "form" | "stats" | "detail" | "media";
type PageVariant = "catalog" | "detail" | "dashboard" | "table" | "form";

export function TableSkeleton({
  columns = 5,
  rows = 6,
  showHeader = true,
  label,
  className,
}: LoadingProps & { columns?: number; rows?: number; showHeader?: boolean }) {
  const { t } = useLocale();
  return (
    <LoadingRegion
      label={label ?? t.common.loading.section}
      className={cn("surface overflow-hidden", className)}
    >
      {showHeader && (
        <div className="flex h-11 items-center gap-4 border-b bg-muted/40 px-4">
          {Array.from({ length: columns }, (_, index) => (
            <Skeleton key={index} className="h-4 flex-1" />
          ))}
        </div>
      )}
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="flex items-center gap-4 border-b px-4 py-3 last:border-0"
        >
          {Array.from({ length: columns }, (_, col) => (
            <Skeleton
              key={col}
              className={col === 0 ? "h-4 w-10 flex-none" : "h-4 flex-1"}
            />
          ))}
        </div>
      ))}
    </LoadingRegion>
  );
}

const cardColumns = {
  1: "grid-cols-1",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-2 lg:grid-cols-3",
  4: "sm:grid-cols-2 lg:grid-cols-4",
};

export function PageLoadingRegion(
  props: React.ComponentProps<typeof LoadingRegion>,
) {
  const { t } = useLocale();
  return <LoadingRegion label={t.common.loading.page} {...props} />;
}

export function CardSkeleton({
  count = 3,
  variant = "course",
  columns = 3,
  label,
  className,
}: LoadingProps & {
  count?: number;
  variant?: "course" | "stat" | "compact" | "detail";
  columns?: 1 | 2 | 3 | 4;
}) {
  const { t } = useLocale();
  return (
    <LoadingRegion
      label={label ?? t.common.loading.section}
      className={cn("grid gap-4", cardColumns[columns], className)}
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="surface space-y-3 p-4">
          {variant === "course" && <Skeleton className="aspect-video w-full" />}
          <Skeleton className="h-5 w-2/3" />
          <Skeleton
            className={variant === "stat" ? "h-8 w-1/3" : "h-4 w-1/2"}
          />
          {variant === "detail" && <Skeleton className="h-16 w-full" />}
        </div>
      ))}
    </LoadingRegion>
  );
}

export function SectionLoading({
  variant = "list",
  count = 3,
  label,
  className,
}: LoadingProps & { variant?: SectionVariant; count?: number }) {
  const { t } = useLocale();
  const name = label ?? t.common.loading.section;
  if (variant === "cards" || variant === "stats") {
    return (
      <CardSkeleton
        count={count}
        variant={variant === "stats" ? "stat" : "course"}
        label={name}
        className={className}
      />
    );
  }
  return (
    <LoadingRegion label={name} className={cn("space-y-3", className)}>
      {variant === "media" ? (
        <Skeleton className="aspect-video w-full" />
      ) : (
        Array.from({ length: count }, (_, index) => (
          <div key={index} className="surface space-y-2 p-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton
              className={cn(
                "w-full",
                variant === "detail"
                  ? "h-16"
                  : variant === "form"
                    ? "h-9"
                    : "h-4",
              )}
            />
          </div>
        ))
      )}
    </LoadingRegion>
  );
}

export function PageLoading({
  variant = "catalog",
  label,
  className,
}: LoadingProps & { variant?: PageVariant }) {
  const { t } = useLocale();
  const name = label ?? t.common.loading.page;
  return (
    <div className={cn("container-page space-y-5 py-6", className)}>
      <Skeleton className="h-8 w-1/3" />
      {variant === "table" ? (
        <TableSkeleton label={name} />
      ) : (
        <SectionLoading
          label={name}
          variant={
            variant === "catalog"
              ? "cards"
              : variant === "dashboard"
                ? "stats"
                : variant
          }
        />
      )}
    </div>
  );
}

export function InlineLoading({
  active = true,
  delayMs = 200,
  size = "sm",
  label,
  className,
}: LoadingProps & {
  active?: boolean;
  delayMs?: number;
  size?: "xs" | "sm" | "md";
}) {
  const { t } = useLocale();
  const visible = useDelayedLoading(active, delayMs);
  if (!visible) return null;
  return (
    <Spinner
      size={size}
      label={label ?? t.common.loading.refreshing}
      className={className}
    />
  );
}

export function LoadingOverlay({
  open,
  scope = "section",
  blocking = false,
  label,
  description,
  delayMs = 200,
  className,
}: LoadingProps & {
  open: boolean;
  scope?: "section" | "fullscreen";
  blocking?: boolean;
  description?: ReactNode;
  delayMs?: number;
}) {
  const { t } = useLocale();
  const visible = useDelayedLoading(open, blocking ? 0 : delayMs);
  const overlay = useRef<HTMLDivElement>(null);
  const trapFocus = blocking && visible;
  useEffect(() => {
    if (!trapFocus) return;
    const previous = document.activeElement;
    overlay.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [trapFocus]);
  if (!visible) return null;
  return (
    <div
      ref={overlay}
      role="status"
      tabIndex={blocking ? -1 : undefined}
      onKeyDown={
        blocking
          ? (event) => {
              if (event.key === "Tab") event.preventDefault();
            }
          : undefined
      }
      aria-live={blocking ? "assertive" : "polite"}
      aria-busy="true"
      className={cn(
        "inset-0 z-50 grid place-items-center bg-background/75 p-4",
        scope === "fullscreen" ? "fixed" : "absolute",
        !blocking && "pointer-events-none",
        className,
      )}
    >
      <div className="surface flex max-w-md flex-col items-center gap-3 p-6 text-center">
        <Spinner size="lg" />
        <p className="font-medium">{label ?? t.common.loading.processing}</p>
        {(description || blocking) && (
          <div className="w-full text-sm text-muted-foreground">
            {description ?? t.common.loading.doNotClose}
          </div>
        )}
      </div>
    </div>
  );
}

export function ProgressLoading({
  value,
  indeterminate,
  current,
  total,
  label,
  detail,
  className,
}: LoadingProps & {
  value?: number | null;
  indeterminate?: boolean;
  current?: number;
  total?: number;
  detail?: ReactNode;
}) {
  const { t } = useLocale();
  const copy = t.common.loading;
  const hasCount = Number.isFinite(total) && (total ?? 0) > 0;
  const measured =
    typeof value === "number" && Number.isFinite(value)
      ? value
      : hasCount
        ? ((current ?? 0) / (total ?? 1)) * 100
        : null;
  const percent =
    measured !== null && Number.isFinite(measured) && !indeterminate
      ? Math.min(100, Math.max(0, Math.round(measured)))
      : null;
  const name = label ?? copy.processing;
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex justify-between gap-3 text-sm">
        <span>{name}</span>
        {percent !== null && <span>{copy.progressPercent(percent)}</span>}
      </div>
      <Progress
        aria-label={name}
        value={percent ?? undefined}
        indeterminate={percent === null}
      />
      {(detail || hasCount) && (
        <p className="text-sm text-muted-foreground">
          {detail ?? copy.progressCount(current ?? 0, total ?? 0)}
        </p>
      )}
    </div>
  );
}
