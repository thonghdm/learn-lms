"use client";
import { useId, useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import {
  ToggleField,
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { enrollmentModes } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CourseSettingsPayload,
  DeliveryMode,
} from "@/types/admin-course-builder";
import type {
  CertificateTemplate,
  SurveyTemplate,
} from "@/types/admin-settings";
import type { Tag } from "@/types/admin-tags-media";

const DEFAULT_TEMPLATE_VALUE = "__ORG_DEFAULT__";

export function CourseSettingsFields({
  value,
  onChange,
  creation = false,
  deliveryMode,
}: {
  value: CourseSettingsPayload;
  onChange: (value: CourseSettingsPayload) => void;
  creation?: boolean;
  deliveryMode?: DeliveryMode;
}) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const fields = t.courses.modal.fields;
  const id = useId();
  const tags = useCourseOptions<Tag>("/admin/tags");
  const certTemplates = useAdminResource<CertificateTemplate[]>(
    !creation && value.certificationEnabled
      ? "/admin/certificates/templates"
      : null,
  );
  const surveyTemplates = useAdminResource<SurveyTemplate[]>(
    "/admin/surveys/templates",
  );

  const [tagDraft, setTagDraft] = useState("");
  const [creatingTag, setCreatingTag] = useState(false);

  const set = <K extends keyof CourseSettingsPayload>(
    key: K,
    next: CourseSettingsPayload[K],
  ) => onChange({ ...value, [key]: next });

  const activeCertTemplates = (certTemplates.data ?? []).filter(
    (tpl) => tpl.status === "ACTIVE",
  );
  const activeSurveyTemplates = (surveyTemplates.data ?? []).filter(
    (tpl) => tpl.status === "ACTIVE",
  );

  const selectedTags = value.tagIds
    .map((tagId) => tags.data.find((tag) => tag.id === tagId))
    .filter((tag): tag is Tag => Boolean(tag));
  const availableTags = tags.data.filter(
    (tag) => !value.tagIds.includes(tag.id),
  );

  const addTagByName = async () => {
    const trimmed = tagDraft.trim();
    if (!trimmed || creatingTag) return;
    const existing = tags.data.find(
      (tag) =>
        resolveMultiLang(tag.nameI18n, locale).toLocaleLowerCase() ===
        trimmed.toLocaleLowerCase(),
    );
    if (existing) {
      if (!value.tagIds.includes(existing.id)) {
        set("tagIds", [...value.tagIds, existing.id]);
      }
      setTagDraft("");
      return;
    }
    setCreatingTag(true);
    try {
      const response = await api.post<Tag>("/admin/tags", {
        nameI18n: { vi: trimmed },
      });
      set("tagIds", [...value.tagIds, response.data.id]);
      setTagDraft("");
      tags.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setCreatingTag(false);
    }
  };

  return (
    <div className="space-y-6">
      {deliveryMode === "OFFLINE" ? (
        <ToggleField
          id={`${id}-attendance`}
          label={t.attendance.requireAttendance}
          checked={value.requireAttendanceForCompletion}
          onChange={(next) => set("requireAttendanceForCompletion", next)}
        />
      ) : null}
      <div className="space-y-2">
        <Label htmlFor={`${id}-cover`}>{fields.imageUrl}</Label>
        <CourseCoverInput
          id={`${id}-cover`}
          value={value.imageUrl}
          onValueChange={(v) => set("imageUrl", v)}
        />
      </div>

      <TextField
        id={`${id}-title`}
        label={fields.title}
        required
        maxLength={200}
        placeholder={fields.titlePlaceholder}
        value={value.title}
        onChange={(e) => set("title", e.target.value)}
      />

      <AdminRichTextEditor
        id={`${id}-description`}
        label={fields.description}
        required
        placeholder={fields.descriptionPlaceholder}
        value={value.description}
        onChange={(html) => set("description", html)}
      />

      {!creation ? (
        <>
          {deliveryMode ? (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-foreground">
                {b.deliveryMode}
              </p>
              <div>
                <span className="inline-flex items-center rounded-lg border bg-muted/60 px-3.5 py-2 text-sm font-medium text-muted-foreground">
                  {b.delivery[deliveryMode]}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">{b.immutableHint}</p>
            </div>
          ) : null}

          <div className="w-full sm:max-w-xs">
            <EnterpriseSelect
              label={b.publishStatus}
              value={value.status}
              onValueChange={(v) =>
                set("status", v as CourseSettingsPayload["status"])
              }
              options={(value.status === "ARCHIVED"
                ? (["DRAFT", "PUBLISHED", "ARCHIVED"] as const)
                : (["DRAFT", "PUBLISHED"] as const)
              ).map((status) => ({
                value: status,
                label: t.courses.status[status],
              }))}
            />
          </div>

          <div className="space-y-1.5">
            <div className="w-full sm:max-w-xs">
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
            </div>
            <p className="text-xs text-muted-foreground">{b.enrollmentHint}</p>
          </div>

          <div className="space-y-3">
            <Label htmlFor={`${id}-certificate`}>{b.autoCertificate}</Label>
            <div className="flex items-center gap-3">
              <Switch
                id={`${id}-certificate`}
                checked={value.certificationEnabled}
                onCheckedChange={(v) => set("certificationEnabled", v)}
              />
              <span className="text-sm text-foreground">
                {value.certificationEnabled
                  ? b.certificateOn
                  : b.certificateOff}
              </span>
            </div>

            {value.certificationEnabled ? (
              <div className="w-full pt-1 sm:max-w-sm">
                <EnterpriseSelect
                  label={b.certificateTemplate}
                  value={value.certificateTemplateId ?? DEFAULT_TEMPLATE_VALUE}
                  onValueChange={(v) =>
                    set(
                      "certificateTemplateId",
                      v === DEFAULT_TEMPLATE_VALUE ? null : v,
                    )
                  }
                  options={[
                    {
                      value: DEFAULT_TEMPLATE_VALUE,
                      label: b.orgDefaultTemplate,
                    },
                    ...activeCertTemplates.map((tpl) => ({
                      value: tpl.id,
                      label: resolveMultiLang(tpl.nameI18n, locale),
                    })),
                  ]}
                />
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">
          {b.surveyTemplate}
        </p>
        {activeSurveyTemplates.length > 0 ? (
          <div className="w-full sm:max-w-sm">
            <EnterpriseSelect
              aria-label={b.surveyTemplate}
              value={value.surveyTemplateId ?? DEFAULT_TEMPLATE_VALUE}
              onValueChange={(v) =>
                set("surveyTemplateId", v === DEFAULT_TEMPLATE_VALUE ? null : v)
              }
              options={[
                {
                  value: DEFAULT_TEMPLATE_VALUE,
                  label: b.noSurveyTemplate,
                },
                ...activeSurveyTemplates.map((tpl) => ({
                  value: tpl.id,
                  label: resolveMultiLang(tpl.nameI18n, locale),
                })),
              ]}
            />
          </div>
        ) : (
          <p className="text-xs leading-5 text-muted-foreground">
            {b.surveyEmptyHint}
          </p>
        )}
        <p className="text-xs leading-5 text-muted-foreground">
          {b.surveyHint}
        </p>
      </div>

      <div className="space-y-2.5">
        <Label htmlFor={`${id}-new-tag`}>{b.skillTags}</Label>
        {selectedTags.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {selectedTags.map((tag) => {
              const label = resolveMultiLang(tag.nameI18n, locale);
              return (
                <Badge
                  key={tag.id}
                  variant="secondary"
                  className="gap-1.5 rounded-full py-1 pr-1.5 pl-3 text-xs font-medium"
                >
                  <span>{label}</span>
                  <button
                    type="button"
                    aria-label={`${t.common.admin.delete}: ${label}`}
                    onClick={() =>
                      set(
                        "tagIds",
                        value.tagIds.filter((tid) => tid !== tag.id),
                      )
                    }
                    className="rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X aria-hidden="true" className="size-3" />
                  </button>
                </Badge>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <div className="w-full sm:w-60 sm:shrink-0">
            <EnterpriseSelect
              aria-label={b.selectExistingTag}
              placeholder={b.selectExistingTag}
              searchable
              value=""
              disabled={tags.loading || availableTags.length === 0}
              onValueChange={(tagId) => {
                if (tagId && !value.tagIds.includes(tagId)) {
                  set("tagIds", [...value.tagIds, tagId]);
                }
              }}
              options={availableTags.map((tag) => ({
                value: tag.id,
                label: resolveMultiLang(tag.nameI18n, locale),
              }))}
            />
          </div>
          <Input
            id={`${id}-new-tag`}
            className="flex-1"
            disabled={creatingTag}
            placeholder={b.newTagPlaceholder}
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addTagByName();
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}
