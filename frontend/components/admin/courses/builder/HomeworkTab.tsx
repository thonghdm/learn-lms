"use client";
import { useState } from "react";
import {
  EnterpriseState,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  useBuilderMutation,
  useCourseOptions,
  useDirtyForm,
} from "@/hooks/useCourseBuilder";
import { hasUnsavedChanges, localDateTime } from "@/lib/admin-course-builder";
import { userName } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { EnterpriseUser } from "@/types/admin-org-rbac";
import type {
  CourseBuilderDetail,
  HomeworkSettings,
} from "@/types/admin-course-builder";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import {
  FormActions,
  MultiPicker,
  panelClass,
} from "./BuilderUI";
export function HomeworkTab({
  course,
  onSaved,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const users = useCourseOptions<EnterpriseUser>("/admin/users?paginated=true");
  const { busy, run } = useBuilderMutation();
  const [initial] = useState<HomeworkSettings>(() => ({
    homeworkEnabled: course.homeworkEnabled,
    homeworkPrompt: course.homeworkPrompt ?? "",
    homeworkDueAt: localDateTime(course.homeworkDueAt),
    homeworkRequiredForCompletion: course.homeworkRequiredForCompletion,
    homeworkAllowResubmitBeforeReview: course.homeworkAllowResubmitBeforeReview,
    homeworkResubmitDays: course.homeworkResubmitDays,
    homeworkGraderIds: course.homeworkGraderIds,
  }));
  const [value, setValue] = useState(initial);
  useDirtyForm(hasUnsavedChanges(initial, value), onDirtyChange);
  const set = <K extends keyof HomeworkSettings>(
    key: K,
    next: HomeworkSettings[K],
  ) => setValue({ ...value, [key]: next });
  return (
    <form
      className={`${panelClass} space-y-5`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await run(() =>
            api.patch(`/admin/courses/${course.id}/homework`, {
              ...value,
              homeworkDueAt: value.homeworkDueAt
                ? new Date(value.homeworkDueAt).toISOString()
                : null,
            }),
          )
        )
          onSaved();
      }}
    >
      <fieldset disabled={busy} className="space-y-5">
        <ToggleField
          id="homework-enabled"
          label={b.homeworkEnabled}
          checked={value.homeworkEnabled}
          onChange={(v) => set("homeworkEnabled", v)}
        />
        <AdminRichTextEditor
          id="homework-prompt"
          label={b.homeworkPrompt}
          disabled={busy}
          value={value.homeworkPrompt ?? ""}
          onChange={(html) => set("homeworkPrompt", html)}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="homework-due"
            label={b.dueAt}
            type="datetime-local"
            value={value.homeworkDueAt ?? ""}
            onChange={(e) => set("homeworkDueAt", e.target.value)}
          />
          <TextField
            id="homework-days"
            label={b.resubmitDays}
            type="number"
            min={0}
            max={3650}
            step={1}
            required
            value={value.homeworkResubmitDays}
            onChange={(e) =>
              set("homeworkResubmitDays", Number(e.target.value))
            }
          />
        </div>
        <ToggleField
          id="homework-required"
          label={b.homeworkRequired}
          checked={value.homeworkRequiredForCompletion}
          onChange={(v) => set("homeworkRequiredForCompletion", v)}
        />
        <ToggleField
          id="homework-resubmit"
          label={b.allowResubmit}
          checked={value.homeworkAllowResubmitBeforeReview}
          onChange={(v) => set("homeworkAllowResubmitBeforeReview", v)}
        />
        <EnterpriseState
          loading={users.loading}
          error={users.error}
          retry={users.reload}
        >
          <MultiPicker
            label={b.graders}
            value={value.homeworkGraderIds}
            onChange={(v) => set("homeworkGraderIds", v)}
            options={users.data.map((user) => ({
              value: user.id,
              label: userName(user),
            }))}
          />
        </EnterpriseState>
        <FormActions busy={busy} />
      </fieldset>
    </form>
  );
}
