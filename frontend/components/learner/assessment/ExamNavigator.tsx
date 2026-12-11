"use client";

import { ButtonLoading } from "@/components/ui/loading";
import { Flag, HelpCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentQuestion,
  LearnerAssessmentSubmitResult,
} from "@/types/learner-dashboard";
import type { PaletteFilter, ReviewFilter } from "./types";

interface TakingNavigatorProps {
  mode: "taking";
  detail: LearnerAssessmentDetail;
  questions: LearnerAssessmentQuestion[];
  answers: Record<string, number[]>;
  flaggedIds: Set<string>;
  visibleQuestionIds: Set<string>;
  paletteFilter: PaletteFilter;
  onPaletteFilterChange: (filter: PaletteFilter) => void;
  onJumpToQuestion: (index: number) => void;
  onJumpNextUnanswered: () => void;
  onJumpNextFlagged: () => void;
  onOpenSubmitDialog: () => void;
  submitting: boolean;
}

interface ReviewNavigatorProps {
  mode: "review";
  questions: LearnerAssessmentQuestion[];
  result: LearnerAssessmentSubmitResult;
  resultMap: Map<string, LearnerAssessmentSubmitResult["results"][number]>;
  visibleQuestionIds: Set<string>;
  reviewFilter: ReviewFilter;
  onReviewFilterChange: (filter: ReviewFilter) => void;
  onJumpToQuestion: (index: number) => void;
}

export type ExamNavigatorProps = TakingNavigatorProps | ReviewNavigatorProps;

export function ExamNavigator(props: ExamNavigatorProps) {
  const { t } = useLocale();
  const a = t.learningCenter.assessments;
  const ex = a.exam;

  if (props.mode === "taking") {
    const {
      detail,
      questions,
      answers,
      flaggedIds,
      visibleQuestionIds,
      paletteFilter,
      onPaletteFilterChange,
      onJumpToQuestion,
      onJumpNextUnanswered,
      onJumpNextFlagged,
      onOpenSubmitDialog,
      submitting,
    } = props;

    const total = questions.length;
    const answeredCount = questions.filter(
      (q) => (answers[q.id]?.length ?? 0) > 0,
    ).length;
    const unansweredCount = total - answeredCount;
    const flaggedCount = questions.filter((q) => flaggedIds.has(q.id)).length;
    const percent = total > 0 ? Math.round((answeredCount / total) * 100) : 0;

    return (
      <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-xs">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-foreground">
              {ex.paletteTitle}
            </h2>
            <span className="text-xs font-semibold tabular-nums text-primary">
              {answeredCount}/{total}
            </span>
          </div>
          <Progress value={percent} aria-label={a.answeredProgress(answeredCount, total)} />
        </div>

        {/* 3 Compact Counters */}
        <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
          <div className="rounded-lg bg-accent/60 px-2 py-1.5">
            <p className="font-bold tabular-nums text-primary">{answeredCount}</p>
            <p className="truncate text-muted-foreground">{ex.answeredCountLabel}</p>
          </div>
          <div className="rounded-lg bg-muted/60 px-2 py-1.5">
            <p className="font-bold tabular-nums text-foreground">{unansweredCount}</p>
            <p className="truncate text-muted-foreground">{ex.unansweredCountLabel}</p>
          </div>
          <div className="rounded-lg bg-warning-soft/70 px-2 py-1.5">
            <p className="font-bold tabular-nums text-warning">{flaggedCount}</p>
            <p className="truncate text-warning">{ex.flaggedCountLabel}</p>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/50 p-1">
          {(
            [
              { key: "ALL", label: ex.filterAll(total) },
              { key: "UNANSWERED", label: ex.filterUnanswered(unansweredCount) },
              { key: "FLAGGED", label: ex.filterFlagged(flaggedCount) },
            ] as const
          ).map((item) => {
            const active = paletteFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onPaletteFilterChange(item.key)}
                className={cn(
                  "truncate rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* 5-Column Numbered Grid */}
        <div className="grid max-h-64 grid-cols-5 gap-2 overflow-y-auto p-0.5">
          {questions.map((q, idx) => {
            const isAnswered = (answers[q.id]?.length ?? 0) > 0;
            const isFlagged = flaggedIds.has(q.id);
            const isVisible = visibleQuestionIds.has(q.id);
            const stateDesc = [
              ex.questionOf(idx + 1, total),
              isAnswered ? ex.answeredTag : ex.unansweredTag,
              isFlagged ? ex.flaggedQuestion : "",
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <button
                key={q.id}
                type="button"
                aria-label={stateDesc}
                aria-current={isVisible ? "step" : undefined}
                onClick={() => onJumpToQuestion(idx)}
                className={cn(
                  "relative flex h-9 items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isVisible && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                  isAnswered
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:border-primary/50 hover:bg-muted/50",
                  isFlagged && !isAnswered && "border-warning/70 bg-warning-soft/50 text-warning",
                )}
              >
                {idx + 1}
                {isFlagged ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 size-2.5 rounded-full border-2 border-card bg-warning"
                  />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Quick Jump Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={unansweredCount === 0}
            onClick={onJumpNextUnanswered}
            className="h-8 justify-start gap-1.5 truncate px-2.5 text-[11px]"
          >
            <HelpCircle aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">{ex.jumpNextUnanswered}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={flaggedCount === 0}
            onClick={onJumpNextFlagged}
            className="h-8 justify-start gap-1.5 truncate px-2.5 text-[11px]"
          >
            <Flag aria-hidden="true" className="size-3.5 shrink-0 text-warning" />
            <span className="truncate">{ex.jumpNextFlagged}</span>
          </Button>
        </div>

        {/* Compact Rules Strip */}
        <div className="space-y-1 rounded-xl border border-border/70 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">
          {detail.graded ? (
            <p className="font-medium text-foreground/85">
              {a.passScore(detail.passScore, detail.totalPoints)}
            </p>
          ) : (
            <p>{ex.ungradedBadge}</p>
          )}
          <p>{t.assessments.revealRules[detail.answerRevealRule].label}</p>
          {!detail.allowRetake && detail.remainingAttempts !== undefined && detail.remainingAttempts !== null ? (
            <p>{ex.attemptsLeft(detail.remainingAttempts, detail.maxAttempts ?? 1)}</p>
          ) : null}
        </div>

        {/* Submit CTA */}
        <ButtonLoading
          type="button"
          className="w-full rounded-xl font-semibold"
          loading={submitting} loadingText={a.submittingTest}
          onClick={onOpenSubmitDialog}
        >
          <Send aria-hidden="true" className="size-4" />
          {ex.reviewAndSubmit}
        </ButtonLoading>
      </div>
    );
  }

  // Review mode navigator
  const {
    questions,
    result,
    resultMap,
    visibleQuestionIds,
    reviewFilter,
    onReviewFilterChange,
    onJumpToQuestion,
  } = props;

  const total = questions.length;
  const correctCount = result.revealAnswers
    ? questions.filter((q) => resultMap.get(q.id)?.correct === true).length
    : 0;
  const incorrectCount = result.revealAnswers
    ? questions.filter((q) => resultMap.get(q.id)?.correct === false).length
    : 0;
  const unansweredCount = questions.filter(
    (q) => (resultMap.get(q.id)?.selectedIndices.length ?? 0) === 0,
  ).length;

  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-foreground">{ex.paletteTitle}</h2>
        <span className="text-xs font-semibold tabular-nums text-muted-foreground">
          {total}
        </span>
      </div>

      {result.revealAnswers ? (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/50 p-1">
          {(
            [
              { key: "ALL", label: ex.filterAll(total) },
              { key: "CORRECT", label: ex.filterCorrect(correctCount) },
              { key: "INCORRECT", label: ex.filterIncorrect(incorrectCount) },
              { key: "UNANSWERED", label: ex.filterUnanswered(unansweredCount) },
            ] as const
          ).map((item) => {
            const active = reviewFilter === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onReviewFilterChange(item.key)}
                className={cn(
                  "truncate rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="grid max-h-64 grid-cols-5 gap-2 overflow-y-auto p-0.5">
        {questions.map((q, idx) => {
          const item = resultMap.get(q.id);
          const hasSelection = (item?.selectedIndices.length ?? 0) > 0;
          const isVisible = visibleQuestionIds.has(q.id);

          return (
            <button
              key={q.id}
              type="button"
              aria-current={isVisible ? "step" : undefined}
              onClick={() => onJumpToQuestion(idx)}
              className={cn(
                "flex h-9 items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isVisible && "ring-2 ring-primary ring-offset-2 ring-offset-card",
                result.revealAnswers &&
                  item?.correct === true &&
                  "border-success bg-success text-success-foreground",
                result.revealAnswers &&
                  item?.correct === false &&
                  "border-destructive bg-destructive text-destructive-foreground",
                !result.revealAnswers &&
                  hasSelection &&
                  "border-primary/50 bg-accent text-primary",
                !hasSelection &&
                  !result.revealAnswers &&
                  "border-border bg-background text-muted-foreground",
              )}
            >
              {idx + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
