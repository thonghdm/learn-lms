import { ButtonLoading } from "@/components/ui/loading";
import { ChevronLeft, ChevronRight, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ExamQuestionCard } from "@/components/learner/assessment/ExamQuestionCard";
import type { ActiveExamSession } from "./useExamSession";

export function ExamQuestionPages({
  ex,
  detail,
  answers,
  pageSize,
  setPageSize,
  setCurrentPage,
  paletteFilter,
  setPaletteFilter,
  submitting,
  setSubmitDialogOpen,
  flaggedSet,
  totalPages,
  safePage,
  pageItems,
  handleSelectOption,
  handleClearSelection,
  handleToggleFlag,
}: Pick<
  ActiveExamSession,
  | "ex"
  | "detail"
  | "answers"
  | "pageSize"
  | "setPageSize"
  | "setCurrentPage"
  | "paletteFilter"
  | "setPaletteFilter"
  | "submitting"
  | "setSubmitDialogOpen"
  | "flaggedSet"
  | "totalPages"
  | "safePage"
  | "pageItems"
  | "handleSelectOption"
  | "handleClearSelection"
  | "handleToggleFlag"
>) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground tabular-nums">
            {ex.pageSummary(safePage, totalPages)}
          </span>
          {paletteFilter !== "ALL" ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setPaletteFilter("ALL");
                setCurrentPage(1);
              }}
              className="h-6 px-2 text-[11px] text-primary"
            >
              {ex.showAllQuestions}
            </Button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {ex.perPageLabel}:
          </span>
          <div className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 p-0.5">
            {([1, 5, 10] as const).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                  pageSize === size
                    ? "bg-card text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {ex.perPageOption(size)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {pageItems.length === 0 ? (
        <Card className="rounded-2xl">
          <CardContent className="space-y-3 py-12 text-center">
            <p className="text-sm text-muted-foreground">
              {paletteFilter === "UNANSWERED"
                ? ex.emptyFilterUnanswered
                : ex.emptyFilterFlagged}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPaletteFilter("ALL");
                setCurrentPage(1);
              }}
            >
              {ex.showAllQuestions}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {pageItems.map(({ question, index }) => (
            <ExamQuestionCard
              key={question.id}
              mode="taking"
              question={question}
              questionNumber={index + 1}
              totalQuestions={detail.questions.length}
              selectedIndices={answers[question.id] ?? []}
              flagged={flaggedSet.has(question.id)}
              disabled={submitting}
              onSelectOption={(optIdx) =>
                handleSelectOption(
                  question.id,
                  optIdx,
                  question.type === "MULTIPLE_CHOICE",
                )
              }
              onToggleFlag={() => handleToggleFlag(question.id)}
              onClearSelection={() => handleClearSelection(question.id)}
            />
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => {
            setCurrentPage((p) => Math.max(1, p - 1));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          {pageSize === 1 ? ex.prevQuestion : ex.prevPage}
        </Button>

        <span className="text-xs font-semibold tabular-nums text-muted-foreground">
          {ex.pageSummary(safePage, totalPages)}
        </span>

        {safePage < totalPages ? (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setCurrentPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            {pageSize === 1 ? ex.nextQuestion : ex.nextPage}
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        ) : (
          <ButtonLoading
            type="button"
            size="sm"
            loading={submitting}
            preserveWidth
            onClick={() => setSubmitDialogOpen(true)}
          >
            <Send aria-hidden="true" className="size-3.5" />
            {ex.reviewAndSubmit}
          </ButtonLoading>
        )}
      </div>

      <p className="hidden text-center text-[11px] text-muted-foreground lg:block">
        {ex.keyboardHint}
      </p>
    </div>
  );
}
