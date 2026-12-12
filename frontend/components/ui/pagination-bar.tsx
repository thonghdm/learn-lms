"use client";

import { useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export interface PaginationBarProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  ariaLabel: string;
  total?: number;
  pageSize?: number;
  itemCount?: number;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
  compact?: boolean;
  disabled?: boolean;
}

export function PaginationBar({
  page,
  totalPages,
  onPageChange,
  ariaLabel,
  total,
  pageSize,
  itemCount,
  pageSizeOptions = [8, 12, 24],
  onPageSizeChange,
  compact = false,
  disabled = false,
}: PaginationBarProps) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(1, page - 2);
    const end = Math.min(totalPages, start + 4);
    for (let p = Math.max(1, end - 4); p <= end; p += 1) pages.push(p);
    return pages;
  }, [page, totalPages]);

  const sizeSelectOptions = useMemo(
    () =>
      pageSizeOptions.map((size) => ({
        value: String(size),
        label: c.perPageOption(size),
      })),
    [c, pageSizeOptions],
  );

  if (compact || (total === undefined && !onPageSizeChange)) {
    if (totalPages <= 1) return null;
    return (
      <nav
        className="mt-4 flex items-center justify-between gap-3 border-t pt-4"
        aria-label={ariaLabel}
      >
        <Button
          type="button"
          variant="outline"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label={d.common.previous}
          className="[@media(pointer:coarse)]:min-w-11"
        >
          <ChevronLeft aria-hidden="true" />
          <span className="hidden sm:inline">{d.common.previous}</span>
        </Button>
        <span className="text-sm tabular-nums text-muted-foreground">
          {d.common.page(page, totalPages)}
        </span>
        <Button
          type="button"
          variant="outline"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          aria-label={d.common.next}
          className="[@media(pointer:coarse)]:min-w-11"
        >
          <span className="hidden sm:inline">{d.common.next}</span>
          <ChevronRight aria-hidden="true" />
        </Button>
      </nav>
    );
  }

  const resolvedTotal = total ?? 0;
  if (resolvedTotal === 0 && totalPages <= 1) return null;

  const resolvedSize = pageSize ?? 12;
  const rangeFrom = resolvedTotal === 0 ? 0 : (page - 1) * resolvedSize + 1;
  const rangeTo = Math.min(
    rangeFrom + (itemCount ?? resolvedSize) - 1,
    resolvedTotal,
  );

  return (
    <div
      className={cn(
        "flex-col gap-3 border-t pt-4 sm:flex sm:flex-row sm:items-center sm:justify-between",
        totalPages > 1 ? "flex" : "hidden",
      )}
    >
      <div className="hidden flex-wrap items-center gap-2.5 text-xs text-muted-foreground sm:flex">
        {onPageSizeChange ? (
          <>
            <span>{c.perPage}</span>
            <SelectField
              size="sm"
              className="w-32"
              value={String(resolvedSize)}
              onValueChange={(value) => onPageSizeChange(Number(value))}
              options={sizeSelectOptions}
              disabled={disabled}
            />
          </>
        ) : null}
        {resolvedTotal > 0 ? (
          <span className="tabular-nums">
            {onPageSizeChange ? "· " : ""}
            {c.rangeSummary(rangeFrom, rangeTo, resolvedTotal)}
          </span>
        ) : null}
      </div>

      {totalPages > 1 ? (
        <nav className="w-full sm:w-auto" aria-label={ariaLabel}>
          <div className="flex items-center justify-between gap-3 sm:hidden">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled || page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label={d.common.previous}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              {d.common.page(page, totalPages)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled || page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label={d.common.next}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled || page <= 1}
              onClick={() => onPageChange(page - 1)}
              aria-label={d.common.previous}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            {pageNumbers.map((num) => (
              <Button
                key={num}
                disabled={disabled}
                type="button"
                size="icon"
                variant={num === page ? "default" : "outline"}
                onClick={() => onPageChange(num)}
                aria-current={num === page ? "page" : undefined}
                className="tabular-nums"
              >
                {num}
              </Button>
            ))}
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={disabled || page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              aria-label={d.common.next}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
