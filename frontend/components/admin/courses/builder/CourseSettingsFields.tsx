"use client";
import { useId } from "react";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import {
  EnterpriseSelect,
  TextField,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Label } from "@/components/ui/label";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import {
  courseStatuses,
  enrollmentModes,
  languageOptions,
} from "@/lib/admin-course-builder";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseSettingsPayload } from "@/types/admin-course-builder";
import type { EnterpriseUser } from "@/types/admin-org-rbac";
import type { Tag } from "@/types/admin-tags-media";
import { MultiPicker, OptionsState, TextAreaField } from "./BuilderUI";
export function CourseSettingsFields({
  value,
  onChange,
  creation = false,
}: {
  value: CourseSettingsPayload;
  onChange: (value: CourseSettingsPayload) => void;
  creation?: boolean;
}) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const fields = t.courses.modal.fields;
  const id = useId();
  const tags = useCourseOptions<Tag>("/admin/tags");
  const users = useCourseOptions<EnterpriseUser>("/admin/users?paginated=true");
  const set = <K extends keyof CourseSettingsPayload>(
    key: K,
    next: CourseSettingsPayload[K],
  ) => onChange({ ...value, [key]: next });
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor={`${id}-cover`}>{fields.imageUrl}</Label>
        <CourseCoverInput
          id={`${id}-cover`}
          value={value.imageUrl}
          onValueChange={(v) => set("imageUrl", v)}
          placeholder={fields.imageUrlPlaceholder}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`${id}-title`}
          label={fields.title}
          required
          maxLength={200}
          value={value.title}
          onChange={(e) => set("title", e.target.value)}
        />
        <TextField
          id={`${id}-code`}
          label={fields.code}
          maxLength={50}
          pattern="[A-Za-z0-9._-]*"
          value={value.code}
          onChange={(e) => set("code", e.target.value)}
        />
      </div>
      <TextAreaField
        label={fields.description}
        required
        value={value.description}
        onChange={(e) => set("description", e.target.value)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id={`${id}-price`}
          label={fields.price}
          type="number"
          min={0}
          step="0.01"
          required
          value={value.price}
          onChange={(e) => set("price", Number(e.target.value))}
        />
        <OptionsState resource={users}>
          <EnterpriseSelect
            label={fields.instructor}
            required
            searchable
            value={value.instructorId}
            onValueChange={(v) => set("instructorId", v)}
            options={users.data.map((user) => ({
              value: user.id,
              label: userName(user),
            }))}
          />
        </OptionsState>
      </div>
      {!creation ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <EnterpriseSelect
              label={t.common.admin.status}
              value={value.status}
              onValueChange={(v) =>
                set("status", v as CourseSettingsPayload["status"])
              }
              options={courseStatuses.map((status) => ({
                value: status,
                label: t.courses.status[status],
              }))}
            />
            <EnterpriseSelect
              label={b.enrollmentMode}
              value={value.enrollmentMode}
              onValueChange={(v) =>
                set(
                  "enrollmentMode",
                  v as CourseSettingsPayload["enrollmentMode"],
                )
              }
              options={enrollmentModes.map((mode) => ({
                value: mode,
                label: b.enrollment[mode],
              }))}
            />
            <EnterpriseSelect
              label={b.language}
              value={value.primaryLanguage}
              onValueChange={(v) => set("primaryLanguage", v)}
              options={languageOptions(t.common.multiLang)}
            />
          </div>
          <ToggleField
            id={`${id}-certificate`}
            label={b.autoCertificate}
            checked={value.certificationEnabled}
            onChange={(v) => set("certificationEnabled", v)}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id={`${id}-template`}
              label={b.certificateTemplate}
              value={value.certificateTemplateId ?? ""}
              onChange={(e) =>
                set("certificateTemplateId", e.target.value || null)
              }
            />
            <TextField
              id={`${id}-survey`}
              label={b.surveyTemplate}
              value={value.surveyTemplateId ?? ""}
              onChange={(e) => set("surveyTemplateId", e.target.value || null)}
            />
          </div>
        </>
      ) : null}
      <OptionsState resource={tags}>
        <MultiPicker
          label={b.tags}
          value={value.tagIds}
          onChange={(v) => set("tagIds", v)}
          options={tags.data.map((tag) => ({
            value: tag.id,
            label: resolveMultiLang(tag.nameI18n, locale),
          }))}
        />
      </OptionsState>
    </div>
  );
}
