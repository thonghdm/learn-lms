"use client";

import type { ReactNode } from "react";
import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import { ErrorState } from "./error-state";
import { InlineLoading, SectionLoading, TableSkeleton } from "./loading";

export interface ResourceStateProps {
  loading: boolean;
  isRefreshing?: boolean;
  error: unknown;
  empty?: boolean;
  retry?: () => void;
  retrying?: boolean;
  skeleton?: ReactNode;
  skeletonVariant?: "table" | "cards" | "form" | "detail" | "list";
  columns?: number;
  errorTitle?: string;
  errorMessage?: ReactNode;
  emptyTitle?: ReactNode;
  emptyDescription?: ReactNode;
  emptyAction?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function ResourceState({
  loading,
  isRefreshing,
  error,
  empty,
  retry,
  retrying,
  skeleton,
  skeletonVariant = "table",
  columns,
  errorTitle,
  errorMessage,
  emptyTitle,
  emptyDescription,
  emptyAction,
  className,
  children,
}: ResourceStateProps) {
  const { t } = useLocale();
  if (loading && !isRefreshing) {
    return (
      skeleton ??
      (skeletonVariant === "table" ? (
        <TableSkeleton columns={columns} className={className} />
      ) : (
        <SectionLoading variant={skeletonVariant} className={className} />
      ))
    );
  }
  if (error && !isRefreshing) {
    return (
      <ErrorState
        title={errorTitle}
        message={errorMessage ?? getLocalizedApiError(error, t)}
        onRetry={retry}
        retrying={retrying}
        className={className}
      />
    );
  }
  if (empty && !isRefreshing) {
    return (
      <EmptyState
        title={emptyTitle ?? t.common.admin.empty}
        description={emptyDescription}
        action={emptyAction}
        className={className}
      />
    );
  }
  return (
    <div className={className} aria-busy={isRefreshing || undefined}>
      <InlineLoading active={Boolean(isRefreshing)} />
      <div className={cn(isRefreshing && "opacity-80")}>{children}</div>
    </div>
  );
}
