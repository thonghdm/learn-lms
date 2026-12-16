"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CompactMediaPicker } from "@/components/admin/settings/CompactMediaPicker";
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
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { TextAreaField } from "@/components/admin/courses/builder/BuilderUI";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { useAdminResource } from "@/hooks/useAdminResource";
import { courseStatuses, enrollmentModes } from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  LearningProgram,
  ProgramPayload,
} from "@/types/admin-course-builder";
import type { CertificateTemplate } from "@/types/admin-settings";
import { ProgramCoursesPicker } from "./ProgramCoursesPicker";

export function ProgramForm({
  program,
  onClose,
  onSaved,
  onUncertain,
}: {
  program: LearningProgram | null;
  onClose: () => void;
  onSaved: () => void;
  onUncertain: () => void;
}) {
  const { t, locale } = useLocale();
  const p = t.programs;
  const b = t.courseBuilder;
  const { busy, run } = useBuilderMutation(onUncertain);
  const [value, setValue] = useState<ProgramPayload>(() => ({
    title: program?.title ?? "",
    code: program?.code ?? "",
    description: program?.description ?? "",
    coverUrl: program?.coverUrl ?? "",
    status: program?.status ?? "DRAFT",
    enrollmentMode: program?.enrollmentMode ?? "ASSIGNED_ONLY",
    certificateTemplateId: program?.certificateTemplateId ?? null,
    staged: program?.staged ?? false,
    electiveCreditsRequired: program?.electiveCreditsRequired ?? 0,
    courses:
      program?.courses.map(({ courseId, order, isRequired }) => ({
        courseId,
        order,
        isRequired,
      })) ?? [],
  }));
  const [certificateEnabled, setCertificateEnabled] = useState(
    Boolean(program?.certificateTemplateId),
  );
  const certificateTemplates = useAdminResource<CertificateTemplate[]>(
    certificateEnabled ? "/admin/certificates/templates" : null,
  );
  const activeTemplates = (certificateTemplates.data ?? []).filter(
    (template) => template.status === "ACTIVE",
  );
  const selectedTemplateIsActive = activeTemplates.some(
    (template) => template.id === value.certificateTemplateId,
  );
  const selectedTemplateIsInactive =
    certificateEnabled &&
    Boolean(value.certificateTemplateId) &&
    certificateTemplates.data !== null &&
    !selectedTemplateIsActive;

  const set = <K extends keyof ProgramPayload>(
    key: K,
    next: ProgramPayload[K],
  ) => setValue((current) => ({ ...current, [key]: next }));

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="flex h-[90dvh] max-h-[90dvh] min-h-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="shrink-0 border-b px-6 py-4 pr-14 text-left">
          <DialogTitle>{program ? p.editTitle : p.createTitle}</DialogTitle>
          <DialogDescription>{p.descriptionHint}</DialogDescription>
        </DialogHeader>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!value.title.trim()) {
              toast.error(t.common.admin.invalid);
              return;
            }
            if (value.coverUrl && !IMAGE_URL_REGEX.test(value.coverUrl)) {
              toast.error(t.courses.modal.validation.imageUrlInvalid);
              return;
            }
            if (certificateEnabled && !selectedTemplateIsActive) {
              toast.error(p.certificateTemplateRequired);
              return;
            }
            if (value.status === "PUBLISHED" && !value.courses.length) {
              toast.error(p.publishRequirements);
              return;
            }
            const payload = value;
            if (
              await run(() =>
                program
                  ? api.patch(`/admin/programs/${program.id}`, payload)
                  : api.post("/admin/programs", payload),
              )
            ) {
              onSaved();
            }
          }}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <fieldset
              disabled={busy}
              className="m-0 min-w-0 space-y-5 border-0 p-0"
            >
              <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <TextField
                  id="program-title"
                  label={p.title}
                  required
                  maxLength={200}
                  placeholder={p.titlePlaceholder}
                  value={value.title}
                  onChange={(event) => set("title", event.target.value)}
                />
                <TextField
                  id="program-code"
                  label={p.code}
                  maxLength={50}
                  pattern="[A-Za-z0-9._-]*"
                  placeholder={p.codePlaceholder}
                  value={value.code}
                  onChange={(event) => set("code", event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <TextAreaField
                  label={p.description}
                  placeholder={p.descriptionPlaceholder}
                  value={value.description}
                  onChange={(event) => set("description", event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {p.descriptionHint}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="program-cover">{p.cover}</Label>
                <div className="max-w-xs">
                  <CompactMediaPicker
                    id="program-cover"
                    label={p.cover}
                    value={value.coverUrl}
                    uploadContext={{
                      purpose: "PROGRAM_COVER",
                      programId: program?.id,
                    }}
                    disabled={busy}
                    onChange={(next) => set("coverUrl", next)}
                  />
                </div>
                <p className="text-xs text-muted-foreground">{p.coverHint}</p>
              </div>

              <div className="rounded-xl border bg-muted/20 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <Label
                      htmlFor="program-staged"
                      className="cursor-pointer font-semibold"
                    >
                      {p.staged}
                    </Label>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {p.stagedHint}
                    </p>
                  </div>
                  <Switch
                    id="program-staged"
                    checked={Boolean(value.staged)}
                    disabled={busy}
                    onCheckedChange={(checked) => set("staged", checked)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid gap-4 sm:grid-cols-2">
                  <EnterpriseSelect
                    label={b.enrollmentMode}
                    value={value.enrollmentMode}
                    onValueChange={(next) =>
                      set(
                        "enrollmentMode",
                        next as ProgramPayload["enrollmentMode"],
                      )
                    }
                    options={enrollmentModes.map((mode) => ({
                      value: mode,
                      label: b.enrollment[mode],
                    }))}
                  />
                  <EnterpriseSelect
                    label={t.common.admin.status}
                    value={value.status}
                    onValueChange={(next) =>
                      set("status", next as ProgramPayload["status"])
                    }
                    options={courseStatuses.map((status) => ({
                      value: status,
                      label: t.courses.status[status],
                    }))}
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {p.enrollmentModeHint}
                </p>
              </div>

              <div className="space-y-3 rounded-xl border bg-muted/20 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <Label
                      htmlFor="program-certificate-enabled"
                      className="cursor-pointer font-semibold"
                    >
                      {p.certificateEnabled}
                    </Label>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {p.certificateEnabledHint}
                    </p>
                  </div>
                  <Switch
                    id="program-certificate-enabled"
                    checked={certificateEnabled}
                    disabled={busy}
                    onCheckedChange={(enabled) => {
                      setCertificateEnabled(enabled);
                      if (!enabled) set("certificateTemplateId", null);
                    }}
                  />
                </div>
                {certificateEnabled ? (
                  <EnterpriseState
                    skeletonVariant="form"
                    loading={certificateTemplates.loading}
                    error={certificateTemplates.error}
                    retry={certificateTemplates.reload}
                  >
                    <div className="space-y-1.5 border-t pt-3">
                      <Label htmlFor="program-certificate-template">
                        {b.certificateTemplate}
                      </Label>
                      <Select
                        value={value.certificateTemplateId ?? ""}
                        onValueChange={(templateId) =>
                          set("certificateTemplateId", templateId)
                        }
                      >
                        <SelectTrigger id="program-certificate-template">
                          <SelectValue
                            placeholder={p.selectCertificateTemplate}
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {activeTemplates.map((template) => (
                            <SelectItem
                              key={template.id}
                              value={template.id}
                            >
                              {`${resolveMultiLang(template.nameI18n, locale)}${template.isDefault ? ` (${p.defaultTemplate})` : ""}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {selectedTemplateIsInactive ? (
                        <p
                          role="alert"
                          className="text-xs text-destructive"
                        >
                          {p.inactiveCertificateTemplate}
                        </p>
                      ) : null}
                    </div>
                  </EnterpriseState>
                ) : null}
              </div>

              <TextField
                id="program-elective-quota"
                label={p.electiveCreditsRequired}
                type="number"
                min={0}
                max={500}
                required
                value={value.electiveCreditsRequired ?? ""}
                onChange={(event) => set("electiveCreditsRequired", event.target.value === "" ? undefined : event.target.valueAsNumber)}
              />
              {value.status === "PUBLISHED" && (
                <p className="text-sm text-muted-foreground">{p.publishRequirements}</p>
              )}
              <ProgramCoursesPicker
                value={value.courses}
                onChange={(courses) => set("courses", courses)}
                disabled={busy}
              />
            </fieldset>
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t bg-muted/20 px-6 py-4">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {t.common.admin.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? t.common.admin.saving : t.common.admin.save}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
