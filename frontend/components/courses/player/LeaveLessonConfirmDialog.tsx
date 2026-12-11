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
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LeaveLessonConfirmDialog({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "router"
    | "d"
    | "pendingTargetLessonId"
    | "setPendingTargetLessonId"
    | "incompleteReason"
  >;
}) {
  const {
    courseId,
    router,
    d,
    pendingTargetLessonId,
    setPendingTargetLessonId,
    incompleteReason,
  } = player;
  return (
    <AlertDialog
      open={Boolean(pendingTargetLessonId)}
      onOpenChange={(open) => {
        if (!open) setPendingTargetLessonId(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{d.leaveIncompleteTitle}</AlertDialogTitle>
          <AlertDialogDescription>
            {d.leaveIncompleteDescription(incompleteReason)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{d.stayAndFinish}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              const targetId = pendingTargetLessonId;
              setPendingTargetLessonId(null);
              if (targetId) {
                router.push(`/courses/${courseId}/lessons/${targetId}`);
              }
            }}
          >
            {d.continueWithoutComplete}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
