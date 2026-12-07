"use client";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { QuestionType } from "@/types/admin-assessments";

const TYPE_STYLES: Record<QuestionType, string> = {
  SINGLE_CHOICE:
    "border-sky-500/20 bg-sky-500/12 text-sky-700 dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-sky-300",
  MULTIPLE_CHOICE:
    "border-purple-500/20 bg-purple-500/12 text-purple-700 dark:border-purple-400/25 dark:bg-purple-500/20 dark:text-purple-300",
  BOOLEAN:
    "border-emerald-500/20 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/20 dark:text-emerald-300",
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
