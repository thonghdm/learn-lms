import { ExamNavigator } from "@/components/learner/assessment/ExamNavigator";
import type { ActiveExamSession } from "./useExamSession";

export function ExamDesktopNavigator({
  detail,
  answers,
  setCurrentPage,
  paletteFilter,
  setPaletteFilter,
  submitting,
  setSubmitDialogOpen,
  flaggedSet,
  visibleQuestionIds,
  jumpToQuestionIndex,
  jumpNextMatching,
}: Pick<
  ActiveExamSession,
  | "detail"
  | "answers"
  | "setCurrentPage"
  | "paletteFilter"
  | "setPaletteFilter"
  | "submitting"
  | "setSubmitDialogOpen"
  | "flaggedSet"
  | "visibleQuestionIds"
  | "jumpToQuestionIndex"
  | "jumpNextMatching"
>) {
  return (
    <aside className="hidden lg:sticky lg:top-20 lg:block">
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
        onJumpNextFlagged={() => jumpNextMatching((qId) => flaggedSet.has(qId))}
        onOpenSubmitDialog={() => setSubmitDialogOpen(true)}
        submitting={submitting}
      />
    </aside>
  );
}
