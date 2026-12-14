import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "./card";

export function KpiCard(
  props:
    | {
        variant: "metric";
        label: string;
        value: React.ReactNode;
        hint?: string;
      }
    | IconKpiProps,
) {
  if (props.variant === "metric") {
    return (
      <div className="min-w-0 space-y-2 rounded-xl border bg-card p-4 wrap-anywhere">
        <dt className="text-sm text-muted-foreground">{props.label}</dt>
        <dd className="text-2xl font-bold tabular-nums">{props.value}</dd>
        {props.hint && (
          <dd className="text-xs text-muted-foreground">{props.hint}</dd>
        )}
      </div>
    );
  }
  return <IconKpiCard {...props} />;
}

type IconKpiProps = {
  variant?: "icon";
  icon: LucideIcon;
  compact?: boolean;
  tone?: "neutral" | "destructive";
  label: string;
  value: string | number;
  suffix?: string;
  hint?: string;
};

function IconKpiCard({
  compact = false,
  icon: Icon,
  tone = "neutral",
  label,
  value,
  suffix,
  hint,
}: IconKpiProps) {
  return (
    <Card
      className={cn(
        "shadow-none",
        compact && "max-sm:rounded-none max-sm:border-0",
      )}
    >
      <CardContent
        className={cn(
          "flex flex-col justify-between sm:min-h-[6.75rem] sm:gap-2 sm:p-4",
          compact ? "min-h-16 gap-1 p-2.5" : "min-h-[4.75rem] gap-1.5 p-3",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <p
            title={label}
            className={cn(
              "font-semibold text-foreground",
              compact ? "text-[13px] sm:text-sm" : "truncate text-xs",
            )}
          >
            {label}
          </p>
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-lg sm:size-7",
              compact && "max-sm:hidden",
              tone === "destructive"
                ? "bg-destructive-soft text-destructive"
                : "bg-muted text-muted-foreground",
            )}
          >
            <Icon aria-hidden="true" className="size-3.5" />
          </span>
        </div>
        <div>
          <p className="text-xl font-bold tracking-tight text-foreground tabular-nums sm:text-2xl">
            {value}
            {suffix ? (
              <span className="ml-1 text-xs font-medium text-muted-foreground">
                {suffix}
              </span>
            ) : null}
          </p>
          {hint ? (
            <p
              title={hint}
              className={cn(
                "text-muted-foreground",
                compact
                  ? "sr-only sm:not-sr-only sm:mt-0.5 sm:text-xs"
                  : "mt-0.5 truncate text-[11px]",
              )}
            >
              {hint}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
