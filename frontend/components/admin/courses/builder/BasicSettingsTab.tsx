"use client";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";
import { settingsFor, hasUnsavedChanges } from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import { CourseSettingsFields } from "./CourseSettingsFields";
import { FormActions, panelClass } from "./BuilderUI";
export function BasicSettingsTab({
  course,
  onSaved,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const [initial] = useState(() => settingsFor(course));
  const [value, setValue] = useState(initial);
  const { busy, run } = useBuilderMutation();
  useDirtyForm(hasUnsavedChanges(initial, value), onDirtyChange);
  return (
    <form
      className={`${panelClass} space-y-5`}
      onSubmit={async (e) => {
        e.preventDefault();
        if (value.imageUrl && !IMAGE_URL_REGEX.test(value.imageUrl)) {
          toast.error(t.courses.modal.validation.imageUrlInvalid);
          return;
        }
        if (await run(() => api.patch(`/admin/courses/${course.id}`, value)))
          onSaved();
      }}
    >
      <p className="text-sm text-muted-foreground">
        <Badge variant="secondary">
          {t.courseBuilder.delivery[course.deliveryMode]}
        </Badge>{" "}
        {t.courseBuilder.immutableHint}
      </p>
      <fieldset disabled={busy} className="space-y-5">
        <CourseSettingsFields value={value} onChange={setValue} />
        <FormActions busy={busy} />
      </fieldset>
    </form>
  );
}
