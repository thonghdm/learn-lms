"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { SectionLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { useBlobUrl } from "@/hooks/useBlobUrl";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { formatBytes } from "@/lib/utils";
import api, {
  downloadCourseHomeworkFile,
  fetchCourseHomeworkBlob,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AdminHomeworkSubmissionRow } from "@/types/course-homework";

function statusBadgeVariant(status: string) {
  if (status === "APPROVED") return "success" as const;
  if (status === "RETURNED") return "warning" as const;
  if (status === "FAILED") return "destructive" as const;
  if (status === "SUBMITTED") return "info" as const;
  return "secondary" as const;
}

export function HomeworkReviewDrawer({
  courseId,
  rows,
  activeIndex,
  onSelectIndex,
  onClose,
  onReviewed,
  refreshing,
}: {
  courseId: string;
  rows: AdminHomeworkSubmissionRow[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  refreshing: boolean;
  onReviewed: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const row = rows[activeIndex];
  const submission = row?.submission ?? null;
  const attempt = submission?.currentAttempt ?? null;

  const [reviewNote, setReviewNote] = useState(attempt?.reviewNote ?? "");
  const [grantCount, setGrantCount] = useState("1");
  const [reason, setReason] = useState("");
  const [reopenDueAt, setReopenDueAt] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [reopenGrantCount, setReopenGrantCount] = useState("1");
  const [extendDueAt, setExtendDueAt] = useState("");
  const [extendReason, setExtendReason] = useState("");
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [autoAdvance, setAutoAdvance] = useState(true);
  type ReviewDecision = "APPROVED" | "RETURNED" | "FAILED";
  const decisionLock = useRef(false);
  const [activeDecision, setActiveDecision] = useState<
    ReviewDecision | "grant" | "reopen" | "extend" | null
  >(null);
  const busy = refreshing || activeDecision !== null;
  const isPdf = attempt?.mimeType === "application/pdf";
  const submissionId = submission?.id ?? null;
  const filePath = `/admin/courses/${courseId}/homework/submissions/${submissionId}/file?attemptId=${attempt?.id}`;
  const {
    load,
    clear,
    url: previewUrl,
    loading: previewLoading,
    error: previewError,
  } = useBlobUrl();
  useEffect(() => {
    if (!submissionId || !isPdf) return;
    void load((signal) => fetchCourseHomeworkBlob(filePath, undefined, signal));
    return clear;
  }, [submissionId, isPdf, filePath, load, clear]);
  const { pending: downloading, run: handleDownload } = useSafeMutation(
    async () => {
      if (!attempt) return;
      try {
        await downloadCourseHomeworkFile(
          filePath,
          undefined,
          attempt.originalName,
        );
      } catch (error) {
        if (mounted.current) toast.error(enterpriseError(error, t));
      }
    },
  );

  if (!row || !submission || !attempt) return null;

  const orgUnitLabel = row.learner.orgUnit
    ? resolveMultiLang(row.learner.orgUnit.nameI18n, locale)
    : t.common.admin.none;
  const submittedText = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(attempt.submittedAt));

  const hasReachedLimit = Boolean(
    submission.maxAttempts != null &&
      submission.currentAttemptNumber >=
        submission.maxAttempts + submission.additionalAttemptsGranted,
  );

  const isFutureDateInput = (value: string) => {
    if (!value) return false;
    const parsed = new Date(value);
    return !Number.isNaN(parsed.getTime()) && parsed.getTime() > Date.now();
  };

  const handleDecision = async (
    decision: ReviewDecision | "grant" | "reopen" | "extend",
  ) => {
    if (refreshing || decisionLock.current) return;
    if (
      (decision === "reopen" && !isFutureDateInput(reopenDueAt)) ||
      (decision === "extend" && !isFutureDateInput(extendDueAt))
    ) {
      toast.error(hw.review.futureDeadlineRequired);
      return;
    }
    decisionLock.current = true;
    setActiveDecision(decision);
    try {
      if (decision === "grant") {
        await api.post(
          `/admin/courses/${courseId}/homework/submissions/${submission.id}/grant-attempts`,
          {
            revision: submission.revision,
            additionalAttempts: Number(grantCount),
            reason: reason.trim(),
          },
        );
        if (!mounted.current) return;
        toast.success(hw.review.grantSuccess);
        onReviewed();
        onClose();
        return;
      }
      if (decision === "reopen") {
        await api.post(
          `/admin/courses/${courseId}/homework/submissions/${submission.id}/reopen`,
          {
            revision: submission.revision,
            resubmitDueAt: new Date(reopenDueAt).toISOString(),
            reason: reopenReason.trim(),
            ...(hasReachedLimit
              ? { additionalAttempts: Number(reopenGrantCount) }
              : {}),
          },
        );
        if (!mounted.current) return;
        toast.success(hw.review.reopenSuccess);
        onReviewed();
        onClose();
        return;
      }
      if (decision === "extend") {
        await api.post(
          `/admin/courses/${courseId}/homework/submissions/${submission.id}/extend-deadline`,
          {
            revision: submission.revision,
            resubmitDueAt: new Date(extendDueAt).toISOString(),
            reason: extendReason.trim(),
          },
        );
        if (!mounted.current) return;
        toast.success(hw.review.extendSuccess);
        onReviewed();
        onClose();
        return;
      }
      await api.post(
        `/admin/courses/${courseId}/homework/submissions/${submission.id}/review`,
        {
          status: decision,
          revision: submission.revision,
          ...(reviewNote.trim() ? { reviewNote: reviewNote.trim() } : {}),
        },
      );
      if (!mounted.current) return;
      toast.success(hw.review.savedToast);
      onReviewed();
      if (autoAdvance) {
        const nextPending = rows.findIndex(
          (candidate, idx) =>
            idx > activeIndex &&
            candidate.submission &&
            candidate.status === "SUBMITTED",
        );
        if (nextPending >= 0) {
          onSelectIndex(nextPending);
        } else if (activeIndex + 1 < rows.length) {
          onSelectIndex(activeIndex + 1);
        } else {
          onClose();
        }
      }
    } catch (error) {
      if (!mounted.current) return;
      if (classifyApiError(error).status === 409) {
        toast.error(hw.review.conflict);
        onReviewed();
        return;
      }
      toast.error(enterpriseError(error, t));
    } finally {
      decisionLock.current = false;
      setActiveDecision(null);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && !decisionLock.current && onClose()}
    >
      <DialogContent
        onEscapeKeyDown={(event) => {
          if (decisionLock.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (decisionLock.current) event.preventDefault();
        }}
        closeLabel={t.common.admin.close}
        className="max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)] overflow-hidden sm:max-w-4xl md:max-h-[92dvh]"
      >
        <DialogHeader className="space-y-2 border-b pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
            <div className="min-w-0">
              <DialogTitle className="flex flex-wrap items-center gap-2 text-base">
                <span className="truncate">{userName(row.learner)}</span>
                <Badge variant={statusBadgeVariant(row.status)}>
                  {hw.statuses[row.status]}
                </Badge>
              </DialogTitle>
              <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                {row.learner.employeeCode ? (
                  <span>{row.learner.employeeCode}</span>
                ) : null}
                <span>· {orgUnitLabel}</span>
                <span>· {row.assignment.title}</span>
              </DialogDescription>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || activeIndex <= 0}
                onClick={() => onSelectIndex(activeIndex - 1)}
              >
                <ChevronLeft aria-hidden="true" className="size-4" />
                {hw.review.previous}
              </Button>
              <span className="px-2 text-xs tabular-nums text-muted-foreground">
                {activeIndex + 1} / {rows.length}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || activeIndex >= rows.length - 1}
                onClick={() => onSelectIndex(activeIndex + 1)}
              >
                {hw.review.next}
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="min-w-0 space-y-5 overflow-y-auto wrap-anywhere pt-2 pb-[env(safe-area-inset-bottom)]">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary"
              >
                <FileText className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {attempt.originalName}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hw.review.attemptMeta(
                    attempt.attemptNumber,
                    formatBytes(attempt.size, intlTag),
                    submittedText,
                  )}
                </p>
              </div>
            </div>
            <ButtonLoading
              loading={downloading}
              loadingText={t.common.loading.downloading}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void handleDownload()}
            >
              <Download aria-hidden="true" className="size-4" />
              {hw.review.downloadFile}
            </ButtonLoading>
          </div>

          {attempt.learnerNote ? (
            <div className="rounded-lg border bg-background px-3.5 py-2.5 text-sm">
              <span className="font-medium text-foreground">
                {hw.review.learnerNoteLabel}:{" "}
              </span>
              <span className="text-muted-foreground">
                {attempt.learnerNote}
              </span>
            </div>
          ) : null}

          {isPdf ? (
            <div className="overflow-hidden rounded-xl border bg-muted/20">
              {previewLoading ? (
                <SectionLoading variant="detail" />
              ) : previewError ? (
                <ErrorState
                  message={getLocalizedApiError(previewError, t)}
                  onRetry={() =>
                    void load((signal) =>
                      fetchCourseHomeworkBlob(filePath, undefined, signal),
                    )
                  }
                />
              ) : previewUrl ? (
                <iframe
                  src={previewUrl}
                  title={attempt.originalName}
                  className="h-[360px] w-full bg-background"
                />
              ) : null}
            </div>
          ) : null}

          {row.status === "SUBMITTED" && submission.canReview ? (
            <div className="space-y-3 border-t pt-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="homework-review-note"
                  className="block text-sm font-medium"
                >
                  {hw.review.noteLabel}
                </label>
                <textarea
                  id="homework-review-note"
                  rows={3}
                  maxLength={5000}
                  disabled={busy}
                  placeholder={hw.review.notePlaceholder}
                  value={reviewNote}
                  onChange={(event) => setReviewNote(event.target.value)}
                  className="w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
                />
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {hw.review.quickNotes.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={busy}
                      onClick={() => setReviewNote(preset)}
                      className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 hover:text-primary"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <Checkbox
                    checked={autoAdvance}
                    onCheckedChange={(checked) =>
                      setAutoAdvance(checked === true)
                    }
                  />
                  <span>{hw.review.autoAdvance}</span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <ButtonLoading
                    loading={activeDecision === "FAILED"}
                    loadingText={t.common.loading.saving}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="border-destructive/40 text-destructive hover:bg-destructive-soft hover:text-destructive"
                    onClick={() => void handleDecision("FAILED")}
                  >
                    <XCircle aria-hidden="true" className="size-4" />
                    {hw.review.failButton}
                  </ButtonLoading>
                  <ButtonLoading
                    loading={activeDecision === "RETURNED"}
                    loadingText={t.common.loading.saving}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="border-warning/40 text-warning hover:bg-warning-soft hover:text-warning"
                    onClick={() => void handleDecision("RETURNED")}
                  >
                    <RotateCcw aria-hidden="true" className="size-4" />
                    {hw.review.returnButton}
                  </ButtonLoading>
                  <ButtonLoading
                    loading={activeDecision === "APPROVED"}
                    loadingText={t.common.loading.saving}
                    type="button"
                    disabled={busy}
                    className="bg-success text-success-foreground hover:bg-success/90"
                    onClick={() => void handleDecision("APPROVED")}
                  >
                    <Check aria-hidden="true" className="size-4" />
                    {hw.review.approveButton}
                  </ButtonLoading>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 border-t pt-4 text-sm">
              <p className="font-medium">{hw.review.previousDecision}</p>
              {row.status === "RETURNED" && submission.canReview && submission.maxAttempts != null ? (
                <form
                  className="grid min-w-0 gap-3 py-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (reason.trim()) void handleDecision("grant");
                  }}
                >
                  <label className="grid min-w-0 gap-1">
                    {hw.review.grantCount}
                    <Input
                      type="number"
                      min={1}
                      max={500}
                      required
                      disabled={busy}
                      value={grantCount}
                      onChange={(event) => setGrantCount(event.target.value)}
                    />
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {hw.review.grantReason}
                    <Input
                      required
                      maxLength={1000}
                      disabled={busy}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                  </label>
                  <ButtonLoading
                    type="submit"
                    disabled={busy || !reason.trim()}
                    loading={activeDecision === "grant"}
                    loadingText={t.common.loading.saving}
                  >
                    {hw.review.grantButton}
                  </ButtonLoading>
                </form>
              ) : null}
              {row.status === "RETURNED" && submission.canReview ? (
                <form
                  className="grid min-w-0 gap-3 border-t py-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (extendReason.trim() && extendDueAt)
                      void handleDecision("extend");
                  }}
                >
                  <p className="font-medium">{hw.review.extendTitle}</p>
                  <label className="grid min-w-0 gap-1">
                    {hw.review.extendDueAt}
                    <Input
                      type="datetime-local"
                      required
                      disabled={busy}
                      value={extendDueAt}
                      onChange={(event) => setExtendDueAt(event.target.value)}
                    />
                  </label>
                  <label className="grid min-w-0 gap-1">
                    {hw.review.extendReason}
                    <Input
                      required
                      maxLength={1000}
                      disabled={busy}
                      value={extendReason}
                      onChange={(event) => setExtendReason(event.target.value)}
                    />
                  </label>
                  <ButtonLoading
                    type="submit"
                    disabled={busy || !extendReason.trim() || !extendDueAt}
                    loading={activeDecision === "extend"}
                    loadingText={t.common.loading.saving}
                  >
                    {hw.review.extendButton}
                  </ButtonLoading>
                </form>
              ) : null}
              {(row.status === "APPROVED" || row.status === "FAILED") &&
              submission.canReview ? (
                <form
                  className="grid min-w-0 gap-3 border-t py-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (reopenReason.trim() && reopenDueAt)
                      void handleDecision("reopen");
                  }}
                >
                  <p className="font-medium">{hw.review.reopenTitle}</p>
                  <label className="grid min-w-0 gap-1">
                    {hw.review.reopenDueAt}
                    <Input
                      type="datetime-local"
                      required
                      disabled={busy}
                      value={reopenDueAt}
                      onChange={(event) => setReopenDueAt(event.target.value)}
                    />
                  </label>
                  {hasReachedLimit ? (
                    <label className="grid min-w-0 gap-1">
                      {hw.review.grantCount}
                      <Input
                        type="number"
                        min={1}
                        max={500}
                        required
                        disabled={busy}
                        value={reopenGrantCount}
                        onChange={(event) =>
                          setReopenGrantCount(event.target.value)
                        }
                      />
                    </label>
                  ) : null}
                  <label className="grid min-w-0 gap-1">
                    {hw.review.reopenReason}
                    <Input
                      required
                      maxLength={1000}
                      disabled={busy}
                      value={reopenReason}
                      onChange={(event) => setReopenReason(event.target.value)}
                    />
                  </label>
                  <ButtonLoading
                    type="submit"
                    disabled={busy || !reopenReason.trim() || !reopenDueAt}
                    loading={activeDecision === "reopen"}
                    loadingText={t.common.loading.saving}
                  >
                    {hw.review.reopenButton}
                  </ButtonLoading>
                </form>
              ) : null}
              {attempt.reviewNote ? (
                <p className="text-muted-foreground">{attempt.reviewNote}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t.common.admin.none}
                </p>
              )}
              {attempt.resubmitDueAt ? (
                <p className="text-xs text-warning">
                  {t.courseHomework.resubmitDue(
                    new Intl.DateTimeFormat(intlTag, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(attempt.resubmitDueAt)),
                  )}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
