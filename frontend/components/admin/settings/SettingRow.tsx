"use client";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import styles from "./settings.module.css";

export function SettingRow({
  label,
  description,
  htmlFor,
  children,
}: {
  label: string;
  description?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1 sm:max-w-[52%]">
        {htmlFor ? (
          <Label htmlFor={htmlFor}>{label}</Label>
        ) : (
          <p className="text-sm font-medium">{label}</p>
        )}
        {description ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="min-w-0 sm:w-56 sm:shrink-0">{children}</div>
    </div>
  );
}

export function SettingsCard({
  title,
  icon: Icon,
  tone,
  badge,
  children,
}: {
  title: string;
  icon: LucideIcon;
  tone: "info" | "success" | "warning" | "protection";
  badge?: string;
  children: ReactNode;
}) {
  const color = {
    info: "bg-info-soft text-info",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
    protection: styles.protection,
  }[tone];
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        <span
          className={cn(
            "flex size-9 items-center justify-center rounded-xl",
            color,
          )}
        >
          <Icon aria-hidden className="size-5" />
        </span>
        <h2 className="flex-1 text-base font-semibold">{title}</h2>
        {badge ? (
          <Badge variant="outline" className={color}>
            {badge}
          </Badge>
        ) : null}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function SettingsSegments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex rounded-full border bg-muted/50 p-1"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-w-0 flex-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === option.value
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
