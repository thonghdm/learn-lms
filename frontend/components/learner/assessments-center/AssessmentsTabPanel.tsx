import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  Layers,
  Lock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AssessmentsCenterState } from "./useAssessmentsCenter";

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
      <CardContent className="py-14 text-center text-sm text-muted-foreground">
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
            item.status === "SCHEDULED" || (!item.attemptCount && !item.canTake);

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
                "flex flex-col gap-3 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5",
                locked ? "bg-muted/25" : "bg-card",
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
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
                    <h2 title={item.title} className="line-clamp-2 text-sm font-semibold text-foreground">
                      {item.title}
                    </h2>
                    <Badge dot variant={statusBadge.variant}>
                      {statusBadge.label}
                    </Badge>
                    <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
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
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 font-medium text-foreground/85">
                        <BookOpen
                          aria-hidden="true"
                          className="size-3.5 shrink-0 text-muted-foreground"
                        />
                        <span className="truncate">{item.courseTitle}</span>
                      </span>
                    ) : null}
                    {item.chapterTitle ? (
                      <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
                        <Layers
                          aria-hidden="true"
                          className="size-3.5 shrink-0"
                        />
                        <span className="truncate">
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

                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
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

              <div className="flex shrink-0 items-center justify-end [&_button]:h-auto [&_button]:min-h-9 [&_button]:whitespace-normal">
                {item.status === "SCHEDULED" ? (
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Lock aria-hidden="true" className="size-3.5" />
                    {a.lockedScheduled}
                  </Button>
                ) : locked ? (
                  <Button type="button" size="sm" variant="outline" disabled>
                    <Lock aria-hidden="true" className="size-3.5" />
                    {item.overdue ? a.lockedOverdue : item.remainingAttempts === 0 ? a.noRetake : a.lockedPrerequisite}
                  </Button>
                ) : (
                  <Button
                    asChild
                    size="sm"
                    variant={item.status === "PASSED" ? "outline" : "default"}
                  >
                    <Link href={`/dashboard/assessments/${item.id}`}>
                      {a.openCourse}
                      <ArrowUpRight aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </Card>
  );
}
