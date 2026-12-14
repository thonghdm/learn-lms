"use client";

import { useMemo, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

type MonthPickerLabels = {
  previousMonth: string;
  nextMonth: string;
  previousYear: string;
  nextYear: string;
  currentMonth: string;
};

type MonthPickerProps = {
  value: string;
  onChange: (nextValue: string) => void;
  locale: string;
  label: string;
  labels: MonthPickerLabels;
  disabled?: boolean;
};

type ParsedMonth = {
  year: number;
  month: number;
};

function parseYearMonth(value: string): ParsedMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) return null;
  return { year, month };
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function stepYearMonth(current: ParsedMonth, delta: -1 | 1): string {
  const nextMonth = current.month + delta;
  if (nextMonth < 1) {
    return formatYearMonth(current.year - 1, 12);
  }
  if (nextMonth > 12) {
    return formatYearMonth(current.year + 1, 1);
  }
  return formatYearMonth(current.year, nextMonth);
}

export function MonthPicker({
  value,
  onChange,
  locale,
  label,
  labels,
  disabled = false,
}: MonthPickerProps) {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const parsed = parseYearMonth(value);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => parsed?.year ?? currentYear);

  const displayText = useMemo(() => {
    if (!parsed) return "";
    const formatted = new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    }).format(new Date(parsed.year, parsed.month - 1, 1));
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }, [locale, parsed]);

  const monthNames = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { month: "short" });
    return Array.from({ length: 12 }, (_, index) => {
      const name = formatter.format(new Date(2026, index, 1));
      return name.charAt(0).toUpperCase() + name.slice(1);
    });
  }, [locale]);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setViewYear(parsed?.year ?? currentYear);
    }
    setOpen(nextOpen);
  }

  function handleSelectMonth(month: number) {
    onChange(formatYearMonth(viewYear, month));
    setOpen(false);
  }

  function handleSelectCurrentMonth() {
    onChange(formatYearMonth(currentYear, currentMonth));
    setOpen(false);
  }

  return (
    <div className="inline-flex h-9 items-center rounded-lg border border-border bg-card">
      <button
        type="button"
        aria-label={labels.previousMonth}
        disabled={disabled || !parsed}
        onClick={() => parsed && onChange(stepYearMonth(parsed, -1))}
        className="inline-flex h-full w-8 items-center justify-center rounded-l-[7px] border-r border-border text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:z-10 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </button>

      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            aria-label={displayText ? `${label}: ${displayText}` : label}
            className="inline-flex h-full min-w-[11rem] items-center justify-center gap-2 px-3 text-sm font-medium tabular-nums text-foreground transition-colors hover:bg-surface-hover focus-visible:z-10 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Calendar
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
            <span className="truncate">{displayText || label}</span>
            <ChevronDown
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground/70"
            />
          </button>
        </PopoverTrigger>

        <PopoverContent align="end" className="w-64 p-3">
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={labels.previousYear}
              onClick={() => setViewYear((y) => y - 1)}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <span className="text-sm font-semibold tabular-nums text-foreground">
              {viewYear}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={labels.nextYear}
              onClick={() => setViewYear((y) => y + 1)}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>

          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {monthNames.map((monthName, index) => {
              const monthNumber = index + 1;
              const isSelected =
                parsed?.year === viewYear && parsed?.month === monthNumber;
              const isCurrent =
                currentYear === viewYear && currentMonth === monthNumber;

              return (
                <button
                  key={monthNumber}
                  type="button"
                  onClick={() => handleSelectMonth(monthNumber)}
                  aria-pressed={isSelected}
                  className={cn(
                    "h-8 rounded-md text-xs transition-colors focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-ring",
                    isSelected
                      ? "bg-accent text-accent-foreground font-semibold ring-1 ring-inset ring-accent-foreground/65"
                      : isCurrent
                        ? "border border-border bg-muted/40 font-medium text-foreground hover:bg-surface-hover"
                        : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                  )}
                >
                  {monthName}
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-end border-t border-border pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={handleSelectCurrentMonth}
            >
              {labels.currentMonth}
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      <button
        type="button"
        aria-label={labels.nextMonth}
        disabled={disabled || !parsed}
        onClick={() => parsed && onChange(stepYearMonth(parsed, 1))}
        className="inline-flex h-full w-8 items-center justify-center rounded-r-[7px] border-l border-border text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:z-10 focus-visible:outline-solid focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
