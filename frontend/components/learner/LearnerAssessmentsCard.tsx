"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  AssessmentStatus,
  LearnerDashboard,
} from "@/types/learner-dashboard";
import { LearnerPagination } from "./LearnerPagination";

export function LearnerAssessmentsCard({
  dashboard,
  compact = false,
}: {
  dashboard: LearnerDashboard;
  compact?: boolean;
}) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const [page, setPage] = useState(1);
  const pageSize = compact ? 4 : 6;
  const totalPages = Math.max(
    1,
    Math.ceil(dashboard.assessments.length / pageSize),
  );
  const currentPage = Math.min(page, totalPages);
  const assessments = dashboard.assessments.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <Card id="assessments" className="scroll-mt-28 rounded-2xl shadow-xs">
      <CardHeader className="space-y-1.5 pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base font-bold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
              <ClipboardCheck aria-hidden="true" className="size-4" />
            </span>
            <span>{d.assessments.tabLabel}</span>
            {dashboard.assessments.length > 0 ? (
              <Badge
                variant="secondary"
                className="h-5 px-2 text-[11px] tabular-nums"
              >
                {dashboard.assessments.length}
              </Badge>
            ) : null}
          </CardTitle>
          <Link
            href="/dashboard/assessments"
            className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            {d.assessments.goToPage}
            <ArrowRight aria-hidden="true" className="size-3.5" />
          </Link>
        </div>
        {!compact ? (
          <p className="text-sm leading-6 text-muted-foreground">
            {d.assessments.description}
          </p>
        ) : null}
      </CardHeader>

      <CardContent>
        {assessments.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {d.assessments.empty}
          </p>
        ) : (
          <div className="max-h-[30rem] space-y-3 overflow-y-auto pr-1">
            {assessments.map((assessment) => (
              <AssessmentRow
                key={assessment.id}
                assessment={assessment}
                intlTag={intlTag}
              />
            ))}
          </div>
        )}
        <LearnerPagination
          page={currentPage}
          totalPages={totalPages}
          onPageChange={setPage}
          ariaLabel={d.assessments.pagination}
        />
      </CardContent>
    </Card>
  );
}

function AssessmentRow({
  assessment,
  intlTag,
}: {
  assessment: LearnerDashboard["assessments"][number];
  intlTag: string;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;
  const hw = d.homework;

  const isScheduled = assessment.status === "SCHEDULED";
  const isOverdue = Boolean(
    assessment.overdue && assessment.status !== "PASSED",
  );
  const locked = isScheduled || isOverdue;
  const status = isOverdue
    ? { label: a.overdue, variant: "destructive" as const }
    : statusCopy(assessment.status, a);

  const placementLabel =
    assessment.placement === "SESSION"
      ? t.assessments.placements.SESSION
      : assessment.placement === "PRE_COURSE"
      ? a.placementPreCourse
      : assessment.placement === "CHAPTER"
        ? a.placementChapter
        : assessment.placement === "POST_COURSE"
          ? a.placementPostCourse
          : a.placementStandalone;

  return (
    <article
      className={cn(
        "space-y-2.5 rounded-xl border border-l-[3px] p-3.5 transition-colors",
        assessment.status === "PASSED"
          ? "border-l-success bg-card hover:bg-muted/35"
          : isOverdue || assessment.status === "FAILED"
            ? "border-l-destructive bg-destructive-soft/15 hover:bg-destructive-soft/25"
            : isScheduled
              ? "border-l-muted-foreground/40 bg-muted/25"
              : "border-l-primary bg-card hover:bg-muted/35",
      )}
    >
      {/* Badges + Title */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={status.variant}
            className="h-5 px-2 text-[10px] font-semibold"
          >
            {status.label}
          </Badge>
          <span className="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-primary">
            {placementLabel}
          </span>
          {assessment.allowRetake === false &&
          (assessment.attemptCount ?? 0) > 0 &&
          assessment.status !== "PASSED" ? (
            <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
              {a.noRetake}
            </Badge>
          ) : null}
        </div>
        <h3 className="text-sm font-semibold leading-snug text-foreground">
          {assessment.title}
        </h3>
      </div>

      {/* Course + Chapter + Open/Due Time */}
      <div className="space-y-1.5 text-xs">
        {assessment.courseTitle ? (
          <p className="flex items-center gap-1.5 font-medium text-foreground/85">
            <BookOpen
              aria-hidden="true"
              className="size-3.5 shrink-0 text-primary"
            />
            <span className="truncate">{assessment.courseTitle}</span>
          </p>
        ) : null}
        {assessment.chapterTitle ? (
          <p className="flex items-center gap-1.5 text-muted-foreground">
            <Layers aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="truncate">
              {hw.chapterLabel(
                assessment.chapterOrder ?? null,
                assessment.chapterTitle,
              )}
            </span>
          </p>
        ) : null}

        {/* Key metrics chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
          {typeof assessment.questionCount === "number" ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
              {a.questionsCount(assessment.questionCount)}
            </span>
          ) : null}
          {assessment.timeLimitMinutes ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
              {a.timeLimit(assessment.timeLimitMinutes)}
            </span>
          ) : null}
          {assessment.graded ? (
            <span className="rounded bg-muted px-1.5 py-0.5 font-medium text-foreground/80">
              {a.passScore(assessment.passScore, assessment.totalPoints)}
            </span>
          ) : null}
          {assessment.bestScore !== null ? (
            <span className="rounded bg-success-soft/70 px-1.5 py-0.5 font-semibold text-success">
              {a.score(assessment.bestScore)}
            </span>
          ) : null}
          {(assessment.attemptCount ?? 0) > 0 ? (
            <span>· {a.attemptsCount(assessment.attemptCount!)}</span>
          ) : null}
        </div>

        {/* Open time or Due date */}
        <div className="pt-0.5">
          {isScheduled && assessment.availableFrom ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">
              <Clock3 aria-hidden="true" className="size-3.5 shrink-0" />
              {a.available}:{" "}
              {new Intl.DateTimeFormat(intlTag, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(assessment.availableFrom))}
            </span>
          ) : assessment.dueAt ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                isOverdue
                  ? "bg-destructive-soft text-destructive"
                  : "bg-muted text-foreground/80",
              )}
            >
              <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
              {a.due}:{" "}
              {new Intl.DateTimeFormat(intlTag, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(new Date(assessment.dueAt))}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
              {a.noDueDate}
            </span>
          )}
        </div>
      </div>

      {/* Prominent Action Button */}
      <div className="pt-0.5">
        {locked ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled
            className="h-8 w-full rounded-lg text-xs"
          >
            <Lock aria-hidden="true" className="size-3.5" />
            <span>{isScheduled ? a.lockedScheduled : a.lockedOverdue}</span>
          </Button>
        ) : (
          <Button
            asChild
            size="sm"
            variant={assessment.status === "PASSED" ? "outline" : "default"}
            className="h-8 w-full rounded-lg text-xs font-semibold shadow-xs"
          >
            <Link href={`/dashboard/assessments/${assessment.id}`}>
              <span>{a.openCourse}</span>
              <ArrowUpRight aria-hidden="true" className="size-3.5" />
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}

function statusCopy(
  status: AssessmentStatus,
  a: ReturnType<typeof useLocale>["t"]["learningCenter"]["assessments"],
) {
  if (status === "PASSED")
    return { label: a.passed, variant: "success" as const };
  if (status === "FAILED")
    return { label: a.failed, variant: "destructive" as const };
  if (status === "SCHEDULED")
    return { label: a.scheduled, variant: "secondary" as const };
  if (status === "IN_PROGRESS")
    return { label: a.inProgress, variant: "warning" as const };
  return { label: a.notStarted, variant: "info" as const };
}
