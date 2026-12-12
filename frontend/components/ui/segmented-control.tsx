"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedControlOption<T extends string> {
  value: T;
  label: string;
  count?: number;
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
  size?: "sm" | "default";
  surface?: "muted" | "card";
  disabled?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  size = "default",
  surface = "card",
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "no-scrollbar inline-flex max-w-full items-center overflow-x-auto rounded-lg border border-border p-[3px] [@media(pointer:coarse)]:h-auto",
        size === "sm" ? "h-9 gap-0.5" : "h-10 gap-1",
        surface === "muted" ? "bg-muted" : "bg-card",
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
              "relative inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap transition-[color,background-color,box-shadow,translate,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-safe:active:scale-[0.97] [&_svg]:pointer-events-none [&_svg]:shrink-0",
              size === "sm"
                ? option.iconOnly
                  ? "h-full w-7 px-0 text-xs [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                  : "h-full px-2.5 text-xs [@media(pointer:coarse)]:min-h-11"
                : option.iconOnly
                  ? "h-full w-8 px-0 text-sm [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11"
                  : "h-full px-3 text-xs sm:text-sm [@media(pointer:coarse)]:min-h-11",
              active
                ? "bg-accent font-semibold text-accent-foreground ring-1 ring-inset ring-accent-foreground/65"
                : "text-muted-foreground after:absolute after:inset-x-0 after:top-0 after:-bottom-px after:content-[''] hover:bg-surface-hover hover:text-foreground hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px",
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
