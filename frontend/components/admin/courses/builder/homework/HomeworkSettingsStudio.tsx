"use client";

import { buildOpenPreset, toLocalDateTimeInput } from "@/lib/date-presets";
import { useMemo, useRef, useState } from "react";
import {
  Archive,
  BookOpen,
  Calendar,
  Check,
  ClipboardCheck,
  Download,
  FileText,
  Layers,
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
import { Button, ButtonLoading } from "@/components/ui/button";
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
import { ProgressLoading } from "@/components/ui/loading";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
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
  sessionId: string | null;
  status: HomeworkAssignmentStatus;
  availableFrom: string;
  dueAt: string;
  requiredForCompletion: boolean;
  allowResubmitBeforeReview: boolean;
  resubmitDays: number;
  maxAttempts: string;
  graderIds: string[];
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
    sessionId: a.sessionId ?? null,
    status: a.status,
    availableFrom: localDateTime(a.availableFrom),
    dueAt: localDateTime(a.dueAt),
    requiredForCompletion: a.requiredForCompletion,
    allowResubmitBeforeReview: a.allowResubmitBeforeReview,
    resubmitDays: a.resubmitDays,
    maxAttempts: a.maxAttempts === null ? "" : String(a.maxAttempts),
    graderIds: Array.isArray(a.graderIds) ? a.graderIds : [],
  };
}

function emptyDraft(): AssignmentDraft {
  return {
    title: "",
    prompt: "",
    lessonId: null,
    sessionId: null,
    status: "PUBLISHED",
    availableFrom: "",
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
  onInspectSubmissions,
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
  onInspectSubmissions: (assignmentId: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const hw = b.homeworkStudio;
  const presets = t.courseAssignments.studio.settings;
  const { busy, run } = useBuilderMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCreating = assignment === null;
  const isLegacyDefault = assignment?.assignmentKey === "legacy-default";
  const isContentLocked = Boolean(assignment && assignment.submissionCount > 0);

  const [initial] = useState<AssignmentDraft>(() =>
    assignment ? draftFromAssignment(assignment) : emptyDraft(),
  );
  const [value, setValue] = useState<AssignmentDraft>(initial);
  const [dueReason, setDueReason] = useState("");
  const uploadLock = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const { isBusy, runKeyed } = useKeyedBusy();
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [submittingAction, setSubmittingAction] = useState<"save" | "archive" | null>(null);

  const dirty = hasUnsavedChanges(initial, value);
  useDirtyForm(dirty, onDirtyChange);

  const dueAtChangedWithSubmissions =
    isContentLocked && value.dueAt !== initial.dueAt;

  const set = <K extends keyof AssignmentDraft>(
    key: K,
    next: AssignmentDraft[K],
  ) => setValue((prev) => ({ ...prev, [key]: next }));

  const selectedLessonIndex = useMemo(
    () => course.lessons.findIndex((l) => l.id === value.lessonId),
    [course.lessons, value.lessonId],
  );
  const selectedLesson =
    selectedLessonIndex >= 0 ? course.lessons[selectedLessonIndex] : null;
  const offline = course.deliveryMode === "OFFLINE";
  const sessions = course.offlineSessions ?? [];
  const selectedSessionIndex = sessions.findIndex((item) => item.id === value.sessionId);
  const selectedSession = sessions[selectedSessionIndex];
  const o = t.offlineCourseAdmin;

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

    if (isLegacyDefault && assignment) {
      const legacyPayload = {
        homeworkEnabled: value.status === "PUBLISHED",
        ...(!isContentLocked
          ? {
              homeworkTitle: value.title.trim() || course.title,
              homeworkPrompt: value.prompt,
            }
          : {}),
        homeworkAvailableFrom: value.availableFrom
          ? new Date(value.availableFrom).toISOString()
          : null,
        homeworkDueAt: value.dueAt ? new Date(value.dueAt).toISOString() : null,
        homeworkRequiredForCompletion: value.requiredForCompletion,
        homeworkAllowResubmitBeforeReview: value.allowResubmitBeforeReview,
        homeworkResubmitDays: value.resubmitDays,
        homeworkGraderIds: value.graderIds,
        ...(dueAtChangedWithSubmissions ? { reason: dueReason.trim() } : {}),
      };
      setSubmittingAction("save");
      try {
        if (
          await run(() =>
            api.patch(`/admin/courses/${course.id}/homework`, legacyPayload),
          )
        ) {
          onSaved(assignment.id);
        }
      } finally {
        setSubmittingAction(null);
      }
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
      sessionId: value.sessionId,
      status: value.status,
      availableFrom: value.availableFrom
        ? new Date(value.availableFrom).toISOString()
        : null,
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
      setSubmittingAction("save");
      try {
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
      } finally {
        setSubmittingAction(null);
      }
      return;
    }

    setSubmittingAction("save");
    try {
      if (
        assignment &&
        (await run(() =>
          api.patch(
            `/admin/courses/${course.id}/homework/assignments/${assignment.id}`,
            payload,
          ),
        ))
      ) {
        onSaved(assignment.id);
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleUploadAttachment = async (file: File) => {
    if (!assignment || isContentLocked) return;
    if (uploadLock.current) return;
    uploadLock.current = true;
    setUploadProgress(null);
    setUploadingAttachment(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("displayName", file.name);
      await api.post(
        `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments`,
        form,
        {
          headers: { "Content-Type": undefined },
          onUploadProgress: ({ loaded, total }) => {
            if (total && total > 0) setUploadProgress(Math.round(loaded * 100 / total));
          },
        },
      );
      toast.success(t.common.admin.saved);
      onSaved(assignment.id);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      uploadLock.current = false;
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = (attachmentId: string) => runKeyed(attachmentId, async () => {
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
  });

  const handleArchive = async () => {
    if (!assignment || isLegacyDefault) return;
    setSubmittingAction("archive");
    try {
      if (
        await run(() =>
          api.post(
            `/admin/courses/${course.id}/homework/assignments/${assignment.id}/archive`,
          ),
        )
      ) {
        onArchived();
      }
    } finally {
      setSubmittingAction(null);
    }
  };

  const headingTitle = isCreating
    ? hw.multi.addAssignment
    : value.title.trim() ||
      (isLegacyDefault ? hw.multi.defaultLabel : assignment.title);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold">{headingTitle}</h2>
            <Badge
              variant="outline"
              className={
                selectedLesson
                  ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
              }
            >
              {selectedSession
                ? o.sessionHeading(selectedSessionIndex + 1, selectedSession.title)
                : selectedLesson
                ? hw.multi.chapterOption(
                    selectedLessonIndex + 1,
                    selectedLesson.title,
                  )
                : hw.multi.courseWide}
            </Badge>
            {isContentLocked ? (
              <Badge variant="outline" className="gap-1 text-xs">
                <Lock aria-hidden="true" className="size-3" />
                {hw.multi.contentLocked}
              </Badge>
            ) : null}
          </div>
        </div>

        {!isCreating && assignment ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={() => onInspectSubmissions(assignment.id)}
          >
            <ClipboardCheck aria-hidden="true" className="size-4" />
            {hw.tabs.submissions} ({assignment.submissionCount})
          </Button>
        ) : null}
      </div>

      <fieldset disabled={busy} className="space-y-5">
        <section className="space-y-4 rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary"
            >
              1
            </span>
            <h3 className="text-sm font-semibold">{hw.settings.step1Title}</h3>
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
              disabled={busy || isContentLocked}
              placeholder={hw.multi.titlePlaceholder}
              value={value.title}
              onChange={(event) => set("title", event.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {!isLegacyDefault ? (
              <div className="space-y-1.5">
                <span className="block text-sm font-medium">
                  {offline ? o.sessionScope : hw.multi.scopeLabel}
                </span>
                <Select
                  value={value.sessionId ?? value.lessonId ?? COURSE_WIDE_VALUE}
                  onValueChange={(next) => {
                    const id = next === COURSE_WIDE_VALUE ? null : next;
                    setValue((prev) => ({
                      ...prev,
                      lessonId: offline ? null : id,
                      sessionId: offline ? id : null,
                    }));
                  }}
                >
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={COURSE_WIDE_VALUE}>
                      {hw.multi.courseWide}
                    </SelectItem>
                    {offline && selectedLesson ? (
                      <SelectItem value={selectedLesson.id} disabled>
                        {hw.multi.chapterOption(selectedLessonIndex + 1, selectedLesson.title)}
                      </SelectItem>
                    ) : null}
                    {offline ? sessions.map((item, index) =>
                      item.status !== "CANCELLED" || item.id === value.sessionId ? (
                        <SelectItem key={item.id} value={item.id}>
                          {o.sessionHeading(index + 1, item.title)}
                        </SelectItem>
                      ) : null
                    ) : course.lessons.map((lesson, idx) => (
                      <SelectItem key={lesson.id} value={lesson.id}>
                        {hw.multi.chapterOption(idx + 1, lesson.title)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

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

          <AdminRichTextEditor
            id="homework-prompt"
            label={b.homeworkPrompt}
            placeholder={hw.settings.promptPlaceholder}
            disabled={busy || isContentLocked}
            value={value.prompt}
            onChange={(html) => set("prompt", html)}
          />

          {!isCreating && assignment ? (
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
                      accept=".pdf,.doc,.docx,.ppt,.pptx,.zip,.rar"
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

              {uploadingAttachment && <ProgressLoading value={uploadProgress} label={t.common.loading.uploading} />}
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
                        <ButtonLoading loading={isBusy(`download:${att.id}`)}
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={hw.review.downloadFile}
                          onClick={() =>
                            void runKeyed(`download:${att.id}`, async () => {
                              try {
                                await downloadCourseHomeworkFile(
                                  `/admin/courses/${course.id}/homework/assignments/${assignment.id}/attachments/${att.id}/file`,
                                  undefined,
                                  att.originalName,
                                );
                              } catch (error) {
                                toast.error(enterpriseError(error, t));
                              }
                            })
                          }
                        >
                          <Download aria-hidden="true" className="size-4" />
                        </ButtonLoading>
                        {!isContentLocked ? (
                          <ButtonLoading loading={isBusy(att.id)}
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={t.common.admin.delete}
                            onClick={() => void handleDeleteAttachment(att.id)}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </ButtonLoading>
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
            <h3 className="text-sm font-semibold">{hw.settings.step2Title}</h3>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="homework-available-from"
              className="block text-sm font-medium"
            >
              {hw.schedule.label}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Calendar
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="homework-available-from"
                  type="datetime-local"
                  className="h-10 pl-9"
                  value={value.availableFrom}
                  onChange={(event) => set("availableFrom", event.target.value)}
                />
              </div>
              {value.availableFrom ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-10 shrink-0"
                  onClick={() => set("availableFrom", "")}
                >
                  <X aria-hidden="true" className="size-3.5" />
                  {hw.schedule.clear}
                </Button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => set("availableFrom", buildOpenPreset("tomorrow"))}
                className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                {hw.schedule.presetTomorrow}
              </button>
              <button
                type="button"
                onClick={() =>
                  set("availableFrom", buildOpenPreset("nextMonday"))
                }
                className="rounded-md border bg-muted/40 px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
              >
                {hw.schedule.presetNextMonday}
              </button>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              {hw.schedule.homeworkHint}
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="homework-due" className="block text-sm font-medium">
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
              <h3 className="text-sm font-semibold">{b.graders}</h3>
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

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-5 py-3.5">
          <div>
            {!isCreating &&
            assignment &&
            !isLegacyDefault &&
            assignment.status !== "ARCHIVED" ? (
              <ButtonLoading
                loading={submittingAction === "archive"}
                loadingText={t.common.loading.saving}
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive"
                disabled={busy}
                onClick={() => void handleArchive()}
              >
                <Archive aria-hidden="true" className="size-3.5" />
                {hw.multi.archiveButton}
              </ButtonLoading>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {isCreating ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onCancelCreate}
              >
                {t.common.admin.cancel}
              </Button>
            ) : dirty ? (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setValue(initial)}
              >
                <RotateCcw aria-hidden="true" className="size-3.5" />
                {t.courseAssignments.studio.actions.clear}
              </Button>
            ) : null}
            <ButtonLoading
              loading={submittingAction === "save"}
              loadingText={t.common.loading.saving}
              type="submit"
              disabled={busy}
            >
              <Check aria-hidden="true" className="size-4" />
              {isCreating ? hw.multi.createSubmit : hw.settings.saveButton}
            </ButtonLoading>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

export function HomeworkSettingsStudio({
  course,
  onSaved,
  onDirtyChange,
  onInspectSubmissions,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onInspectSubmissions: (assignmentId: string) => void;
}) {
  const { t, intlTag } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const [selectedId, setSelectedId] = useState<string | "NEW">("");
  const [nowTs] = useState(() => Date.now());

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

  const lessonOrderById = useMemo(
    () =>
      new Map(course.lessons.map((lesson, idx) => [lesson.id, idx + 1])),
    [course.lessons],
  );

  const activeAssignment = useMemo(() => {
    if (selectedId === "NEW") return null;
    if (selectedId) {
      const found = assignments.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return assignments[0] ?? null;
  }, [assignments, selectedId]);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <aside className="rounded-xl border bg-card lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6">
        <div className="space-y-3 border-b p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{hw.schedule.listHeading}</h2>
            <Badge variant="secondary">{assignments.length}</Badge>
          </div>

          <Button
            type="button"
            size="sm"
            variant={selectedId === "NEW" ? "secondary" : "default"}
            className="w-full"
            onClick={() => setSelectedId("NEW")}
          >
            <Plus aria-hidden="true" className="size-4" />
            {hw.multi.addAssignment}
          </Button>
        </div>

        <EnterpriseState
          loading={assignmentsResource.loading && !assignmentsResource.data}
          error={assignmentsResource.error}
          retry={assignmentsResource.reload}
        >
          <div className="max-h-[560px] divide-y overflow-y-auto overscroll-contain">
            {assignments.map((item) => {
              const isSelected =
                selectedId !== "NEW" && activeAssignment?.id === item.id;
              const isDefault = item.assignmentKey === "legacy-default";
              const title =
                item.title.trim() ||
                (isDefault ? hw.multi.defaultLabel : item.title);
              const lessonNum = item.lessonId
                ? lessonOrderById.get(item.lessonId)
                : undefined;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition-colors ${
                    isSelected ? "bg-primary/10" : "hover:bg-muted/40"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {item.lesson ? (
                      <Layers className="size-3.5" />
                    ) : (
                      <BookOpen className="size-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span
                      className={`block truncate text-sm font-medium ${
                        isSelected ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {title}
                    </span>
                    <span className="flex flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          item.lesson
                            ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                            : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {item.session
                          ? t.offlineCourseAdmin.sessionLabel(item.session.title)
                          : item.lesson
                          ? lessonNum
                            ? hw.multi.chapterOption(lessonNum, item.lesson.title)
                            : item.lesson.title
                          : hw.multi.courseWide}
                      </Badge>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{t.courses.status[item.status]}</span>
                      {item.status === "PUBLISHED" &&
                      item.availableFrom &&
                      new Date(item.availableFrom).getTime() > nowTs ? (
                        <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                          {hw.schedule.badge(
                            new Intl.DateTimeFormat(intlTag, {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(item.availableFrom)),
                          )}
                        </span>
                      ) : null}
                      {item.requiredForCompletion ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-300">
                            {hw.summary.required}
                          </span>
                        </>
                      ) : null}
                      {item.submissionCount > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-primary">
                            {item.submissionCount}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </EnterpriseState>
      </aside>

      <div className="min-w-0 lg:col-span-8 xl:col-span-9">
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
              onInspectSubmissions={onInspectSubmissions}
              onDirtyChange={onDirtyChange}
            />
          ) : null}
        </EnterpriseState>
      </div>
    </div>
  );
}
