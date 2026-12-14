"use client";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { QuestionType } from "@/types/admin-assessments";

const TYPE_STYLES: Record<QuestionType, string> = {
  SINGLE_CHOICE: "border-info/30 bg-info-soft text-info",
  MULTIPLE_CHOICE:
    "border-accent-foreground/30 bg-accent text-accent-foreground",
  BOOLEAN: "border-success/30 bg-success-soft text-success",
};

export function QuestionTypeBadge({
  type,
  className,
}: {
  type: QuestionType;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-medium",
        TYPE_STYLES[type],
        className,
      )}
    >
      {t.assessments.questionTypes[type]}
    </span>
  );
}
