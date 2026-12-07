"use client";
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EnterpriseSelect,
  EnterpriseState,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation, useCourseOptions } from "@/hooks/useCourseBuilder";
import { assignmentPolicies } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentPayload,
  CourseBuilderItem,
  LearningProgram,
} from "@/types/admin-course-builder";
import { FormActions, TextAreaField } from "./builder/BuilderUI";
import { AssignmentTargetsPicker } from "./AssignmentTargetsPicker";
export function AssignmentForm({
  mode,
  onClose,
  onSaved,
}: {
  mode: "course" | "program";
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const a = t.courseAssignments;
  const { busy, run } = useBuilderMutation();
  const courses = useAdminResource<CourseBuilderItem[]>(
    mode === "course" ? "/admin/courses" : null,
  );
  const programs = useCourseOptions<LearningProgram>(
    mode === "program" ? "/admin/programs" : null,
  );
  const [target, setTarget] = useState("");
  const [due, setDue] = useState("");
  const [value, setValue] = useState<AssignmentPayload>({
    targetType: "GROUP",
    orgUnitIds: [],
    roleIds: [],
    userIds: [],
    policy: "AUTO_ENROLL",
    note: "",
  });
  const options = (
    mode === "course" ? (courses.data ?? []) : programs.data
  ).map((item) => ({ value: item.id, label: item.title }));
  const resource = mode === "course" ? courses : programs;
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{a.createTitle}</DialogTitle>
          <DialogDescription>
            {mode === "course" ? a.course : a.program}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!target) {
              toast.error(t.common.admin.required);
              return;
            }
            if (
              !value.orgUnitIds.length &&
              !value.roleIds.length &&
              !value.userIds.length
            ) {
              toast.error(a.targetRequired);
              return;
            }
            if (
              await run(() =>
                api.post("/admin/course-assignments", {
                  ...value,
                  [mode === "course" ? "courseId" : "programId"]: target,
                  ...(due ? { dueAt: new Date(due).toISOString() } : {}),
                }),
              )
            )
              onSaved();
          }}
        >
          <fieldset disabled={busy} className="space-y-5">
            <EnterpriseState
              loading={resource.loading}
              error={resource.error}
              retry={resource.reload}
            >
              <EnterpriseSelect
                label={mode === "course" ? a.course : a.program}
                value={target}
                required
                searchable
                options={options}
                onValueChange={setTarget}
              />
            </EnterpriseState>
            <EnterpriseSelect
              label={a.target}
              value={value.targetType}
              options={[
                { value: "GROUP", label: a.group },
                { value: "INDIVIDUAL", label: a.individual },
              ]}
              onValueChange={(type) =>
                setValue({
                  ...value,
                  targetType: type as AssignmentPayload["targetType"],
                  orgUnitIds: [],
                  roleIds: [],
                })
              }
            />
            <AssignmentTargetsPicker value={value} onChange={setValue} />
            <div className="grid gap-4 sm:grid-cols-2">
              <EnterpriseSelect
                label={a.policy}
                value={value.policy}
                options={assignmentPolicies.map((policy) => ({
                  value: policy,
                  label: a.policies[policy],
                }))}
                onValueChange={(policy) =>
                  setValue({
                    ...value,
                    policy: policy as AssignmentPayload["policy"],
                  })
                }
              />
              <TextField
                id="assignment-due"
                label={t.courseBuilder.dueAt}
                type="datetime-local"
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </div>
            <TextAreaField
              label={a.note}
              maxLength={10000}
              value={value.note}
              onChange={(e) => setValue({ ...value, note: e.target.value })}
            />
            <FormActions busy={busy} />
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
