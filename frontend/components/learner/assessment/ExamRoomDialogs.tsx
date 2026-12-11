import { LoadingOverlay } from "@/components/ui/loading";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SubmitConfirmDialog } from "@/components/learner/assessment/SubmitConfirmDialog";
import type { ActiveExamSession } from "./useExamSession";

export function ExamRoomDialogs({
  a,
  ex,
  detail,
  submitting,
  submitDialogOpen,
  setSubmitDialogOpen,
  exitDialogOpen,
  setExitDialogOpen,
  jumpToQuestionIndex,
  answeredCount,
  unansweredNumbers,
  flaggedNumbers,
  isFinalAttempt,
  confirmSubmit,
  leaveExam,
}: Pick<
  ActiveExamSession,
  | "a"
  | "ex"
  | "detail"
  | "submitting"
  | "submitDialogOpen"
  | "setSubmitDialogOpen"
  | "exitDialogOpen"
  | "setExitDialogOpen"
  | "jumpToQuestionIndex"
  | "answeredCount"
  | "unansweredNumbers"
  | "flaggedNumbers"
  | "isFinalAttempt"
  | "confirmSubmit"
  | "leaveExam"
>) {
  return (
    <>
      <LoadingOverlay
        open={submitting && !submitDialogOpen}
        scope="fullscreen"
        blocking
        label={a.submittingTest}
      />
      <SubmitConfirmDialog
        open={submitDialogOpen}
        onOpenChange={setSubmitDialogOpen}
        totalQuestions={detail.questions.length}
        answeredCount={answeredCount}
        unansweredNumbers={unansweredNumbers}
        flaggedNumbers={flaggedNumbers}
        isFinalAttempt={isFinalAttempt}
        submitting={submitting}
        onJumpToQuestionNumber={(qNum) => jumpToQuestionIndex(qNum - 1)}
        onConfirmSubmit={confirmSubmit}
      />

      <AlertDialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ex.exitConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {ex.exitConfirmDesc}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{ex.stayInExam}</AlertDialogCancel>
            <AlertDialogAction onClick={leaveExam}>
              {ex.leaveExam}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
