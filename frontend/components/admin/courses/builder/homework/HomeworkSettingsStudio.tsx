"use client";

import { useMemo, useRef, useState } from "react";
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  Download,
  FileText,
  Lock,
  Paperclip,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import { hasUnsavedChanges, localDateTime } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api, { downloadCourseHomeworkFile } from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type {
  AdminHomeworkAssignment,
  AdminHomeworkGraderOption,
  HomeworkAssignmentStatus,
} from "@/types/course-homework";
import { HomeworkGraderPicker } from "./HomeworkGraderPicker";

const COURSE_WIDE_VALUE = "__COURSE_WIDE__";

interface AssignmentDraft {
  title: string;
  prompt: string;
  lessonId: string | null;
  status: HomeworkAssignmentStatus;
  dueAt: string;
  requiredForCompletion: boolean;
  allowResubmitBeforeReview: boolean;
  resubmitDays: number;
  maxAttempts: string;
  graderIds: string[];
}

function toLocalDateTimeInput(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildDuePreset(preset: "7d" | "14d" | "30d" | "eom") {
  const target = new Date();
  if (preset === "eom") {
    target.setMonth(target.getMonth() + 1, 0);
  } else {
    const days = preset === "7d" ? 7 : preset === "14d" ? 14 : 30;
    target.setDate(target.getDate() + days);
  }
  target.setHours(23, 59, 0, 0);
  return toLocalDateTimeInput(target);
}

function draftFromAssignment(a: AdminHomeworkAssignment): AssignmentDraft {
  return {
    title: a.title,
    prompt: a.prompt ?? "",
    lessonId: a.lessonId ?? null,
    status: a.status,
    dueAt: localDateTime(a.dueAt),
    requiredForCompletion: a.requiredForCompletion,
    allowResubmitBeforeReview: a.allowResubmitBeforeReview,
    resubmitDays: a.resubmitDays,
    maxAttempts: a.maxAttempts === null ? "" : String(a.maxAttempts),
    graderIds: Array.isArray(a.graderIds) ? a.graderIds : [],
  };
}

function emptyDraft(defaultTitle: string): AssignmentDraft {
  return {
    title: defaultTitle,
    prompt: "",
    lessonId: null,
    status: "PUBLISHED",
    dueAt: "",
    requiredForCompletion: false,
    allowResubmitBeforeReview: true,
    resubmitDays: 7,
    maxAttempts: "",
    graderIds: [],
  };
}

function AssignmentEditorBody({
  course,
  assignment,
  graders,
  gradersLoading,
  gradersError,
  onReloadGraders,
  onSaved,
  onArchived,
  onCancelCreate,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  assignment: AdminHomeworkAssignment | null;
  graders: AdminHomeworkGraderOption[];
  gradersLoading: boolean;
  gradersError: unknown;
  onReloadGraders: () => void;
  onSaved: (createdId?: string) => void;
  onArchived: () => void;
  onCancelCreate: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t, intlTag } = useLocale();
  const b = t.courseBuilder;
  const hw = b.homeworkStudio;
  const presets = t.courseAssignments.studio.settings;
  const { busy, run } = useBuilderMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCreating = assignment === null;
  const isLegacyDefault = assignment?.assignmentKey === "legacy-default";
  const isContentLocked = Boolean(assignment && assignment.submissionCount > 0);

  const [initial] = useState<AssignmentDraft>(() =>
    assignment ? draftFromAssignment(assignment) : emptyDraft(""),
  );
  const [value, setValue] = useState<AssignmentDraft>(initial);
  const [dueReason, setDueReason] = useState("");
  const [uploadingAttachment, setUploadingAttachment] = useState(false);

  const dirty = hasUnsavedChanges(initial, value);
  useDirtyForm(dirty, onDirtyChange);

  const dueAtChangedWithSubmissions =
    isContentLocked && value.dueAt !== initial.dueAt;

  const set = <K extends keyof AssignmentDraft>(
    key: K,
    next: AssignmentDraft[K],
  ) => setValue((prev) => ({ ...prev, [key]: next }));

  const selectedLesson = useMemo(
    () => course.lessons.find((l) => l.id === value.lessonId) ?? null,
    [course.lessons, value.lessonId],
  );

  const dueSummary = value.dueAt
    ? new Intl.DateTimeFormat(intlTag, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(value.dueAt))
    : hw.summary.noDueDate;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isLegacyDefault && !value.title.trim()) {
      toast.error(t.common.admin.required);
      return;
    }
    if (dueAtChangedWithSubmissions && !dueReason.trim()) {
      toast.error(hw.multi.dueReasonRequired);
      return;
    }

    const parsedMaxAttempts =
      value.maxAttempts.trim() === ""
        ? null
        : Math.max(1, Number.parseInt(value.maxAttempts, 10) || 1);

    const payload = {
      ...(!isContentLocked
        ? {
            title: value.title.trim() || course.title,
            prompt: value.prompt,
          }
        : {}),
      lessonId: value.lessonId,
      status: value.status,
      dueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
      requiredForCompletion: value.requiredForCompletion,
      allowResubmitBeforeReview: value.allowResubmitBeforeReview,
      resubmitDays: value.resubmitDays,
      maxAttempts: parsedMaxAttempts,
      graderIds: value.graderIds,
      ...(dueAtChangedWithSubmissions ? { reason: dueReason.trim() } : {}),
    };

    if (isCreating) {
      let createdId: string | undefined;
      if (
        await run(async () => {
          const res = await api.post<{ id: string }>(
            `/admin/courses/${course.id}/homework/assignments`,
            payload,
          );
          createdId = res.data.id;
        })
      ) {
        onSaved(createdId);
      }
      return;
    }

    if (isLegacyDefault) {
      const legacyPayload = {
        ...(!isContentLocked ? { homeworkPrompt: value.prompt } : {}),
        homeworkDueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
        homeworkRequiredForCompletion: value.requiredForCompletion,
        homeworkAllowResubmitBeforeReview: value.allowResubmitBeforeReview,
        homeworkResubmitDays: value.resubmitDays,
        homeworkGraderIds: value.graderIds,
        ...(dueAtChangedWithSubmissions ? { reason: dueReason.trim() } : {}),
      };
      if (
        await run(() =>
          api.patch(`/admin/courses/${course.id}/homework`, legacyPayload),
        )
      ) {
        onSaved(assignment.id);
      }
      return;
    }

    if (
      await run(() =>
        api.patch(
          `/admin/courses/${course.id}/homework/assignments/${assignment.id}`,
          payload,
        ),
      )
    ) {
      onSaved(assignment.id);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (!assignment || isContentLocked) return;
    setUploadingAttachment(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("displayName", file.name);
      await api.post(
        `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments`,
        form,
        { headers: { "Content-Type": undefined } },
      );
      toast.success(t.common.admin.saved);
      onSaved(assignment.id);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    if (!assignment || isContentLocked) return;
    try {
      await api.delete(
        `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments/${attachmentId}`,
        { data: { reason: "Removed by course administrator" } },
      );
      toast.success(t.common.admin.deleted);
      onSaved(assignment.id);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  };

  const handleArchive = async () => {
    if (!assignment || isLegacyDefault) return;
    if (
      await run(() =>
        api.post(
          `/admin/courses/${course.id}/homework/assignments/${assignment.id}/archive`,
        ),
      )
    ) {
      onArchived();
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="grid items-start gap-5 xl:grid-cols-12">
        <fieldset disabled={busy} className="space-y-5 xl:col-span-8">
          <section className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
                >
                  1
                </span>
                <h2 className="text-sm font-semibold">
                  {hw.settings.step1Title}
                </h2>
              </div>
              {isContentLocked ? (
                <Badge variant="outline" className="gap-1 text-xs">
                  <Lock aria-hidden="true" className="size-3" />
                  {hw.multi.contentLocked}
                </Badge>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="homework-title"
                className="block text-sm font-medium"
              >
                {hw.multi.titleLabel}
              </label>
              <Input
                id="homework-title"
                className="h-10"
                maxLength={200}
                disabled={busy || isContentLocked || isLegacyDefault}
                placeholder={hw.multi.titlePlaceholder}
                value={isLegacyDefault ? hw.multi.defaultLabel : value.title}
                onChange={(event) => set("title", event.target.value)}
              />
            </div>

            {!isLegacyDefault ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="block text-sm font-medium">
                    {hw.multi.scopeLabel}
                  </span>
                  <Select
                    value={value.lessonId ?? COURSE_WIDE_VALUE}
                    onValueChange={(next) =>
                      set("lessonId", next === COURSE_WIDE_VALUE ? null : next)
                    }
                  >
                    <SelectTrigger className="h-10 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={COURSE_WIDE_VALUE}>
                        {hw.multi.courseWide}
                      </SelectItem>
                      {course.lessons.map((lesson, idx) => (
                        <SelectItem key={lesson.id} value={lesson.id}>
                          {hw.multi.chapterOption(idx + 1, lesson.title)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-sm font-medium">
                    {hw.summary.status}
                  </span>
                  <Select
                    value={value.status}
                    onValueChange={(next) =>
                      set("status", next as HomeworkAssignmentStatus)
                    }
                  >
                    <SelectTrigger className="h-10 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="PUBLISHED">
                        {t.courses.status.PUBLISHED}
                      </SelectItem>
                      <SelectItem value="DRAFT">
                        {t.courses.status.DRAFT}
                      </SelectItem>
                      {value.status === "ARCHIVED" ? (
                        <SelectItem value="ARCHIVED">
                          {t.courses.status.ARCHIVED}
                        </SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}

            <AdminRichTextEditor
              id="homework-prompt"
              label={b.homeworkPrompt}
              placeholder={hw.settings.promptPlaceholder}
              disabled={busy || isContentLocked}
              value={value.prompt}
              onChange={(html) => set("prompt", html)}
            />

            {!isCreating ? (
              <div className="space-y-2 border-t pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-medium">
                    <Paperclip aria-hidden="true" className="size-4" />
                    {hw.multi.attachmentsLabel}
                  </span>
                  {!isContentLocked ? (
                    <>
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="sr-only"
                        accept=".pdf,.doc,.docx,.ppt,.pptx"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void handleUploadAttachment(file);
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={uploadingAttachment}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload aria-hidden="true" className="size-3.5" />
                        {hw.multi.uploadAttachment}
                      </Button>
                    </>
                  ) : null}
                </div>

                {assignment.attachments.length > 0 ? (
                  <div className="divide-y rounded-lg border bg-background">
                    {assignment.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <FileText
                            aria-hidden="true"
                            className="size-4 shrink-0 text-primary"
                          />
                          <span className="truncate font-medium">
                            {att.displayName}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={hw.review.downloadFile}
                            onClick={() =>
                              void downloadCourseHomeworkFile(
                                `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments/${att.id}/file`,
                                undefined,
                                att.originalName,
                              ).catch((err) =>
                                toast.error(enterpriseError(err, t)),
                              )
                            }
                          >
                            <Download aria-hidden="true" className="size-4" />
                          </Button>
                          {!isContentLocked ? (
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                              aria-label={t.common.admin.delete}
                              onClick={() => void handleDeleteAttachment(att.id)}
                            >
                              <Trash2 aria-hidden="true" className="size-4" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {hw.multi.noAttachments}
                  </p>
                )}
              </div>
            ) : null}
          </section>

          <section className="space-y-4 rounded-xl border bg-card p-5">
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
              >
                2
              </span>
              <h2 className="text-sm font-semibold">
                {hw.settings.step2Title}
              </h2>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="homework-due"
                className="block text-sm font-medium"
              >
                {hw.settings.dueAtLabel}
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Calendar
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    id="homework-due"
                    type="datetime-local"
                    className="h-10 pl-9"
                    value={value.dueAt}
                    onChange={(event) => set("dueAt", event.target.value)}
                  />
                </div>
                {value.dueAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-10 shrink-0"
                    onClick={() => set("dueAt", "")}
                  >
                    <X aria-hidden="true" className="size-3.5" />
                    {presets.clearDueAt}
                  </Button>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {(
                  [
                    { key: "7d", label: presets.preset7d },
                    { key: "14d", label: presets.preset14d },
                    { key: "30d", label: presets.preset30d },
                    { key: "eom", label: presets.presetEndOfMonth },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => set("dueAt", buildDuePreset(preset.key))}
                    className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <p className="text-xs leading-5 text-muted-foreground">
                {hw.settings.dueAtHint}
              </p>
              {dueAtChangedWithSubmissions ? (
                <div className="pt-1.5">
                  <Input
                    className="h-9"
                    placeholder={hw.multi.dueReasonPlaceholder}
                    value={dueReason}
                    onChange={(event) => setDueReason(event.target.value)}
                  />
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5">
              <div
                className={`flex items-start justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
                  value.requiredForCompletion
                    ? "border-primary/35 bg-primary/5"
                    : "bg-background"
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{b.homeworkRequired}</p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {value.requiredForCompletion
                      ? hw.settings.requiredOnHint
                      : hw.settings.requiredOffHint}
                  </p>
                </div>
                <Switch
                  aria-label={b.homeworkRequired}
                  checked={value.requiredForCompletion}
                  onCheckedChange={(checked) =>
                    set("requiredForCompletion", checked)
                  }
                />
              </div>

              <div
                className={`flex items-start justify-between gap-4 rounded-xl border p-3.5 transition-colors ${
                  value.allowResubmitBeforeReview
                    ? "border-primary/35 bg-primary/5"
                    : "bg-background"
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium">{b.allowResubmit}</p>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {hw.settings.allowResubmitHint}
                  </p>
                </div>
                <Switch
                  aria-label={b.allowResubmit}
                  checked={value.allowResubmitBeforeReview}
                  onCheckedChange={(checked) =>
                    set("allowResubmitBeforeReview", checked)
                  }
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="homework-days"
                  className="block text-sm font-medium"
                >
                  {b.resubmitDays}
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="homework-days"
                    type="number"
                    min={0}
                    max={3650}
                    step={1}
                    required
                    className="h-10 w-28 tabular-nums"
                    value={value.resubmitDays}
                    onChange={(event) =>
                      set("resubmitDays", Number(event.target.value))
                    }
                  />
                  <span className="text-sm text-muted-foreground">
                    {hw.settings.daysUnit}
                  </span>
                </div>
                <p className="text-xs leading-5 text-muted-foreground">
                  {hw.settings.resubmitDaysHint(value.resubmitDays)}
                </p>
              </div>

              {!isLegacyDefault ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="homework-max-attempts"
                    className="block text-sm font-medium"
                  >
                    {hw.multi.maxAttemptsLabel}
                  </label>
                  <Input
                    id="homework-max-attempts"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    className="h-10 w-40 tabular-nums"
                    placeholder={hw.multi.unlimitedPlaceholder}
                    value={value.maxAttempts}
                    onChange={(event) => set("maxAttempts", event.target.value)}
                  />
                  <p className="text-xs leading-5 text-muted-foreground">
                    {hw.multi.maxAttemptsHint}
                  </p>
                </div>
              ) : null}
            </div>
          </section>

          <section className="space-y-3 rounded-xl border bg-card p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
                >
                  3
                </span>
                <h2 className="text-sm font-semibold">{b.graders}</h2>
              </div>
              <Badge variant="secondary">
                {hw.graders.memberCount(value.graderIds.length)}
              </Badge>
            </div>

            <EnterpriseState
              loading={gradersLoading}
              error={gradersError}
              retry={onReloadGraders}
            >
              <HomeworkGraderPicker
                options={graders}
                value={value.graderIds}
                onChange={(ids) => set("graderIds", ids)}
                disabled={busy}
              />
            </EnterpriseState>
          </section>
        </fieldset>

        <aside className="min-w-0 xl:col-span-4 xl:sticky xl:top-6">
          <div className="space-y-4 rounded-xl border bg-card p-5 shadow-xs">
            <h2 className="text-sm font-semibold">{hw.summary.title}</h2>
            <dl className="divide-y text-sm">
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-muted-foreground">
                  {hw.multi.scopeLabel}
                </dt>
                <dd className="text-right font-medium">
                  {selectedLesson ? selectedLesson.title : hw.multi.courseWide}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">{hw.summary.status}</dt>
                <dd>
                  <Badge
                    variant={
                      value.status === "PUBLISHED" ? "success" : "secondary"
                    }
                  >
                    {t.courses.status[value.status]}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">
                  {hw.summary.completion}
                </dt>
                <dd className="text-right font-medium">
                  {value.requiredForCompletion
                    ? hw.summary.required
                    : hw.summary.optional}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">{hw.summary.dueAt}</dt>
                <dd className="text-right text-muted-foreground">
                  {dueSummary}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">
                  {hw.multi.maxAttemptsLabel}
                </dt>
                <dd className="text-right font-medium tabular-nums">
                  {value.maxAttempts.trim()
                    ? hw.multi.attemptsCount(Number(value.maxAttempts))
                    : hw.multi.unlimitedPlaceholder}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">{hw.summary.graders}</dt>
                <dd className="text-right font-medium">
                  {value.graderIds.length > 0
                    ? hw.graders.memberCount(value.graderIds.length)
                    : hw.summary.noGraders}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t pt-4">
              <Button type="submit" className="h-10 w-full" disabled={busy}>
                <Check aria-hidden="true" className="size-4" />
                {busy
                  ? t.common.admin.saving
                  : isCreating
                    ? hw.multi.createSubmit
                    : hw.settings.saveButton}
              </Button>
              {isCreating ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={busy}
                  onClick={onCancelCreate}
                >
                  {t.common.admin.cancel}
                </Button>
              ) : (
                <>
                  {dirty ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-muted-foreground"
                      disabled={busy}
                      onClick={() => setValue(initial)}
                    >
                      <RotateCcw aria-hidden="true" className="size-3.5" />
                      {t.courseAssignments.studio.actions.clear}
                    </Button>
                  ) : null}
                  {!isLegacyDefault && assignment.status !== "ARCHIVED" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="w-full text-muted-foreground hover:text-destructive"
                      disabled={busy}
                      onClick={() => void handleArchive()}
                    >
                      <Archive aria-hidden="true" className="size-3.5" />
                      {hw.multi.archiveButton}
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </aside>
      </div>
    </form>
  );
}

export function HomeworkSettingsStudio({
  course,
  onSaved,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const [courseEnabled, setCourseEnabled] = useState(course.homeworkEnabled);
  const [togglingCourse, setTogglingCourse] = useState(false);
  const [selectedId, setSelectedId] = useState<string | "NEW">("");

  const assignmentsResource = useAdminResource<{
    items: AdminHomeworkAssignment[];
  }>(`/admin/courses/${course.id}/homework/assignments`);
  const gradersResource = useAdminResource<{
    items: AdminHomeworkGraderOption[];
  }>(`/admin/courses/${course.id}/homework/grader-options`);

  const assignments = useMemo(
    () => assignmentsResource.data?.items ?? [],
    [assignmentsResource.data],
  );

  const activeAssignment = useMemo(() => {
    if (selectedId === "NEW") return null;
    if (selectedId) {
      const found = assignments.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return assignments[0] ?? null;
  }, [assignments, selectedId]);

  const handleToggleCourseSwitch = async (enabled: boolean) => {
    setCourseEnabled(enabled);
    setTogglingCourse(true);
    try {
      await api.patch(`/admin/courses/${course.id}/homework`, {
        homeworkEnabled: enabled,
      });
      toast.success(t.common.admin.saved);
      assignmentsResource.reload();
      onSaved();
    } catch (error) {
      setCourseEnabled(!enabled);
      toast.error(enterpriseError(error, t));
    } finally {
      setTogglingCourse(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Switch
              aria-label={hw.settings.enabledLabel}
              disabled={togglingCourse}
              checked={courseEnabled}
              onCheckedChange={(checked) =>
                void handleToggleCourseSwitch(checked)
              }
            />
            <div>
              <p className="text-sm font-semibold">
                {courseEnabled
                  ? hw.settings.enabledLabel
                  : hw.settings.disabledLabel}
              </p>
              <p className="text-xs text-muted-foreground">
                {hw.settings.subtitle}
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant={selectedId === "NEW" ? "secondary" : "default"}
            onClick={() => setSelectedId("NEW")}
          >
            <Plus aria-hidden="true" className="size-4" />
            {hw.multi.addAssignment}
          </Button>
        </div>

        {assignments.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            {assignments.map((item) => {
              const isSelected =
                selectedId !== "NEW" && activeAssignment?.id === item.id;
              const label =
                item.assignmentKey === "legacy-default"
                  ? hw.multi.defaultLabel
                  : item.title;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`inline-flex max-w-full items-center gap-2 rounded-lg border px-3 py-1.5 text-left text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-background text-foreground hover:bg-muted/50"
                  }`}
                >
                  <BookOpen aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="max-w-[180px] truncate">{label}</span>
                  {item.lesson ? (
                    <Badge variant="outline" className="text-[10px]">
                      {item.lesson.title}
                    </Badge>
                  ) : null}
                  {item.submissionCount > 0 ? (
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                      {item.submissionCount}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      <EnterpriseState
        loading={assignmentsResource.loading && !assignmentsResource.data}
        error={assignmentsResource.error}
        retry={assignmentsResource.reload}
      >
        {selectedId === "NEW" || activeAssignment ? (
          <AssignmentEditorBody
            key={
              selectedId === "NEW"
                ? "new-assignment"
                : `${activeAssignment!.id}-${activeAssignment!.updatedAt}`
            }
            course={course}
            assignment={selectedId === "NEW" ? null : activeAssignment}
            graders={gradersResource.data?.items ?? []}
            gradersLoading={gradersResource.loading}
            gradersError={gradersResource.error}
            onReloadGraders={gradersResource.reload}
            onSaved={(savedId) => {
              if (savedId) setSelectedId(savedId);
              assignmentsResource.reload();
              onSaved();
            }}
            onArchived={() => {
              setSelectedId("");
              assignmentsResource.reload();
              onSaved();
            }}
            onCancelCreate={() => setSelectedId("")}
            onDirtyChange={onDirtyChange}
          />
        ) : null}
      </EnterpriseState>
    </div>
  );
}
