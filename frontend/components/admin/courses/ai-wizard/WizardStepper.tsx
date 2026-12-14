"use client";
import { Check } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export function WizardStepper({
  step,
  maxReachedStep,
  busy,
  onStepSelect,
}: {
  step: number;
  maxReachedStep: number;
  busy: boolean;
  onStepSelect: (step: number) => void;
}) {
  const { t } = useLocale();
  const s = t.aiWizard.steps;
  const items = [
    { number: 1, label: s.source },
    { number: 2, label: s.outline },
    { number: 3, label: s.content },
    { number: 4, label: s.quiz },
    { number: 5, label: s.finalize },
  ];

  return (
    <nav aria-label={s.ariaLabel} className="overflow-x-auto pb-1">
      <ol className="flex min-w-max items-center gap-2 border-b pb-3">
        {items.map((item) => {
          const isCurrent = step === item.number;
          const isCompleted = item.number < step;
          const isReachable = item.number <= maxReachedStep;
          const canClick = isReachable && !isCurrent && !busy;

          return (
            <li key={item.number} className="flex items-center">
              <button
                type="button"
                disabled={!canClick}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => canClick && onStepSelect(item.number)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                  isCurrent &&
                    "border-primary bg-primary/10 text-primary",
                  !isCurrent &&
                    isReachable &&
                    "border-border bg-card text-foreground hover:bg-surface-hover",
                  !isCurrent &&
                    !isReachable &&
                    "border-transparent bg-transparent text-muted-foreground opacity-60",
                  canClick ? "cursor-pointer" : "cursor-default",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "inline-flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                    isCurrent && "bg-primary text-primary-foreground",
                    isCompleted && "bg-success text-success-foreground",
                    !isCurrent &&
                      !isCompleted &&
                      "bg-muted text-muted-foreground",
                  )}
                >
                  {isCompleted ? <Check className="size-3.5" /> : item.number}
                </span>
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
