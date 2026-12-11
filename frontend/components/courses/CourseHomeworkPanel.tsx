"use client";

import { ButtonLoading, LoadingRegion, ProgressLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useBlobUrl } from "@/hooks/useBlobUrl";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  Eye,
  FileArchive,
  FilePenLine,
  FileText,
  Layers,
  Lock,
  Paperclip,
  Upload,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { enterpriseError } from "@/lib/admin-enterprise";
import {
  downloadCourseHomeworkFile,
  fetchCourseHomework,
  fetchCourseHomeworkBlob,
  submitCourseHomework,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  CourseHomeworkAssignment,
  CourseHomeworkResponse,
} from "@/types/course-homework";

const HOMEWORK_ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.zip,.rar,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip,application/x-zip-compressed,application/vnd.rar,application/x-rar-compressed";

const FORMAT_BADGES = ["PDF", "DOC/DOCX", "PPT/PPTX", "ZIP", "RAR"] as const;

function formatDate(value: string | null, intlTag: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function canLearnerSubmit(
  homeworkEnabled: boolean,
  assignment: CourseHomeworkAssignment,
): boolean {
  if (!homeworkEnabled || assignment.status !== "PUBLISHED") return false;
  const now = Date.now();
  if (
    assignment.availableFrom &&
    new Date(assignment.availableFrom).getTime() > now
  ) {
    return false;
  }
  const submission = assignment.submission;
  if (!submission) {
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (
    submission.currentStatus === "APPROVED" ||
    submission.currentStatus === "FAILED"
  ) {
    return false;
  }
  const maxAllowed =
    assignment.maxAttempts === null
      ? null
      : assignment.maxAttempts + (submission.additionalAttemptsGranted ?? 0);
  if (maxAllowed !== null && submission.currentAttemptNumber >= maxAllowed) {
    return false;
  }
  if (submission.currentStatus === "SUBMITTED") {
    if (!assignment.allowResubmitBeforeReview) return false;
    if (assignment.dueAt && new Date(assignment.dueAt).getTime() < now) {
      return false;
    }
    return true;
  }
  if (submission.currentStatus === "RETURNED") {
    const currentAttempt = submission.attempts.at(-1);
    if (
      currentAttempt?.resubmitDueAt &&
      new Date(currentAttempt.resubmitDueAt).getTime() < now
    ) {
      return false;
    }
    return true;
  }
  return false;
}

function HomeworkItem({
  courseId,
  homeworkEnabled,
  assignment,
  token,
  intlTag,
  defaultExpanded,
  collapsible,
  onSubmitted,
}: {
  courseId: string;
  homeworkEnabled: boolean;
  assignment: CourseHomeworkAssignment;
  token: string;
  intlTag: string;
  defaultExpanded: boolean;
  collapsible: boolean;
  onSubmitted: () => Promise<void>;
}) {
  const { t } = useLocale();
  const copy = t.courseHomework;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const { url: previewUrl, loading: previewLoading, error: previewError, load: loadPreview, clear: clearPreview } = useBlobUrl();
  const { isBusy: isDownloading, runKeyed } = useKeyedBusy();
  const submitLock = useRef(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [nowTs] = useState(() => Date.now());

  const submission = assignment.submission;
  const currentAttempt = submission?.attempts.at(-1);
  const opensAtText = formatDate(assignment.availableFrom, intlTag);
  const dueAtText = formatDate(assignment.dueAt, intlTag);
  const isScheduledLocked =
    !submission &&
    Boolean(
      assignment.availableFrom &&
      new Date(assignment.availableFrom).getTime() > nowTs,
    );
  const isOverdue =
    !submission &&
    !isScheduledLocked &&
    Boolean(assignment.dueAt && new Date(assignment.dueAt).getTime() < nowTs);
  const canSubmit = canLearnerSubmit(homeworkEnabled, assignment);

  const send = async () => {
    if (submitLock.current) return;
    if (!file) {
      toast.error(copy.fileRequired);
      return;
    }
    submitLock.current = true;
    setUploadProgress(null);
    setBusy(true);
    try {
      await submitCourseHomework(courseId, assignment.id, file, note, token, setUploadProgress);
      clearPreview();
      setFile(null);
      setNote("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast.success(copy.submitSuccess);
      await onSubmitted();
    } catch (error) {
      toast.error(enterpriseError(error, t) || copy.submitError);
    } finally {
      submitLock.current = false;
      setBusy(false);
    }
  };

  const handleDownload = (id: string, path: string, filename: string) => runKeyed(id, async () => {
    try {
      await downloadCourseHomeworkFile(path, token, filename);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  });

  const handleTogglePdfPreview = (attemptId: string) => {
    if (previewUrl) {
      clearPreview();
      return;
    }
    return loadPreview((signal) => fetchCourseHomeworkBlob(
      `/courses/${courseId}/homework/attempts/${attemptId}/file`,
      token,
      signal,
    ));
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (submitLock.current || busy) return;
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  };

  // Visual status badge + left border accent
  const statusDisplay = (() => {
    if (submission) {
      if (submission.currentStatus === "APPROVED") {
        return {
          label: copy.status.APPROVED,
          variant: "success" as const,
          accent: "border-l-success",
          iconBg: "bg-success-soft text-success",
          Icon: CheckCircle2,
        };
      }
      if (submission.currentStatus === "RETURNED") {
        return {
          label: copy.status.RETURNED,
          variant: "warning" as const,
          accent: "border-l-warning",
          iconBg: "bg-warning-soft text-warning",
          Icon: AlertCircle,
        };
      }
      if (submission.currentStatus === "FAILED") {
        return {
          label: copy.status.FAILED,
          variant: "destructive" as const,
          accent: "border-l-destructive",
          iconBg: "bg-destructive-soft text-destructive",
          Icon: AlertCircle,
        };
      }
      return {
        label: copy.status[submission.currentStatus],
        variant: "info" as const,
        accent: "border-l-primary",
        iconBg: "bg-accent text-primary",
        Icon: Clock3,
      };
    }
    if (isScheduledLocked) {
      return {
        label: copy.scheduled,
        variant: "secondary" as const,
        accent: "border-l-muted-foreground/40",
        iconBg: "bg-muted text-muted-foreground",
        Icon: Lock,
      };
    }
    if (isOverdue) {
      return {
        label: copy.overdue,
        variant: "destructive" as const,
        accent: "border-l-destructive",
        iconBg: "bg-destructive-soft text-destructive",
        Icon: AlertCircle,
      };
    }
    return {
      label: copy.notSubmitted,
      variant: "outline" as const,
      accent: "border-l-primary/70",
      iconBg: "bg-accent text-primary",
      Icon: FilePenLine,
    };
  })();

  const StatusIcon = statusDisplay.Icon;
  const isArchiveFile = file ? /\.(zip|rar)$/i.test(file.name) : false;
  const showSubmitForm = canSubmit && (!collapsible || expanded);

  return (
    <Card
      id={`homework-assignment-${assignment.id}`}
      className={cn(
        "scroll-mt-24 overflow-hidden rounded-2xl border-l-[3.5px] shadow-xs transition-shadow hover:shadow-sm",
        statusDisplay.accent,
      )}
    >
      {/* Card Header */}
      <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <span
            className={cn(
              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
              statusDisplay.iconBg,
            )}
          >
            <StatusIcon aria-hidden="true" className="size-4" />
          </span>

          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                {assignment.title}
              </h3>
              <Badge variant={statusDisplay.variant}>
                {statusDisplay.label}
              </Badge>
              <Badge
                variant={assignment.requiredForCompletion ? "info" : "outline"}
                className="font-medium"
              >
                {assignment.requiredForCompletion
                  ? copy.required
                  : copy.optional}
              </Badge>
            </div>

            {/* Structured metadata chips */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/70 px-2 py-0.5 font-medium text-foreground/80">
                <Layers aria-hidden="true" className="size-3.5 text-primary" />
                <span>
                  {assignment.session
                    ? t.offlineCourseAdmin.sessionLabel(
                        assignment.session.title,
                      )
                    : assignment.lesson
                      ? copy.lesson(assignment.lesson.title)
                      : copy.courseScope}
                </span>
              </span>

              {dueAtText ? (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-medium",
                    isOverdue
                      ? "bg-destructive-soft text-destructive"
                      : "bg-muted/70 text-foreground/80",
                  )}
                >
                  <CalendarClock aria-hidden="true" className="size-3.5" />
                  <span>{copy.dueAt(dueAtText)}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/50 px-2 py-0.5 text-muted-foreground">
                  <CalendarClock aria-hidden="true" className="size-3.5" />
                  <span>{copy.noDueDate}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Toggle Submit Form button when collapsible */}
        {collapsible && canSubmit ? (
          <Button
            type="button"
            size="sm"
            variant={expanded ? "outline" : "default"}
            onClick={() => setExpanded((prev) => !prev)}
            className="w-fit shrink-0 self-end sm:self-start"
          >
            {expanded ? (
              <>
                <ChevronUp aria-hidden="true" className="size-4" />
                {copy.collapseSubmit}
              </>
            ) : (
              <>
                <Upload aria-hidden="true" className="size-3.5" />
                {submission ? copy.resubmit : copy.expandSubmit}
                <ChevronDown aria-hidden="true" className="size-4" />
              </>
            )}
          </Button>
        ) : null}
      </div>

      {/* Body content */}
      <CardContent className="space-y-4 border-t bg-muted/10 px-5 py-4">
        {/* Scheduled Notice or Prompt */}
        {isScheduledLocked && opensAtText ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-accent/60 px-3.5 py-2.5 text-sm text-foreground">
            <Clock3
              aria-hidden="true"
              className="size-4 shrink-0 text-primary"
            />
            <span>
              {t.courseBuilder.homeworkStudio.schedule.opensAt(opensAtText)}
            </span>
          </div>
        ) : assignment.prompt ? (
          <div className="rounded-xl border bg-background px-4 py-3">
            <SafeRichText
              html={assignment.prompt}
              className="text-sm leading-relaxed text-foreground/85"
            />
          </div>
        ) : null}

        {/* Reference attachments */}
        {assignment.attachments.length > 0 ? (
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <Paperclip aria-hidden="true" className="size-3.5" />
              {copy.attachments}
            </p>
            <div className="flex flex-wrap gap-2">
              {assignment.attachments.map((attachment) => (
                <ButtonLoading
                  key={attachment.id}
                  loading={isDownloading(attachment.id)} preserveWidth
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-lg bg-background text-xs"
                  onClick={() =>
                    void handleDownload(
                      attachment.id,
                      `/courses/${courseId}/homework/attachments/${attachment.id}/file`,
                      attachment.originalName,
                    )
                  }
                >
                  <Download
                    aria-hidden="true"
                    className="size-3.5 text-primary"
                  />
                  {attachment.displayName}
                </ButtonLoading>
              ))}
            </div>
          </div>
        ) : null}

        {/* Existing submission status & history */}
        {submission ? (
          <div className="space-y-3 rounded-xl border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <FileText aria-hidden="true" className="size-4 text-primary" />
                <span>{copy.status[submission.currentStatus]}</span>
              </div>
              <Badge variant={statusDisplay.variant}>
                {copy.attempt(submission.currentAttemptNumber)}
              </Badge>
            </div>

            {currentAttempt?.resubmitDueAt ? (
              <p className="inline-flex items-center gap-1.5 rounded-md bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
                <CalendarClock aria-hidden="true" className="size-3.5" />
                {copy.resubmitDue(
                  formatDate(currentAttempt.resubmitDueAt, intlTag)!,
                )}
              </p>
            ) : null}

            {currentAttempt?.reviewNote ? (
              <div className="rounded-lg border border-warning/30 bg-warning-soft/30 px-3.5 py-2.5 text-sm">
                <p className="text-xs font-semibold text-foreground">
                  {copy.reviewNote}
                </p>
                <p className="mt-0.5 text-muted-foreground">
                  {currentAttempt.reviewNote}
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              {currentAttempt?.mimeType === "application/pdf" ? (
                <ButtonLoading
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={previewLoading} preserveWidth
                  onClick={() => void handleTogglePdfPreview(currentAttempt.id)}
                  className="h-8 text-xs"
                >
                  {previewUrl ? (
                    <X aria-hidden="true" className="size-3.5" />
                  ) : (
                    <Eye aria-hidden="true" className="size-3.5 text-primary" />
                  )}
                  {previewUrl
                    ? copy.hidePreview
                    : `${copy.previewPdf}: ${currentAttempt.originalName}`}
                </ButtonLoading>
              ) : null}
              {submission.attempts.map((attempt) => (
                <ButtonLoading
                  key={attempt.id}
                  loading={isDownloading(attempt.id)} preserveWidth
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    void handleDownload(
                      attempt.id,
                      `/courses/${courseId}/homework/attempts/${attempt.id}/file`,
                      attempt.originalName,
                    )
                  }
                  className="h-8 text-xs"
                >
                  <Download aria-hidden="true" className="size-3.5" />
                  {copy.attempt(attempt.attemptNumber)}
                </ButtonLoading>
              ))}
            </div>

            {Boolean(previewError) && currentAttempt ? (
              <ErrorState message={enterpriseError(previewError, t)} retrying={previewLoading} onRetry={() => void handleTogglePdfPreview(currentAttempt.id)} />
            ) : null}
            {previewUrl ? (
              <iframe
                src={previewUrl}
                title={currentAttempt?.originalName ?? copy.title}
                className="h-[420px] w-full rounded-xl border bg-background"
              />
            ) : null}
          </div>
        ) : null}

        {/* Modern Drag & Drop Submission Form */}
        {showSubmitForm ? (
          <div className="space-y-3.5 rounded-xl border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                className="text-sm font-semibold text-foreground"
                htmlFor={`homework-file-${assignment.id}`}
              >
                {submission ? copy.resubmit : copy.submit}
              </label>
              <div className="flex flex-wrap items-center gap-1">
                {FORMAT_BADGES.map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground"
                  >
                    {fmt}
                  </span>
                ))}
              </div>
            </div>

            <input
              ref={fileInputRef}
              id={`homework-file-${assignment.id}`}
              type="file"
              className="sr-only"
              accept={HOMEWORK_ACCEPT}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              aria-label={copy.chooseFile}
              disabled={busy}
            />

            {file ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/40 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                    {isArchiveFile ? (
                      <FileArchive aria-hidden="true" className="size-4" />
                    ) : (
                      <FileText aria-hidden="true" className="size-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {file.name}
                    </p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatFileSize(file.size)}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={busy}
                  aria-label={copy.removeFile}
                  onClick={() => {
                    setFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={busy ? -1 : 0}
                onClick={() => !busy && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (!busy && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!busy) setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={cn(
                  "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-all",
                  dragOver
                    ? "border-primary bg-accent/60"
                    : "border-border bg-muted/20 hover:border-primary/50 hover:bg-accent/30",
                  busy && "pointer-events-none opacity-60",
                )}
              >
                <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-primary transition-transform group-hover:scale-105">
                  <UploadCloud aria-hidden="true" className="size-5" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    {copy.dropzoneTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {copy.dropzoneHint}
                  </p>
                </div>
              </div>
            )}

            <Textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={copy.notePlaceholder}
              aria-label={copy.notePlaceholder}
              disabled={busy}
              rows={2}
              className="min-h-[72px] resize-y rounded-xl bg-muted/20"
            />

            {busy ? <ProgressLoading value={uploadProgress} label={t.common.loading.uploading} /> : null}
            <div className="flex items-center justify-end">
              <ButtonLoading
                type="button"
                onClick={() => void send()}
                disabled={!file}
                loading={busy}
                loadingText={copy.submitting}
                className="rounded-xl px-5 font-semibold"
              >
                <Upload aria-hidden="true" className="size-4" />
                {copy.submit}
              </ButtonLoading>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function CourseHomeworkPanel({
  courseId,
  token,
  assignmentId,
  collapsible,
  defaultExpanded,
  initialData,
  onSubmitted,
}: {
  courseId: string;
  token: string;
  assignmentId?: string;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  initialData?: CourseHomeworkResponse;
  onSubmitted?: () => void | Promise<void>;
}) {
  const { t, intlTag } = useLocale();
  const copy = t.courseHomework;
  const resource = useAsyncResource<CourseHomeworkResponse>(
    (signal) => fetchCourseHomework(courseId, token, signal),
    [courseId, token],
    { enabled: initialData === undefined, keepPreviousData: true },
  );
  const data = initialData ?? resource.data;

  const visibleItems = useMemo(() => {
    if (!data) return [];
    return assignmentId
      ? data.items.filter((item) => item.id === assignmentId)
      : data.items;
  }, [assignmentId, data]);

  const stats = useMemo(() => {
    const total = visibleItems.length;
    const approved = visibleItems.filter(
      (item) => item.submission?.currentStatus === "APPROVED",
    ).length;
    const pending = visibleItems.filter(
      (item) =>
        data &&
        canLearnerSubmit(data.homeworkEnabled, item) &&
        (!item.submission || item.submission.currentStatus === "RETURNED"),
    ).length;
    return { total, approved, pending };
  }, [data, visibleItems]);

  if (resource.error) {
    return (
      <Card className={cn("rounded-2xl", !assignmentId && "mt-8")}>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6">
          <p className="text-sm text-destructive">{copy.loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resource.reload}
          >
            {copy.retry}
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!data) {
    return (
      <LoadingRegion label={t.common.loading.section} className={cn("space-y-3", !assignmentId && "mt-8")}>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-40 w-full rounded-2xl" />
      </LoadingRegion>
    );
  }
  if (visibleItems.length === 0) {
    return null;
  }

  const isCollapsible =
    collapsible ?? (!assignmentId && visibleItems.length > 0);

  return (
    <section
      className={assignmentId ? "space-y-4" : "mt-10 space-y-5 border-t pt-8"}
      aria-labelledby={assignmentId ? undefined : "course-homework-heading"}
    >
      {!assignmentId ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <FilePenLine aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2
                id="course-homework-heading"
                className="text-xl font-bold tracking-tight text-foreground sm:text-2xl"
              >
                {copy.title}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {copy.description}
              </p>
            </div>
          </div>

          {/* Compact summary pills */}
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="inline-flex items-center rounded-lg border bg-card px-2.5 py-1 text-foreground tabular-nums">
              {copy.summaryTotal(stats.total)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-success-soft px-2.5 py-1 text-success tabular-nums">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              {copy.summaryDone(stats.approved)}
            </span>
            {stats.pending > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-warning-soft px-2.5 py-1 text-warning tabular-nums">
                <Clock3 aria-hidden="true" className="size-3.5" />
                {copy.summaryPending(stats.pending)}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {!data.homeworkEnabled ? (
        <div className="rounded-xl border border-warning/30 bg-warning-soft/40 px-4 py-3 text-sm text-warning">
          {copy.disabled}
        </div>
      ) : null}

      <div className="space-y-4">
        {visibleItems.map((assignment) => {
          const itemDefaultExpanded =
            defaultExpanded !== undefined ? defaultExpanded : !isCollapsible;

          return (
            <HomeworkItem
              key={assignment.id}
              courseId={courseId}
              homeworkEnabled={data.homeworkEnabled}
              assignment={assignment}
              token={token}
              intlTag={intlTag}
              defaultExpanded={itemDefaultExpanded}
              collapsible={isCollapsible}
              onSubmitted={async () => {
                if (initialData === undefined) resource.reload();
                await onSubmitted?.();
              }}
            />
          );
        })}
      </div>
    </section>
  );
}
