"use client";

import {
  BookOpen,
  Check,
  CheckCircle2,
  Eraser,
  Flag,
  Lightbulb,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerAssessmentQuestion,
  LearnerAssessmentSubmitResult,
} from "@/types/learner-dashboard";
import { optionLetter } from "./draft-storage";

interface ExamQuestionCardProps {
  mode: "taking" | "review";
  question: LearnerAssessmentQuestion;
  questionNumber: number;
  totalQuestions: number;
  selectedIndices: number[];
  flagged?: boolean;
  disabled?: boolean;
  revealAnswers?: boolean;
  reviewResult?: LearnerAssessmentSubmitResult["results"][number];
  onSelectOption?: (optionIndex: number) => void;
  onToggleFlag?: () => void;
  onClearSelection?: () => void;
}

export function ExamQuestionCard({
  mode,
  question,
  questionNumber,
  totalQuestions,
  selectedIndices,
  flagged = false,
  disabled = false,
  revealAnswers = false,
  reviewResult,
  onSelectOption,
  onToggleFlag,
  onClearSelection,
}: ExamQuestionCardProps) {
  const { t } = useLocale();
  const a = t.learningCenter.assessments;
  const ex = a.exam;

  const isMultiple = question.type === "MULTIPLE_CHOICE";
  const isBoolean = question.type === "BOOLEAN";
  const isReview = mode === "review";
  const hasSelection = selectedIndices.length > 0;

  const typeLabel =
    question.type === "MULTIPLE_CHOICE"
      ? ex.typeMultiple
      : question.type === "BOOLEAN"
        ? ex.typeBoolean
        : ex.typeSingle;

  const showCorrectBadge =
    isReview && revealAnswers && reviewResult?.correct !== undefined;

  return (
    <Card
      id={`exam-q-${question.id}`}
      className={cn(
        "scroll-mt-24 rounded-2xl border transition-colors",
        !isReview && flagged && "border-warning/50 bg-warning-soft/10",
        showCorrectBadge &&
          (reviewResult?.correct
            ? "border-success/40"
            : "border-destructive/40"),
      )}
    >
      <CardContent className="space-y-4 p-5 sm:p-6">
        {/* Card Header: Question index, type, points, flag/status */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-primary tabular-nums">
              {ex.questionOf(questionNumber, totalQuestions)}
            </span>
            <Badge variant="outline" className="font-medium">
              {typeLabel}
            </Badge>
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {showCorrectBadge && reviewResult?.earnedPoints !== undefined
                ? ex.pointsEarned(reviewResult.earnedPoints, question.points)
                : a.pointsLabel(question.points)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {!isReview && onToggleFlag ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={flagged}
                disabled={disabled}
                onClick={onToggleFlag}
                className={cn(
                  "h-8 gap-1.5 rounded-lg text-xs font-semibold transition-colors",
                  flagged
                    ? "border-warning/60 bg-warning-soft text-warning hover:bg-warning-soft/80 hover:text-warning"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Flag
                  aria-hidden="true"
                  className={cn("size-3.5", flagged && "fill-current")}
                />
                <span>{flagged ? ex.flaggedQuestion : ex.flagQuestion}</span>
              </Button>
            ) : null}

            {showCorrectBadge ? (
              <Badge variant={reviewResult?.correct ? "success" : "destructive"}>
                {reviewResult?.correct ? (
                  <CheckCircle2 aria-hidden="true" className="mr-1 size-3.5" />
                ) : (
                  <XCircle aria-hidden="true" className="mr-1 size-3.5" />
                )}
                {reviewResult?.correct ? a.correctAnswer : a.incorrectAnswer}
              </Badge>
            ) : isReview ? (
              <Badge variant={hasSelection ? "secondary" : "outline"}>
                {hasSelection ? ex.answeredTag : ex.unansweredTag}
              </Badge>
            ) : null}
          </div>
        </div>

        {/* Question Prompt */}
        <div className="space-y-1.5">
          <h2 className="max-w-[72ch] whitespace-pre-line text-base font-semibold leading-relaxed text-foreground">
            {question.prompt}
          </h2>
          {!isReview ? (
            <p className="text-xs text-muted-foreground">
              {isMultiple ? a.selectMultiple : a.selectOne}
            </p>
          ) : null}
        </div>

        {/* Answer Options */}
        <div
          className={cn(
            isBoolean ? "grid grid-cols-1 gap-2.5 sm:grid-cols-2" : "space-y-2.5",
          )}
          role={isMultiple ? "group" : "radiogroup"}
          aria-label={question.prompt}
        >
          {question.options.map((optionText, optIdx) => {
            const isSelected = selectedIndices.includes(optIdx);
            const isRevealedCorrect = Boolean(
              isReview &&
                revealAnswers &&
                reviewResult?.correctIndices?.includes(optIdx),
            );
            const isWrongSelected = Boolean(
              isReview &&
                revealAnswers &&
                isSelected &&
                reviewResult &&
                reviewResult.correct === false &&
                !isRevealedCorrect,
            );
            const isNeutralReviewSelected = Boolean(
              isReview && !revealAnswers && isSelected,
            );

            return (
              <button
                key={optIdx}
                type="button"
                role={isMultiple ? "checkbox" : "radio"}
                aria-checked={isSelected}
                disabled={isReview || disabled}
                onClick={() => onSelectOption?.(optIdx)}
                className={cn(
                  "group flex min-h-12 w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  !isReview &&
                    (isSelected
                      ? "border-primary bg-accent/70 font-medium text-foreground ring-1 ring-primary/35"
                      : "border-border bg-card text-foreground hover:border-primary/45 hover:bg-muted/40"),
                  isRevealedCorrect &&
                    "border-success bg-success-soft/45 font-medium text-foreground",
                  isWrongSelected &&
                    "border-destructive bg-destructive-soft/45 text-foreground",
                  isNeutralReviewSelected &&
                    "border-primary/60 bg-accent/50 font-medium text-foreground",
                  isReview &&
                    !isRevealedCorrect &&
                    !isWrongSelected &&
                    !isNeutralReviewSelected &&
                    "border-border/75 bg-card/60 text-muted-foreground",
                )}
              >
                {/* Radio/Checkbox Marker + Letter */}
                <span
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center border text-xs font-bold transition-colors tabular-nums",
                    isMultiple ? "rounded-md" : "rounded-full",
                    !isReview &&
                      (isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/35 bg-background text-muted-foreground group-hover:border-primary/60 group-hover:text-foreground"),
                    isRevealedCorrect &&
                      "border-success bg-success text-success-foreground",
                    isWrongSelected &&
                      "border-destructive bg-destructive text-destructive-foreground",
                    isNeutralReviewSelected &&
                      "border-primary bg-primary text-primary-foreground",
                    isReview &&
                      !isRevealedCorrect &&
                      !isWrongSelected &&
                      !isNeutralReviewSelected &&
                      "border-border bg-muted/40 text-muted-foreground",
                  )}
                >
                  {isSelected || isRevealedCorrect ? (
                    <Check aria-hidden="true" className="size-3.5" />
                  ) : (
                    optionLetter(optIdx)
                  )}
                </span>

                <span className="min-w-0 flex-1 leading-snug">
                  <span className="mr-1.5 font-semibold text-muted-foreground">
                    {optionLetter(optIdx)}.
                  </span>
                  <span>{optionText}</span>
                </span>

                {/* Review Badges */}
                {isReview && (isSelected || isRevealedCorrect) ? (
                  <span className="flex shrink-0 flex-wrap items-center gap-1">
                    {isSelected ? (
                      <Badge
                        variant={
                          isWrongSelected
                            ? "destructive"
                            : isRevealedCorrect
                              ? "success"
                              : "secondary"
                        }
                        className="text-[10px]"
                      >
                        {ex.yourChoiceBadge}
                      </Badge>
                    ) : null}
                    {isRevealedCorrect && !isSelected ? (
                      <Badge variant="success" className="text-[10px]">
                        {ex.correctChoiceBadge}
                      </Badge>
                    ) : null}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Taking Footer: Clear selection */}
        {!isReview && hasSelection && onClearSelection ? (
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={onClearSelection}
              className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Eraser aria-hidden="true" className="size-3.5" />
              {ex.clearSelection}
            </Button>
          </div>
        ) : null}

        {/* Review Explanation (only when revealAnswers is true) */}
        {isReview && revealAnswers && reviewResult?.explanation ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-info/25 bg-info-soft/45 px-4 py-3 text-xs leading-relaxed text-foreground">
            <Lightbulb
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-info"
            />
            <div>
              <span className="font-semibold text-info">
                {a.explanationLabel}:{" "}
              </span>
              <span>{reviewResult.explanation}</span>
            </div>
          </div>
        ) : null}

        {isReview && !revealAnswers && !hasSelection ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <BookOpen aria-hidden="true" className="size-3.5" />
            <span>{ex.unansweredTag}</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
