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
import { getLocalizedApiError } from "@/lib/api-error";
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
}: {
  courseId: string;
  rows: AdminHomeworkSubmissionRow[];
  activeIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  onReviewed: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const row = rows[activeIndex];
  const submission = row?.submission ?? null;
  const attempt = submission?.currentAttempt ?? null;

  const [reviewNote, setReviewNote] = useState(attempt?.reviewNote ?? "");
  const [autoAdvance, setAutoAdvance] = useState(true);
  type ReviewDecision = "APPROVED" | "RETURNED" | "FAILED";
  const decisionLock = useRef(false);
  const [activeDecision, setActiveDecision] = useState<ReviewDecision | null>(null);
  const busy = activeDecision !== null;
  const isPdf = attempt?.mimeType === "application/pdf";
  const submissionId = submission?.id ?? null;
  const filePath = `/admin/courses/${courseId}/homework/submissions/${submissionId}/file`;
  const { load, clear, url: previewUrl, loading: previewLoading, error: previewError } = useBlobUrl();
  useEffect(() => {
    if (!submissionId || !isPdf) return;
    void load((signal) => fetchCourseHomeworkBlob(filePath, undefined, signal));
    return clear;
  }, [submissionId, isPdf, filePath, load, clear]);
  const { pending: downloading, run: handleDownload } = useSafeMutation(async () => {
    if (!attempt) return;
    try {
      await downloadCourseHomeworkFile(filePath, undefined, attempt.originalName);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  });

  if (!row || !submission || !attempt) return null;

  const orgUnitLabel = row.learner.orgUnit
    ? resolveMultiLang(row.learner.orgUnit.nameI18n, locale)
    : t.common.admin.none;
  const submittedText = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(attempt.submittedAt));

  const handleDecision = async (
    decision: ReviewDecision,
  ) => {
    if (decisionLock.current) return;
    decisionLock.current = true;
    setActiveDecision(decision);
    try {
      await api.post(
        `/admin/courses/${courseId}/homework/submissions/${submission.id}/review`,
        {
          status: decision,
          ...(reviewNote.trim() ? { reviewNote: reviewNote.trim() } : {}),
        },
      );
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
      toast.error(enterpriseError(error, t));
    } finally {
      decisionLock.current = false;
      setActiveDecision(null);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !decisionLock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={(event) => { if (decisionLock.current) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (decisionLock.current) event.preventDefault(); }}
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[92dvh] overflow-y-auto sm:max-w-4xl"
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

        <div className="space-y-5 pt-2">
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
            <ButtonLoading loading={downloading} loadingText={t.common.loading.downloading}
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
                  onRetry={() => void load((signal) => fetchCourseHomeworkBlob(filePath, undefined, signal))}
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

          {row.status === "SUBMITTED" ? (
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
                  className="w-full rounded-lg border border-input bg-card px-3.5 py-2.5 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/25"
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
                  <ButtonLoading loading={activeDecision === "FAILED"} loadingText={t.common.loading.saving}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                    onClick={() => void handleDecision("FAILED")}
                  >
                    <XCircle aria-hidden="true" className="size-4" />
                    {hw.review.failButton}
                  </ButtonLoading>
                  <ButtonLoading loading={activeDecision === "RETURNED"} loadingText={t.common.loading.saving}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    className="border-amber-500/40 text-amber-800 hover:bg-amber-500/10 dark:text-amber-200"
                    onClick={() => void handleDecision("RETURNED")}
                  >
                    <RotateCcw aria-hidden="true" className="size-4" />
                    {hw.review.returnButton}
                  </ButtonLoading>
                  <ButtonLoading loading={activeDecision === "APPROVED"} loadingText={t.common.loading.saving}
                    type="button"
                    disabled={busy}
                    className="bg-emerald-600 text-white hover:bg-emerald-700"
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
              {attempt.reviewNote ? (
                <p className="text-muted-foreground">{attempt.reviewNote}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t.common.admin.none}
                </p>
              )}
              {attempt.resubmitDueAt ? (
                <p className="text-xs text-amber-700 dark:text-amber-300">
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
