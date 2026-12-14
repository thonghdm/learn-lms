import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { ExamNavigator } from "@/components/learner/assessment/ExamNavigator";
import type { ActiveExamSession } from "./useExamSession";

export function ExamMobileControls({
  d,
  ex,
  detail,
  answers,
  flaggedIds,
  setCurrentPage,
  paletteFilter,
  setPaletteFilter,
  submitting,
  setSubmitDialogOpen,
  mobilePaletteOpen,
  setMobilePaletteOpen,
  flaggedSet,
  totalPages,
  safePage,
  visibleQuestionIds,
  jumpToQuestionIndex,
  jumpNextMatching,
  answeredCount,
}: Pick<
  ActiveExamSession,
  | "d"
  | "ex"
  | "detail"
  | "answers"
  | "flaggedIds"
  | "setCurrentPage"
  | "paletteFilter"
  | "setPaletteFilter"
  | "submitting"
  | "setSubmitDialogOpen"
  | "mobilePaletteOpen"
  | "setMobilePaletteOpen"
  | "flaggedSet"
  | "totalPages"
  | "safePage"
  | "visibleQuestionIds"
  | "jumpToQuestionIndex"
  | "jumpNextMatching"
  | "answeredCount"
>) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={ex.prevPage}
          disabled={safePage <= 1}
          onClick={() => {
            setCurrentPage((p) => Math.max(1, p - 1));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
        </Button>

        <Sheet open={mobilePaletteOpen} onOpenChange={setMobilePaletteOpen}>
          <SheetTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 gap-2 font-semibold tabular-nums"
            >
              <LayoutGrid aria-hidden="true" className="size-4 text-muted-foreground" />
              {ex.openPaletteMobile(
                answeredCount,
                detail.questions.length,
                flaggedIds.length,
              )}
            </Button>
          </SheetTrigger>
          <SheetContent
            closeLabel={d.imageViewer.close}
            className="w-[330px] p-4"
          >
            <SheetHeader className="pb-2">
              <SheetTitle>{ex.paletteTitle}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto pt-3">
              <ExamNavigator
                mode="taking"
                detail={detail}
                questions={detail.questions}
                answers={answers}
                flaggedIds={flaggedSet}
                visibleQuestionIds={visibleQuestionIds}
                paletteFilter={paletteFilter}
                onPaletteFilterChange={(next) => {
                  setPaletteFilter(next);
                  setCurrentPage(1);
                }}
                onJumpToQuestion={jumpToQuestionIndex}
                onJumpNextUnanswered={() =>
                  jumpNextMatching((qId) => (answers[qId]?.length ?? 0) === 0)
                }
                onJumpNextFlagged={() =>
                  jumpNextMatching((qId) => flaggedSet.has(qId))
                }
                onOpenSubmitDialog={() => {
                  setMobilePaletteOpen(false);
                  setSubmitDialogOpen(true);
                }}
                submitting={submitting}
              />
            </div>
          </SheetContent>
        </Sheet>

        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={ex.nextPage}
          disabled={safePage >= totalPages}
          onClick={() => {
            setCurrentPage((p) => Math.min(totalPages, p + 1));
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          <ChevronRight aria-hidden="true" className="size-4" />
        </Button>
      </div>
    </div>
  );
}
