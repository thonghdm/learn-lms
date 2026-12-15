import { Archive, Check, RotateCcw } from "lucide-react";
import { Button, ButtonLoading } from "@/components/ui/button";
import type { HomeworkAssignmentEditorState } from "./useHomeworkAssignmentEditor";

export function HomeworkAssignmentActions({
  assignment,
  onCancelCreate,
  t,
  hw,
  busy,
  isCreating,
  isLegacyDefault,
  initial,
  setValue,
  submittingAction,
  dirty,
  handleArchive,
  structureProtected,
}: Pick<
  HomeworkAssignmentEditorState,
  | "assignment"
  | "onCancelCreate"
  | "t"
  | "hw"
  | "busy"
  | "isCreating"
  | "isLegacyDefault"
  | "initial"
  | "setValue"
  | "submittingAction"
  | "dirty"
  | "handleArchive"
> & { structureProtected?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3.5">
      <div>
        {!isCreating &&
        assignment &&
        !isLegacyDefault &&
        assignment.status !== "ARCHIVED" ? (
          <ButtonLoading
            loading={submittingAction === "archive"}
            loadingText={t.common.loading.saving}
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-destructive"
            disabled={
              busy || Boolean(structureProtected && assignment?.requiredForCompletion)
            }
            onClick={() => void handleArchive()}
          >
            <Archive aria-hidden="true" className="size-3.5" />
            {hw.multi.archiveButton}
          </ButtonLoading>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {isCreating ? (
          <Button
            type="button"
            variant="outline"
            disabled={
              busy || Boolean(structureProtected && assignment?.requiredForCompletion)
            }
            onClick={onCancelCreate}
          >
            {t.common.admin.cancel}
          </Button>
        ) : dirty ? (
          <Button
            type="button"
            variant="ghost"
            disabled={
              busy || Boolean(structureProtected && assignment?.requiredForCompletion)
            }
            onClick={() => setValue(initial)}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {t.courseAssignments.studio.actions.clear}
          </Button>
        ) : null}
        <ButtonLoading
          loading={submittingAction === "save"}
          loadingText={t.common.loading.saving}
          type="submit"
          disabled={busy}
        >
          <Check aria-hidden="true" className="size-4" />
          {isCreating ? hw.multi.createSubmit : hw.settings.saveButton}
        </ButtonLoading>
      </div>
    </div>
  );
}
