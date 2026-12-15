"use client";
import { useId } from "react";
import { BookOpen, HelpCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import {
  MultiPicker,
  OptionsState,
  panelClass,
} from "@/components/admin/courses/builder/BuilderUI";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { enrollmentModes } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AI_WIZARD_STATUSES,
  type AiWizardCourseStatus,
} from "@/types/admin-ai-wizard";
import type { EnrollmentMode } from "@/types/admin-course-builder";
import type { Tag } from "@/types/admin-tags-media";

export interface FinalizeStepValue {
  imageUrl: string;
  code: string;
  status: AiWizardCourseStatus;
  isPublic: boolean;
  enrollmentMode: EnrollmentMode;
  tagIds: string[];
}

export function FinalizeStep({
  title,
  description,
  chapterCount,
  questionCount,
  totalTokens,
  totalPoints,
  value,
  onChange,
  busy,
  onBack,
  onSubmit,
}: {
  title: string;
  description: string;
  chapterCount: number;
  questionCount: number;
  totalTokens: number;
  totalPoints: number;
  value: FinalizeStepValue;
  onChange: (next: FinalizeStepValue) => void;
  busy: boolean;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const f = t.aiWizard.finalize;
  const fields = t.courses.modal.fields;
  const b = t.courseBuilder;
  const id = useId();
  const tags = useCourseOptions<Tag>("/admin/tags");

  const formatInt = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 0 }).format(n);
  const formatPoints = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 4 }).format(n);

  return (
    <form
      className={`${panelClass} space-y-6`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <h2 className="text-lg font-semibold">{f.heading}</h2>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <BookOpen aria-hidden="true" className="size-4 text-primary" />
            <span>{f.summaryChapters}</span>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatInt(chapterCount)}
          </p>
        </div>

        <div className="rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <HelpCircle aria-hidden="true" className="size-4 text-primary" />
            <span>{f.summaryQuestions}</span>
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums">
            {formatInt(questionCount)}
          </p>
        </div>

        <div className="rounded-xl border bg-muted/30 p-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Sparkles aria-hidden="true" className="size-4 text-primary" />
            <span>{f.summaryUsage}</span>
          </div>
          <p className="mt-2 text-sm font-semibold tabular-nums">
            {totalTokens > 0
              ? f.usageDetail(formatInt(totalTokens), formatPoints(totalPoints))
              : f.noAiUsage}
          </p>
        </div>
      </div>

      <div className="space-y-1 rounded-xl border bg-muted/30 p-4">
        <p className="text-xs font-semibold text-foreground">{f.courseSummaryTitle}</p>
        <p className="font-semibold">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>

      <fieldset disabled={busy} className="space-y-5">
        <h3 className="text-sm font-semibold">{f.settingsHeading}</h3>

        <div className="space-y-2">
          <Label htmlFor={`${id}-cover`}>{fields.imageUrl}</Label>
          <CourseCoverInput
            id={`${id}-cover`}
            disabled={busy}
            value={value.imageUrl}
            onValueChange={(imageUrl) => onChange({ ...value, imageUrl })}
            placeholder={fields.imageUrlPlaceholder}
          />
          <p className="text-xs text-muted-foreground">{fields.imageUrlHint}</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <EnterpriseSelect
            label={f.statusLabel}
            value={value.status}
            onValueChange={(next) => {
              const nextStatus = next as AiWizardCourseStatus;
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
            options={AI_WIZARD_STATUSES.map((status) => ({
              value: status,
              label: t.courses.status[status],
            }))}
          />

          <div className="space-y-1.5">
            <EnterpriseSelect
              label={b.catalogVisibility}
              disabled={value.status !== "PUBLISHED"}
              value={
                value.status === "PUBLISHED" && value.isPublic
                  ? "public"
                  : "internal"
              }
              onValueChange={(next) =>
                onChange({ ...value, isPublic: next === "public" })
              }
              options={[
                { value: "internal", label: b.visibilityInternalLabel },
                { value: "public", label: b.visibilityPublicLabel },
              ]}
            />
            <p className="text-xs text-muted-foreground">
              {value.status === "PUBLISHED"
                ? b.visibilityHint
                : b.visibilityDraftHint}
            </p>
          </div>

          <EnterpriseSelect
            label={b.enrollmentMode}
            value={value.enrollmentMode}
            onValueChange={(next) =>
              onChange({ ...value, enrollmentMode: next as EnrollmentMode })
            }
            options={enrollmentModes.map((mode) => ({
              value: mode,
              label: b.enrollment[mode],
            }))}
          />
        </div>

        <OptionsState resource={tags}>
          <MultiPicker
            label={b.tags}
            disabled={busy}
            value={value.tagIds}
            onChange={(tagIds) => onChange({ ...value, tagIds })}
            options={tags.data.map((tag) => ({
              value: tag.id,
              label: resolveMultiLang(tag.nameI18n, locale),
            }))}
          />
        </OptionsState>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          {t.common.admin.back}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null}
          {busy ? f.creatingCourse : f.createCourse}
        </Button>
      </div>
    </form>
  );
}
