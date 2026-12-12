"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  countTone?: "warning";
  icon?: ReactNode;
  ariaLabel?: string;
  iconOnly?: boolean;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedControlOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      data-slot="segmented-control"
      aria-label={ariaLabel}
      className={cn(
        "no-scrollbar inline-flex w-fit min-w-0 max-w-full items-center gap-0.5 overflow-x-auto",
        className,
      )}
    >
      {options.map((option) => {
        const active = value === option.value;
        const itemDisabled = disabled || option.disabled;
        return (
          <button
            key={option.value}
            type="button"
            disabled={itemDisabled}
            aria-pressed={active}
            aria-label={option.ariaLabel ?? (option.iconOnly ? option.label : undefined)}
            title={option.iconOnly ? option.label : undefined}
            onClick={() => onValueChange(option.value)}
            className={cn(
              "inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 [&_svg]:pointer-events-none [&_svg]:shrink-0",
              active
                ? "bg-accent text-accent-foreground ring-1 ring-inset ring-accent-foreground/65"
                : "text-muted-foreground enabled:hover:bg-surface-hover enabled:hover:text-foreground",
            )}
          >
            {option.icon ?? null}
            {option.iconOnly ? null : <span>{option.label}</span>}
            {option.count !== undefined ? (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums",
                  active
                    ? "bg-accent-foreground/15 text-accent-foreground"
                    : option.countTone === "warning"
                      ? "bg-warning-soft text-warning"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {option.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
