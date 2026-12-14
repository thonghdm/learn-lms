import Link from "next/link";
import {
  ChevronRight,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  Layers,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AssessmentsCenterState } from "../../assessments-center/useAssessmentsCenter";

export function AssessmentsTabPanel({
  t,
  intlTag,
  a,
  hw,
  assessmentsData,
  loading,
}: Pick<
  AssessmentsCenterState,
  "t" | "intlTag" | "a" | "hw" | "assessmentsData" | "loading"
>) {
  return (assessmentsData?.items.length ?? 0) === 0 ? (
    <Card className="rounded-xl">
      <CardContent className="py-8 text-center text-sm text-muted-foreground">
        {a.empty}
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
        {assessmentsData!.items.map((item) => {
          const statusBadge =
            item.status === "PASSED"
              ? { label: a.passed, variant: "success" as const }
              : item.status === "FAILED"
                ? { label: a.failed, variant: "destructive" as const }
                : item.status === "OVERDUE"
                  ? {
                      label: a.overdue,
                      variant: "destructive" as const,
                    }
                  : item.status === "SCHEDULED"
                    ? {
                        label: a.scheduled,
                        variant: "secondary" as const,
                      }
                    : {
                        label: a.notStarted,
                        variant: "outline" as const,
                      };
          const locked =
            item.status === "SCHEDULED" || item.status === "OVERDUE";

          const placementLabel =
            item.placement === "SESSION"
              ? item.sessionTitle
                ? t.offlineCourseAdmin.sessionLabel(item.sessionTitle)
                : t.assessments.placements.SESSION
              : item.placement === "PRE_COURSE"
                ? a.placementPreCourse
                : item.placement === "CHAPTER"
                  ? a.placementChapter
                  : item.placement === "POST_COURSE"
                    ? a.placementPostCourse
                    : a.placementStandalone;

          return (
            <article
              key={item.id}
              className={cn(
                "relative flex items-center justify-between gap-2 p-3.5 sm:px-5",
                locked ? "bg-muted/25" : "bg-card",
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 hidden sm:flex size-9 shrink-0 items-center justify-center rounded-xl",
                    locked
                      ? "bg-muted text-muted-foreground"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  {locked ? (
                    <Lock aria-hidden="true" className="size-4" />
                  ) : (
                    <ClipboardCheck aria-hidden="true" className="size-4" />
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
                      {placementLabel}
                    </span>
                    {!item.allowRetake &&
                    item.attemptCount > 0 &&
                    item.status !== "PASSED" ? (
                      <Badge variant="outline">{a.noRetake}</Badge>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                    {item.courseTitle ? (
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-semibold text-foreground/90">
                        <BookOpen
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-muted-foreground"
                        />
                        <span className="break-words">{item.courseTitle}</span>
                      </span>
                    ) : null}
                    {item.chapterTitle ? (
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
                        <Layers
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        <span className="break-words">
                          {hw.chapterLabel(
                            item.chapterOrder,
                            item.chapterTitle,
                          )}
                        </span>
                      </span>
                    ) : null}
                    {item.availableFrom && item.status === "SCHEDULED" ? (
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
                    ) : item.dueAt ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                          item.overdue
                            ? "bg-destructive-soft text-destructive"
                            : "bg-muted text-foreground/80",
                        )}
                      >
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        {a.due}:{" "}
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(item.dueAt))}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted-foreground">
                        <CalendarClock
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        {a.noDueDate}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[13px] font-medium text-foreground/85">
                    <span>{a.questionsCount(item.questionCount)}</span>
                    {item.timeLimitMinutes ? (
                      <span>· {a.timeLimit(item.timeLimitMinutes)}</span>
                    ) : null}
                    {item.graded ? (
                      <span>
                        · {a.passScore(item.passScore, item.totalPoints)}
                      </span>
                    ) : null}
                    {item.bestScore !== null ? (
                      <span className="font-medium text-foreground">
                        · {a.score(item.bestScore)}
                      </span>
                    ) : null}
                    {item.attemptCount > 0 ? (
                      <span>· {a.attemptsCount(item.attemptCount)}</span>
                    ) : null}
                  </div>
                </div>
              </div>

              {locked ? (
                <span className="sr-only">
                  {item.status === "SCHEDULED"
                    ? a.lockedScheduled
                    : a.lockedOverdue}
                </span>
              ) : (
                <Link
                  href={`/dashboard/assessments/${item.id}`}
                  aria-label={`${a.openCourse}: ${item.title}`}
                  className="flex shrink-0 items-center gap-1 text-sm font-semibold text-muted-foreground after:absolute after:inset-0 hover:text-primary focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                >
                  <span className="hidden md:inline">{a.openCourse}</span>
                  <ChevronRight aria-hidden className="size-4" />
                </Link>
              )}
            </article>
          );
        })}
      </div>
    </Card>
  );
}
