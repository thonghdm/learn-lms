import type { ReactNode } from "react";
import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-muted text-muted-foreground",
  warning: "bg-warning-soft text-warning",
  overdue: "bg-destructive-soft text-destructive",
};

export function DeadlineChip({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium", tones[tone])}>
      <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
      {children}
    </span>
  );
}
