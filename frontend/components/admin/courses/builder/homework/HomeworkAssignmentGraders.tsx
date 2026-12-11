import { Badge } from "@/components/ui/badge";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { HomeworkGraderPicker } from "@/components/admin/courses/builder/homework/HomeworkGraderPicker";
import type { HomeworkAssignmentEditorState } from "./useHomeworkAssignmentEditor";

export function HomeworkAssignmentGraders({
  graders,
  gradersLoading,
  gradersError,
  onReloadGraders,
  b,
  hw,
  busy,
  value,
  set,
}: Pick<
  HomeworkAssignmentEditorState,
  | "graders"
  | "gradersLoading"
  | "gradersError"
  | "onReloadGraders"
  | "b"
  | "hw"
  | "busy"
  | "value"
  | "set"
>) {
  return (
    <section className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
          >
            3
          </span>
          <h3 className="text-sm font-semibold">{b.graders}</h3>
        </div>
        <Badge variant="secondary">
          {hw.graders.memberCount(value.graderIds.length)}
        </Badge>
      </div>

      <EnterpriseState
        loading={gradersLoading}
        error={gradersError}
        retry={onReloadGraders}
      >
        <HomeworkGraderPicker
          options={graders}
          value={value.graderIds}
          onChange={(ids) => set("graderIds", ids)}
          disabled={busy}
        />
      </EnterpriseState>
    </section>
  );
}
