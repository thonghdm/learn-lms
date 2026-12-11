import { ButtonLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { CalendarClock, Download, Eye, FileText, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { enterpriseError } from "@/lib/admin-enterprise";
import type { HomeworkItemState } from "./useHomeworkItem";

export function HomeworkSubmissionHistory({
  courseId,
  intlTag,
  t,
  copy,
  previewUrl,
  previewLoading,
  previewError,
  isDownloading,
  submission,
  currentAttempt,
  handleDownload,
  handleTogglePdfPreview,
  statusDisplay,
}: Pick<
  HomeworkItemState,
  | "courseId"
  | "intlTag"
  | "t"
  | "copy"
  | "previewUrl"
  | "previewLoading"
  | "previewError"
  | "isDownloading"
  | "submission"
  | "currentAttempt"
  | "handleDownload"
  | "handleTogglePdfPreview"
  | "statusDisplay"
>) {
  return submission ? (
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
          {copy.resubmitDue(formatDate(currentAttempt.resubmitDueAt, intlTag)!)}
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
            loading={previewLoading}
            preserveWidth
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
            loading={isDownloading(attempt.id)}
            preserveWidth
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
        <ErrorState
          message={enterpriseError(previewError, t)}
          retrying={previewLoading}
          onRetry={() => void handleTogglePdfPreview(currentAttempt.id)}
        />
      ) : null}
      {previewUrl ? (
        <iframe
          src={previewUrl}
          title={currentAttempt?.originalName ?? copy.title}
          className="h-[420px] w-full rounded-xl border bg-background"
        />
      ) : null}
    </div>
  ) : null;
}

function formatDate(value: string | null, intlTag: string) {
  if (!value) return null;
  return new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
