"use client";

import { pillStyles } from "@/components/ui/pill-styles";
import * as React from "react";
import { cn } from "@/lib/utils";

export interface PillTabsListProps extends React.HTMLAttributes<HTMLDivElement> {
  surface?: "card" | "muted";
}

function PillTabsList({
  surface = "card",
  className,
  ...props
}: PillTabsListProps) {
  return (
    <div
      role="tablist"
      className={cn(
        "no-scrollbar relative flex w-full max-w-full items-center gap-1 overflow-x-auto",
        surface === "muted"
          ? "border-b bg-muted/30 p-2"
          : "rounded-xl border border-border bg-card p-1",
        className,
      )}
      {...props}
    />
  );
}

export interface PillTabsTriggerProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean;
}

const PillTabsTrigger = React.forwardRef<HTMLButtonElement, PillTabsTriggerProps>(
  ({ active, className, children, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      role="tab"
      aria-selected={active}
      className={cn(
        "relative inline-flex min-h-9 [@media(pointer:coarse)]:min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm whitespace-nowrap font-medium",
        pillStyles(active),
        className,
      )}
      {...props}
    >
      {children}
    </button>
  ),
);
PillTabsTrigger.displayName = "PillTabsTrigger";

export { PillTabsList, PillTabsTrigger };
