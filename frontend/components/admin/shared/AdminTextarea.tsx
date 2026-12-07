"use client";
import { useId, type ComponentProps } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export interface AdminTextareaProps
  extends Omit<ComponentProps<typeof Textarea>, "id"> {
  id?: string;
  label: string;
  hint?: string;
  error?: string;
  showCount?: boolean;
  containerClassName?: string;
}

export function AdminTextarea({
  id: idProp,
  label,
  hint,
  error,
  showCount = false,
  containerClassName,
  className,
  rows = 4,
  maxLength,
  value,
  required,
  ...props
}: AdminTextareaProps) {
  const autoId = useId();
  const id = idProp ?? autoId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const { intlTag } = useLocale();

  const currentLength =
    typeof value === "string" ? value.length : String(value ?? "").length;
  const displayCount = showCount || typeof maxLength === "number";
  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);

  return (
    <div className={cn("space-y-2", containerClassName)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>
          {label}
          {required ? (
            <span aria-hidden="true" className="ml-0.5 text-destructive">
              *
            </span>
          ) : null}
        </Label>
        {displayCount && maxLength ? (
          <span className="text-xs tabular-nums text-muted-foreground">
            {formatNum(currentLength)} / {formatNum(maxLength)}
          </span>
        ) : null}
      </div>

      <Textarea
        id={id}
        rows={rows}
        maxLength={maxLength}
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [hint ? hintId : null, error ? errorId : null]
            .filter(Boolean)
            .join(" ") || undefined
        }
        className={cn("min-h-24 max-h-48 overflow-y-auto", className)}
        {...props}
      />

      {hint ? (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
