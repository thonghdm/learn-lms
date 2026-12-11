import { ButtonLoading } from "@/components/ui/loading";
import { Clock3, LogOut, Save, Send } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { formatClock } from "@/components/learner/assessment/draft-storage";
import type { ActiveExamSession } from "./useExamSession";

export function ExamRoomHeader({
  a,
  ex,
  detail,
  submitting,
  setSubmitDialogOpen,
  setExitDialogOpen,
  remainingSeconds,
  liveElapsedSeconds,
  answeredCount,
  isCriticalTime,
  isWarningTime,
  progressPercent,
}: Pick<
  ActiveExamSession,
  | "a"
  | "ex"
  | "detail"
  | "submitting"
  | "setSubmitDialogOpen"
  | "setExitDialogOpen"
  | "remainingSeconds"
  | "liveElapsedSeconds"
  | "answeredCount"
  | "isCriticalTime"
  | "isWarningTime"
  | "progressPercent"
>) {
  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
      <div className="container-page flex h-16 max-w-6xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => setExitDialogOpen(true)}
            className="shrink-0 gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <LogOut aria-hidden="true" className="size-4" />
            <span className="hidden sm:inline">{ex.exitExam}</span>
          </Button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
                {detail.title}
              </h1>
              <Badge
                variant="outline"
                className="hidden shrink-0 sm:inline-flex"
              >
                {ex.attemptNumber(detail.attempts.length + 1)}
              </Badge>
            </div>
            <p className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
              <Save aria-hidden="true" className="size-3 text-success" />
              <span>{ex.draftSaved}</span>
              <span>·</span>
              <span className="tabular-nums">
                {a.answeredProgress(answeredCount, detail.questions.length)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {remainingSeconds !== null ? (
            <div
              role="timer"
              aria-live="polite"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums sm:text-sm",
                isCriticalTime
                  ? "animate-pulse border-destructive/50 bg-destructive-soft text-destructive"
                  : isWarningTime
                    ? "border-warning/50 bg-warning-soft text-warning"
                    : "border-primary/25 bg-accent text-primary",
              )}
            >
              <Clock3 aria-hidden="true" className="size-4" />
              <span>{formatClock(remainingSeconds)}</span>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-xl border bg-muted/50 px-3 py-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
              <Clock3 aria-hidden="true" className="size-3.5" />
              <span>
                {ex.elapsedTime}: {formatClock(liveElapsedSeconds)}
              </span>
            </div>
          )}

          <ButtonLoading
            type="button"
            size="sm"
            loading={submitting}
            loadingText={a.submittingTest}
            onClick={() => setSubmitDialogOpen(true)}
            className="rounded-xl font-semibold"
          >
            <Send aria-hidden="true" className="size-3.5" />
            <span className="hidden sm:inline">{ex.reviewAndSubmit}</span>
            <span className="sm:hidden">{a.submitTest}</span>
          </ButtonLoading>
        </div>
      </div>
      <Progress
        value={progressPercent}
        aria-label={a.answeredProgress(answeredCount, detail.questions.length)}
        className="h-1 rounded-none"
      />
    </header>
  );
}
