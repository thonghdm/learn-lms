"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import api from "@/lib/api";
import { settingsFor, hasUnsavedChanges } from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { stripHtmlToText } from "@/lib/html-text";
import { useLocale } from "@/lib/i18n/use-locale";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import { CourseSettingsFields } from "./CourseSettingsFields";

export function BasicSettingsTab({
  course,
  onSaved,
  onClose,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const [initial] = useState(() => settingsFor(course));
  const [value, setValue] = useState(initial);
  const { busy, run } = useBuilderMutation();
  useDirtyForm(hasUnsavedChanges(initial, value), onDirtyChange);

  return (
    <form
      className="@container w-full min-w-0 overflow-hidden rounded-xl border bg-card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.title.trim() || !stripHtmlToText(value.description)) {
          toast.error(t.common.admin.required);
          return;
        }
        if (
          value.trainingHours != null &&
          (!Number.isFinite(value.trainingHours) ||
            value.trainingHours < 0.01 ||
            value.trainingHours > 10000 ||
            Math.abs(
              value.trainingHours * 100 - Math.round(value.trainingHours * 100),
            ) > 0.000001)
        ) {
          toast.error(t.offlineCourseAdmin.hoursInvalid);
          return;
        }
        if (value.imageUrl && !IMAGE_URL_REGEX.test(value.imageUrl)) {
          toast.error(t.courses.modal.validation.imageUrlInvalid);
          return;
        }
        if (await run(() => api.patch(`/admin/courses/${course.id}`, value)))
          onSaved();
      }}
    >
      {course.deliveryMode !== "OFFLINE" ? (
        <div className="border-b bg-muted/30 px-4 py-4 sm:px-8">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">
            {b.basicInfoTitle}
          </h2>
        </div>
      ) : null}

      <fieldset disabled={busy} className="min-w-0">
        <div className="px-4 py-6 sm:p-8">
            <CourseSettingsFields
              courseId={course.id}
              value={value}
              onChange={setValue}
              deliveryMode={course.deliveryMode}
            />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t bg-muted/30 px-4 py-4 sm:px-8">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            {t.common.admin.close}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? (
              <Spinner />
            ) : (
              <Check aria-hidden="true" className="size-4" />
            )}
            {busy ? t.common.admin.saving : b.saveChanges}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
