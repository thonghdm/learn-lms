"use client";

import { ButtonLoading, LoadingOverlay } from "@/components/ui/loading";
import { AlertTriangle, CheckCircle2, Flag, Send } from "lucide-react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";

interface SubmitConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  totalQuestions: number;
  answeredCount: number;
  unansweredNumbers: number[];
  flaggedNumbers: number[];
  isFinalAttempt: boolean;
  submitting: boolean;
  onJumpToQuestionNumber: (questionNumber: number) => void;
  onConfirmSubmit: () => void;
}

export function SubmitConfirmDialog({
  open,
  onOpenChange,
  totalQuestions,
  answeredCount,
  unansweredNumbers,
  flaggedNumbers,
  isFinalAttempt,
  submitting,
  onJumpToQuestionNumber,
  onConfirmSubmit,
}: SubmitConfirmDialogProps) {
  const { t } = useLocale();
  const ex = t.learningCenter.assessments.exam;

  const unansweredCount = unansweredNumbers.length;
  const flaggedCount = flaggedNumbers.length;

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!submitting) onOpenChange(next); }}>
      <AlertDialogContent className="sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{ex.confirmSubmitTitle}</AlertDialogTitle>
          <AlertDialogDescription>{ex.confirmSubmitDesc}</AlertDialogDescription>
        </AlertDialogHeader>

        {/* Completion Stats Summary */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl border bg-accent/45 px-3 py-2.5">
            <p className="text-lg font-bold tabular-nums text-primary">
              {answeredCount}/{totalQuestions}
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              {ex.answeredCountLabel}
            </p>
          </div>
          <div className="rounded-xl border bg-muted/40 px-3 py-2.5">
            <p className="text-lg font-bold tabular-nums text-foreground">
              {unansweredCount}
            </p>
            <p className="text-[11px] font-medium text-muted-foreground">
              {ex.unansweredCountLabel}
            </p>
          </div>
          <div className="rounded-xl border border-warning/30 bg-warning-soft/45 px-3 py-2.5">
            <p className="text-lg font-bold tabular-nums text-warning">
              {flaggedCount}
            </p>
            <p className="text-[11px] font-medium text-warning">
              {ex.flaggedCountLabel}
            </p>
          </div>
        </div>

        <div className="space-y-2.5 text-xs leading-relaxed">
          {unansweredCount === 0 && flaggedCount === 0 ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-success/30 bg-success-soft/40 px-3.5 py-2.5 text-success">
              <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
              <span className="font-medium">{ex.confirmSubmitAllDone}</span>
            </div>
          ) : null}

          {unansweredCount > 0 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-destructive/30 bg-destructive-soft/40 px-3.5 py-2.5 text-destructive">
              <div className="flex items-start gap-2">
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {ex.confirmUnansweredWarning(unansweredCount)}
                  </p>
                  <p className="font-mono text-[11px] opacity-90">
                    #{unansweredNumbers.slice(0, 8).join(", #")}
                    {unansweredNumbers.length > 8 ? "…" : ""}
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    onOpenChange(false);
                    onJumpToQuestionNumber(unansweredNumbers[0]);
                  }}
                  className="h-7 border-destructive/40 bg-background text-xs text-destructive hover:bg-destructive-soft"
                >
                  {ex.goToUnanswered}
                </Button>
              </div>
            </div>
          ) : null}

          {flaggedCount > 0 ? (
            <div className="flex flex-col gap-2 rounded-xl border border-warning/35 bg-warning-soft/50 px-3.5 py-2.5 text-warning">
              <div className="flex items-start gap-2">
                <Flag aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {ex.confirmFlaggedNotice(flaggedCount)}
                  </p>
                  <p className="font-mono text-[11px] opacity-90">
                    #{flaggedNumbers.slice(0, 8).join(", #")}
                    {flaggedNumbers.length > 8 ? "…" : ""}
                  </p>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => {
                    onOpenChange(false);
                    onJumpToQuestionNumber(flaggedNumbers[0]);
                  }}
                  className="h-7 border-warning/40 bg-background text-xs text-warning hover:bg-warning-soft"
                >
                  {ex.goToFlagged}
                </Button>
              </div>
            </div>
          ) : null}

          {isFinalAttempt ? (
            <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-muted/40 px-3.5 py-2.5 text-foreground">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-destructive"
              />
              <span className="font-medium">{ex.confirmFinalAttemptWarning}</span>
            </div>
          ) : null}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={submitting}>
            {ex.backToReview}
          </AlertDialogCancel>
          <ButtonLoading
            type="button"
            loading={submitting}
            loadingText={t.learningCenter.assessments.submittingTest}
            onClick={(e) => {
              e.preventDefault();
              onConfirmSubmit();
            }}
          >
            <Send aria-hidden="true" className="size-4" />
            {ex.confirmSubmitAction}
          </ButtonLoading>
        </AlertDialogFooter>
        <LoadingOverlay
          open={submitting}
          scope="fullscreen"
          blocking
          label={t.learningCenter.assessments.submittingTest}
          className="inset-auto top-1/2 left-1/2 h-dvh w-dvw -translate-x-1/2 -translate-y-1/2"
        />
      </AlertDialogContent>
    </AlertDialog>
  );
}
