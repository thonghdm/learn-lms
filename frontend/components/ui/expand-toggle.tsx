"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const sizeClasses = {
  xs: { box: "size-4.5", icon: "size-2.5" },
  sm: { box: "size-5", icon: "size-3" },
} as const;

export type ExpandToggleSize = keyof typeof sizeClasses;

function expandBoxClass(expanded: boolean, size: ExpandToggleSize) {
  return cn(
    "inline-flex shrink-0 items-center justify-center rounded-full border transition-colors",
    sizeClasses[size].box,
    expanded
      ? "border-primary/40 bg-primary/10 text-primary"
      : "border-border bg-card text-muted-foreground group-hover:border-primary/40 group-hover:text-primary hover:border-primary/40 hover:text-primary",
  );
}

/**
 * Compact circular expand/collapse indicator for use inside an outer `<button>`.
 */
export function ExpandChevron({
  expanded,
  size = "sm",
  className,
}: {
  expanded: boolean;
  size?: ExpandToggleSize;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(expandBoxClass(expanded, size), className)}
    >
      <ChevronRight
        aria-hidden="true"
        className={cn(
          "transition-transform duration-150",
          sizeClasses[size].icon,
          expanded && "rotate-90",
        )}
      />
    </span>
  );
}

/**
 * Compact circular expand/collapse button for standalone row/tree toggles.
 */
export function ExpandToggleButton({
  expanded,
  size = "sm",
  className,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  expanded: boolean;
  size?: ExpandToggleSize;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      className={cn(
        expandBoxClass(expanded, size),
        "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <ChevronRight
        aria-hidden="true"
        className={cn(
          "transition-transform duration-150",
          sizeClasses[size].icon,
          expanded && "rotate-90",
        )}
      />
    </button>
  );
}
