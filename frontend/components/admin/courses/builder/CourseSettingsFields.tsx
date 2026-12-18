"use client";
import { useId, type ReactNode } from "react";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { SectionLoading } from "@/components/ui/loading";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enrollmentModes } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  CourseSettingsPayload,
  DeliveryMode,
} from "@/types/admin-course-builder";
import type {
  CertificateTemplate,
  SurveyTemplate,
} from "@/types/admin-settings";
import { CourseSkillTagsField } from "./CourseSkillTagsField";

const DEFAULT_TEMPLATE_VALUE = "__ORG_DEFAULT__";

export function CourseSettingsFields({
  value,
  onChange,
  courseId,
  creation = false,
  deliveryMode,
}: {
  value: CourseSettingsPayload;
  onChange: (value: CourseSettingsPayload) => void;
  courseId?: string;
  creation?: boolean;
  deliveryMode?: DeliveryMode;
}) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const fields = t.courses.modal.fields;
  const o = t.offlineCourseAdmin;
  const offline = !creation && deliveryMode === "OFFLINE";
  const id = useId();
  const certTemplates = useAdminResource<CertificateTemplate[]>(
    !creation && value.certificationEnabled
      ? "/admin/certificates/templates"
      : null,
  );
  const surveyTemplates = useAdminResource<SurveyTemplate[]>(
    "/admin/surveys/templates",
  );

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

  return (
    <div className="space-y-6">
      <SettingsSection
        enabled={offline}
        title={o.basicSection}
        hint={o.basicHint}
      >
        <div
          className={
            creation
              ? "space-y-5"
              : "grid items-start gap-5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @3xl:gap-8"
          }
        >
          <div className="min-w-0 space-y-2">
            <Label htmlFor={`${id}-cover`}>{fields.imageUrl}</Label>
            <CourseCoverInput
              id={`${id}-cover`}
              courseId={courseId}
              value={value.imageUrl}
              onValueChange={(v) => set("imageUrl", v)}
            />
          </div>

          <div className="min-w-0 space-y-5">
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
              uploadContext={{ purpose: "LIBRARY_IMAGE" }}
              value={value.description}
              onChange={(html) => set("description", html)}
            />
          </div>
        </div>
      </SettingsSection>
      {!creation ? (
        <>
          <SettingsSection
            enabled
            title={o.deliverySection}
            hint={offline ? o.deliveryHint : undefined}
          >
            <div className="grid gap-5 @xl:grid-cols-2 @4xl:grid-cols-3">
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
                  <p className="text-xs text-muted-foreground">
                    {b.immutableHint}
                  </p>
                </div>
              ) : null}

              <div className="min-w-0">
                <EnterpriseSelect
                  label={b.publishStatus}
                  value={value.status}
                  onValueChange={(v) => {
                    const nextStatus = v as CourseSettingsPayload["status"];
                    onChange({
                      ...value,
                      status: nextStatus,
                      isPublic:
                        nextStatus === "PUBLISHED"
                          ? value.status === "PUBLISHED"
                            ? value.isPublic
                            : false
                          : false,
                    });
                  }}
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
                <div className="min-w-0">
                  <EnterpriseSelect
                    label={b.catalogVisibility}
                    disabled={value.status !== "PUBLISHED"}
                    value={
                      value.status === "PUBLISHED" && value.isPublic
                        ? "public"
                        : "internal"
                    }
                    onValueChange={(v) => set("isPublic", v === "public")}
                    options={[
                      { value: "internal", label: b.visibilityInternalLabel },
                      { value: "public", label: b.visibilityPublicLabel },
                    ]}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  {value.status === "PUBLISHED"
                    ? b.visibilityHint
                    : b.visibilityDraftHint}
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="min-w-0">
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
                <p className="text-xs text-muted-foreground">
                  {b.enrollmentHint}
                </p>
              </div>

              {offline ? (
                <div className="space-y-2">
                  <TextField
                    id={`${id}-hours`}
                    type="number"
                    label={o.trainingHours}
                    min={0.01}
                    max={10000}
                    step={0.01}
                    value={value.trainingHours ?? ""}
                    onChange={(e) =>
                      set(
                        "trainingHours",
                        e.target.value === "" ? null : Number(e.target.value),
                      )
                    }
                  />
                  <p className="text-xs leading-5 text-muted-foreground">
                    {o.trainingHoursHint}
                  </p>
                </div>
              ) : null}
            </div>
          </SettingsSection>
          <SettingsSection
            enabled
            title={o.completionSection}
            hint={offline ? o.completionHint : undefined}
          >
            <div className="space-y-4">
              {offline ? (
                <div className="space-y-2">
                  <Label htmlFor={`${id}-attendance`}>
                    {o.requireAttendance}
                  </Label>
                  <div className="flex items-center gap-3">
                    <Switch
                      id={`${id}-attendance`}
                      checked={value.requireAttendanceForCompletion}
                      onCheckedChange={(v) =>
                        set("requireAttendanceForCompletion", v)
                      }
                    />
                    <span className="text-sm text-foreground">
                      {value.requireAttendanceForCompletion
                        ? o.requireAttendanceOn
                        : o.requireAttendanceOff}
                    </span>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {o.requireAttendanceHint}
                  </p>
                </div>
              ) : null}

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
                  {certTemplates.loading ? <SectionLoading variant="form" count={1} /> : (
                  <EnterpriseSelect
                    label={b.certificateTemplate}
                    value={
                      value.certificateTemplateId ?? DEFAULT_TEMPLATE_VALUE
                    }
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
                  )}
                </div>
              ) : null}
              </div>
            </div>
          </SettingsSection>
        </>
      ) : null}
      <SettingsSection
        enabled={!creation}
        title={o.enrichmentSection}
        hint={offline ? o.enrichmentHint : undefined}
      >
        <div
          className={
            creation
              ? "space-y-5"
              : "grid gap-5 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @3xl:gap-8"
          }
        >
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              {b.surveyTemplate}
            </p>
            {surveyTemplates.loading ? (
              <SectionLoading variant="form" count={1} />
            ) : activeSurveyTemplates.length > 0 ? (
              <div className="w-full sm:max-w-sm">
                <EnterpriseSelect
                  aria-label={b.surveyTemplate}
                  value={value.surveyTemplateId ?? DEFAULT_TEMPLATE_VALUE}
                  onValueChange={(v) =>
                    set(
                      "surveyTemplateId",
                      v === DEFAULT_TEMPLATE_VALUE ? null : v,
                    )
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

          <CourseSkillTagsField
            tagIds={value.tagIds}
            onChange={(tagIds) => set("tagIds", tagIds)}
          />
        </div>
      </SettingsSection>
    </div>
  );
}

function SettingsSection({
  enabled,
  title,
  hint,
  children,
}: {
  enabled: boolean;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  if (!enabled) return <>{children}</>;
  return (
    <section className="space-y-5 border-t pt-6 first:border-t-0 first:pt-0">
      <div>
        <h3 className="font-semibold tracking-tight">{title}</h3>
        {hint ? (
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{hint}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}
