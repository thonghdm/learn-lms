"use client";

import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  FilePenLine,
  Layers,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { LearnerDashboard } from "@/types/learner-dashboard";

export function PendingHomeworkCard({
  dashboard,
}: {
  dashboard: LearnerDashboard;
}) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const hw = d.homework;

  if (!dashboard.pendingHomework.length) return null;

  return (
    <Card className="rounded-2xl shadow-xs">
      <CardHeader className="space-y-1 pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-warning-soft text-warning">
              <FilePenLine aria-hidden="true" className="size-4" />
            </span>
            <span>{hw.title}</span>
            <Badge
              variant="warning"
              className="h-5 px-2 text-[11px] tabular-nums"
            >
              {dashboard.pendingHomework.length}
            </Badge>
          </CardTitle>
          <Link
            href="/dashboard/assessments?tab=homework"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            {d.assessments.goToPage}
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
      </CardHeader>

      <CardContent className="max-h-[26rem] space-y-3 overflow-y-auto pr-1">
        {dashboard.pendingHomework.map((homework) => {
          const isReturned = homework.status === "RETURNED";
          const effectiveDue = isReturned
            ? (homework.resubmitDueAt ?? homework.dueAt)
            : homework.dueAt;

          return (
            <article
              key={homework.assignmentId}
              className={cn(
                "space-y-2.5 rounded-xl border border-l-[3px] p-3.5 transition-colors",
                isReturned
                  ? "border-l-warning bg-warning-soft/25 hover:bg-warning-soft/40"
                  : "border-l-primary bg-card hover:bg-muted/35",
              )}
            >
              {/* Title + Status & Type Badges */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={isReturned ? "warning" : "info"}
                    className="h-5 px-2 text-[10px] font-semibold"
                  >
                    {isReturned ? hw.returned : hw.notStarted}
                  </Badge>
                  <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    {homework.lessonTitle ? hw.typeChapter : hw.typeCourse}
                  </span>
                  {homework.requiredForCompletion ? (
                    <Badge
                      variant="outline"
                      className="h-5 px-1.5 text-[10px] font-medium"
                    >
                      {hw.requiredBadge}
                    </Badge>
                  ) : null}
                </div>
                <h3 className="text-sm font-semibold leading-snug text-foreground">
                  {homework.title}
                </h3>
              </div>

              {/* Structured Metadata: Course, Chapter/Scope, Deadline */}
              <div className="space-y-1.5 text-xs">
                <p className="flex items-center gap-1.5 font-medium text-foreground/85">
                  <BookOpen
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-primary"
                  />
                  <span className="truncate">{homework.courseTitle}</span>
                </p>
                <p className="flex items-center gap-1.5 text-muted-foreground">
                  <Layers aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate">
                    {homework.lessonTitle
                      ? hw.chapterLabel(
                          homework.lessonOrder ?? null,
                          homework.lessonTitle,
                        )
                      : hw.courseScope}
                  </span>
                </p>
                <div className="pt-0.5">
                  {effectiveDue ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                        isReturned
                          ? "bg-warning-soft text-warning"
                          : "bg-muted text-foreground/80",
                      )}
                    >
                      <CalendarClock
                        aria-hidden="true"
                        className="size-3.5 shrink-0"
                      />
                      {isReturned ? hw.resubmitDue : hw.due}:{" "}
                      {new Intl.DateTimeFormat(intlTag, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(effectiveDue))}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <CalendarClock
                        aria-hidden="true"
                        className="size-3.5 shrink-0"
                      />
                      {hw.noDueDate}
                    </span>
                  )}
                </div>
              </div>

              {isReturned && homework.reviewNote ? (
                <p className="line-clamp-2 rounded-lg border border-warning/30 bg-background/80 px-2.5 py-1.5 text-xs text-foreground">
                  {homework.reviewNote}
                </p>
              ) : null}

              {/* Prominent CTA */}
              <div className="pt-0.5">
                <Button
                  asChild
                  size="sm"
                  variant="default"
                  className="h-8 w-full rounded-lg text-xs font-semibold shadow-xs"
                >
                  <Link
                    href={`/dashboard/assessments?tab=homework&assignmentId=${homework.assignmentId}`}
                  >
                    <span>{hw.submitNow}</span>
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </article>
          );
        })}
      </CardContent>
    </Card>
  );
}
