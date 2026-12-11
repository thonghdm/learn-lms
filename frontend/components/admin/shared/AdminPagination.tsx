"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export function AdminPagination({
  page,
  pageSize,
  totalPages,
  onPageChange,
  onPageSizeChange,
  rowsPerPageLabel,
  summaryText,
  previousLabel,
  nextLabel,
  pageSizeOptions = [10, 20, 50],
  disabled = false,
}: {
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  rowsPerPageLabel: string;
  summaryText: string;
  previousLabel: string;
  nextLabel: string;
  pageSizeOptions?: number[];
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const safeTotalPages = Math.max(1, totalPages);

  const visiblePages: (number | "ellipsis")[] = [];
  if (safeTotalPages <= 5) {
    for (let i = 1; i <= safeTotalPages; i++) visiblePages.push(i);
  } else {
    visiblePages.push(1);
    if (page > 3) visiblePages.push("ellipsis");
    const start = Math.max(2, page - 1);
    const end = Math.min(safeTotalPages - 1, page + 1);
    for (let i = start; i <= end; i++) visiblePages.push(i);
    if (page < safeTotalPages - 2) visiblePages.push("ellipsis");
    visiblePages.push(safeTotalPages);
  }

  return (
    <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2.5 text-sm text-muted-foreground">
        <span>{rowsPerPageLabel}</span>
        <div className="w-24">
          <SelectField
            aria-label={rowsPerPageLabel}
            disabled={disabled}
            value={String(pageSize)}
            onValueChange={(val) => onPageSizeChange(Number(val))}
            options={pageSizeOptions.map((n) => ({
              value: String(n),
              label: t.common.perPageOption(n),
            }))}
          />
        </div>
        <span className="tabular-nums">· {summaryText}</span>
      </div>

      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label={previousLabel}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>

        {visiblePages.map((item, index) =>
          item === "ellipsis" ? (
            <span
              key={`e-${index}`}
              className="px-1.5 text-xs text-muted-foreground"
            >
              …
            </span>
          ) : (
            <Button
              key={item}
              disabled={disabled}
              type="button"
              variant={item === page ? "default" : "outline"}
              size="icon-sm"
              onClick={() => onPageChange(item)}
              aria-current={item === page ? "page" : undefined}
              className={cn(
                "tabular-nums text-xs",
                item === page && "pointer-events-none",
              )}
            >
              {item}
            </Button>
          ),
        )}

        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= safeTotalPages}
          aria-label={nextLabel}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </div>
  );
}
