import { ButtonLoading } from "@/components/ui/loading";
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  Layers,
  Paperclip,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { cn } from "@/lib/utils";
import { useHomeworkItem } from "./useHomeworkItem";
import { HomeworkSubmissionHistory } from "./HomeworkSubmissionHistory";
import { HomeworkSubmissionComposer } from "./HomeworkSubmissionComposer";

export function HomeworkItem(props: Parameters<typeof useHomeworkItem>[0]) {
  const item = useHomeworkItem(props);
  const {
    courseId,
    assignment,
    collapsible,
    t,
    copy,
    expanded,
    setExpanded,
    isDownloading,
    submission,
    opensAtText,
    dueAtText,
    isScheduledLocked,
    isOverdue,
    canSubmit,
    handleDownload,
    statusDisplay,
    StatusIcon,
  } = item;
  return (
    <Card
      id={`homework-assignment-${assignment.id}`}
      className={cn(
        "scroll-mt-24 overflow-hidden rounded-xl",
        statusDisplay.accent,
      )}
    >
      <div className="flex flex-col gap-3 p-3 sm:p-5 sm:flex-row sm:items-start sm:justify-between">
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
              <Badge dot variant={statusDisplay.variant}>
                {statusDisplay.label}
              </Badge>
              <Badge
                dot={assignment.requiredForCompletion}
                variant={assignment.requiredForCompletion ? "info" : "outline"}
                className="font-medium"
              >
                {assignment.requiredForCompletion
                  ? copy.required
                  : copy.optional}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/70 px-2 py-0.5 font-medium text-foreground/80">
                <Layers aria-hidden="true" className="size-3.5 text-muted-foreground" />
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

      <CardContent className="space-y-4 border-t bg-muted/10 px-3 py-4 sm:px-5">
        {isScheduledLocked && opensAtText ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-primary/20 bg-accent/60 px-3.5 py-2.5 text-sm text-foreground">
            <Clock3
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span>
              {t.courseBuilder.homeworkStudio.schedule.opensAt(opensAtText)}
            </span>
          </div>
        ) : assignment.prompt ? (
          <div className="overflow-x-auto py-2">
            <SafeRichText
              html={assignment.prompt}
              className="text-sm leading-relaxed text-foreground/85"
            />
          </div>
        ) : null}

        {assignment.attachments.length > 0 ? (
          <div className="space-y-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <Paperclip aria-hidden="true" className="size-3.5" />
              {copy.attachments}
            </p>
            <div className="flex flex-wrap gap-2">
              {assignment.attachments.map((attachment) => (
                <ButtonLoading
                  key={attachment.id}
                  loading={isDownloading(attachment.id)}
                  preserveWidth
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-auto min-h-9 max-w-full whitespace-normal rounded-lg bg-background text-xs"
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
                    className="size-3.5 text-muted-foreground"
                  />
                  {attachment.displayName}
                </ButtonLoading>
              ))}
            </div>
          </div>
        ) : null}

        <HomeworkSubmissionHistory {...item} />
        <HomeworkSubmissionComposer {...item} />
      </CardContent>
    </Card>
  );
}
