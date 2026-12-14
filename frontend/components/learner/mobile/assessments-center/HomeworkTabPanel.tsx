import {
  ChevronRight,
  BookOpen,
  CalendarClock,
  Clock3,
  FilePenLine,
  Layers,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AssessmentsCenterState } from "../../assessments-center/useAssessmentsCenter";

export function HomeworkTabPanel({
  t,
  intlTag,
  a,
  hw,
  setDrawerSelection,
  homeworkData,
  loading,
}: Pick<
  AssessmentsCenterState,
  | "t"
  | "intlTag"
  | "a"
  | "hw"
  | "setDrawerSelection"
  | "homeworkData"
  | "loading"
>) {
  return (homeworkData?.items.length ?? 0) === 0 ? (
    <Card className="rounded-xl">
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        {hw.empty}
      </CardContent>
    </Card>
  ) : (
    <Card
      className={cn(
        "overflow-hidden rounded-xl transition-opacity",
        loading && "opacity-60",
      )}
    >
      <div className="divide-y">
        {homeworkData!.items.map((item) => {
          const statusBadge =
            item.status === "APPROVED"
              ? { label: hw.approved, variant: "success" as const }
              : item.status === "RETURNED"
                ? { label: hw.returned, variant: "warning" as const }
                : item.status === "SUBMITTED"
                  ? {
                      label: hw.submitted,
                      variant: "secondary" as const,
                    }
                  : item.status === "FAILED"
                    ? {
                        label: hw.failed,
                        variant: "destructive" as const,
                      }
                    : item.status === "OVERDUE"
                      ? {
                          label: hw.overdue,
                          variant: "destructive" as const,
                        }
                      : item.status === "SCHEDULED"
                        ? {
                            label: hw.scheduled,
                            variant: "secondary" as const,
                          }
                        : {
                            label: hw.notStarted,
                            variant: "outline" as const,
                          };
          const isScheduled = item.status === "SCHEDULED";
          const effectiveDue =
            item.status === "RETURNED"
              ? (item.resubmitDueAt ?? item.dueAt)
              : item.dueAt;

          return (
            <article
              key={item.assignmentId}
              className={cn(
                "relative flex items-center justify-between gap-2 p-3.5 sm:px-5",
                item.status === "RETURNED"
                  ? "border border-warning/50 bg-card"
                  : isScheduled
                    ? "bg-muted/25"
                    : "bg-card",
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 hidden sm:flex size-9 shrink-0 items-center justify-center rounded-xl",
                    isScheduled
                      ? "bg-muted text-muted-foreground"
                      : item.status === "RETURNED"
                        ? "bg-warning-soft text-warning"
                        : "bg-muted text-muted-foreground",
                  )}
                >
                  {isScheduled ? (
                    <Lock aria-hidden="true" className="size-4" />
                  ) : (
                    <FilePenLine aria-hidden="true" className="size-4" />
                  )}
                </span>
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2
                      title={item.title}
                      className="break-words text-[15px] font-semibold text-foreground"
                    >
                      {item.title}
                    </h2>
                    <Badge dot variant={statusBadge.variant}>
                      {statusBadge.label}
                    </Badge>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {item.lessonId ? hw.typeChapter : hw.typeCourse}
                    </span>
                    {item.requiredForCompletion ? (
                      <Badge variant="outline">{hw.requiredBadge}</Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-semibold text-foreground/90">
                      <BookOpen
                        aria-hidden="true"
                        className="size-3.5 shrink-0 text-muted-foreground"
                      />
                      <span className="break-words">{item.courseTitle}</span>
                    </span>
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
                      <Layers
                        aria-hidden="true"
                        className="size-3.5 shrink-0"
                      />
                      <span className="break-words">
                        {item.sessionTitle
                          ? t.offlineCourseAdmin.sessionLabel(item.sessionTitle)
                          : item.lessonTitle
                            ? hw.chapterLabel(
                                item.lessonOrder,
                                item.lessonTitle,
                              )
                            : hw.courseScope}
                      </span>
                    </span>
                    {item.availableFrom && isScheduled ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 font-medium text-warning">
                        <Clock3
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        {a.available}:{" "}
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(item.availableFrom))}
                      </span>
                    ) : effectiveDue ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                          item.overdue
                            ? "bg-destructive-soft text-destructive"
                            : item.status === "RETURNED"
                              ? "bg-warning-soft text-warning"
                              : "bg-muted text-foreground/80",
                        )}
                      >
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        {item.status === "RETURNED" ? hw.resubmitDue : hw.due}:{" "}
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(effectiveDue))}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        {hw.noDueDate}
                      </span>
                    )}
                    {item.attemptCount > 0 || item.maxAttempts ? (
                      <span className="text-muted-foreground">
                        · {hw.attempts(item.attemptCount, item.maxAttempts)}
                      </span>
                    ) : null}
                  </div>

                  {item.reviewNote &&
                  (item.status === "RETURNED" || item.status === "FAILED") ? (
                    <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-foreground">
                      {item.reviewNote}
                    </p>
                  ) : null}
                </div>
              </div>

              {isScheduled ? (
                <span className="sr-only">{a.lockedScheduled}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setDrawerSelection(item)}
                  aria-label={`${item.canSubmit ? hw.submitNow : hw.viewSubmission}: ${item.title}`}
                  className="flex shrink-0 items-center gap-1 text-sm font-semibold text-muted-foreground after:absolute after:inset-0 hover:text-primary focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                >
                  <span className="hidden md:inline">
                    {item.canSubmit ? hw.submitNow : hw.viewSubmission}
                  </span>
                  <ChevronRight aria-hidden className="size-4" />
                </button>
              )}
            </article>
          );
        })}
      </div>
    </Card>
  );
}
