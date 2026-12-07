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
import { Label } from "@/components/ui/label";
import { CourseCoverInput } from "@/components/admin/media/CourseCoverInput";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { courseStatuses, enrollmentModes } from "@/lib/admin-course-builder";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  LearningProgram,
  ProgramPayload,
} from "@/types/admin-course-builder";
import { FormActions, TextAreaField } from "./builder/BuilderUI";
import { ProgramCoursesPicker } from "./ProgramCoursesPicker";
export function ProgramForm({
  program,
  onClose,
  onSaved,
}: {
  program: LearningProgram | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const p = t.programs;
  const b = t.courseBuilder;
  const { busy, run } = useBuilderMutation();
  const [value, setValue] = useState<ProgramPayload>(() => ({
    title: program?.title ?? "",
    code: program?.code ?? "",
    description: program?.description ?? "",
    coverUrl: program?.coverUrl ?? "",
    status: program?.status ?? "DRAFT",
    enrollmentMode: program?.enrollmentMode ?? "PUBLIC",
    certificateTemplateId: program?.certificateTemplateId ?? null,
    courses:
      program?.courses.map(({ courseId, order, isRequired }) => ({
        courseId,
        order,
        isRequired,
      })) ?? [],
  }));
  const set = <K extends keyof ProgramPayload>(
    key: K,
    next: ProgramPayload[K],
  ) => setValue({ ...value, [key]: next });
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{program ? p.editTitle : p.createTitle}</DialogTitle>
          <DialogDescription>{p.courses}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (value.coverUrl && !IMAGE_URL_REGEX.test(value.coverUrl)) {
              toast.error(t.courses.modal.validation.imageUrlInvalid);
              return;
            }
            if (
              await run(() =>
                program
                  ? api.patch(`/admin/programs/${program.id}`, value)
                  : api.post("/admin/programs", value),
              )
            )
              onSaved();
          }}
        >
          <fieldset disabled={busy} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="program-title"
                label={p.title}
                required
                maxLength={200}
                value={value.title}
                onChange={(e) => set("title", e.target.value)}
              />
              <TextField
                id="program-code"
                label={p.code}
                maxLength={50}
                pattern="[A-Za-z0-9._-]*"
                value={value.code}
                onChange={(e) => set("code", e.target.value)}
              />
            </div>
            <TextAreaField
              label={p.description}
              value={value.description}
              onChange={(e) => set("description", e.target.value)}
            />
            <div className="space-y-2">
              <Label htmlFor="program-cover">{p.cover}</Label>
              <CourseCoverInput
                id="program-cover"
                value={value.coverUrl}
                onValueChange={(v) => set("coverUrl", v)}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <EnterpriseSelect
                label={t.common.admin.status}
                value={value.status}
                onValueChange={(v) =>
                  set("status", v as ProgramPayload["status"])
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
                  set("enrollmentMode", v as ProgramPayload["enrollmentMode"])
                }
                options={enrollmentModes.map((mode) => ({
                  value: mode,
                  label: b.enrollment[mode],
                }))}
              />
            </div>
            <TextField
              id="program-certificate"
              label={b.certificateTemplate}
              value={value.certificateTemplateId ?? ""}
              onChange={(e) =>
                set("certificateTemplateId", e.target.value || null)
              }
            />
            <ProgramCoursesPicker
              value={value.courses}
              onChange={(v) => set("courses", v)}
            />
            <FormActions busy={busy} />
          </fieldset>
        </form>
      </DialogContent>
    </Dialog>
  );
}
