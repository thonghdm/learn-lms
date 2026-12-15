"use client";

import { ActionLink } from "@/components/ui/interactive";
import { useState } from "react";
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
    <Card id="assessments" className="scroll-mt-28 rounded-xl shadow-none">
      <CardHeader className="space-y-1.5 pb-3 max-sm:px-4 max-sm:pt-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-muted text-muted-foreground">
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
          <ActionLink href="/dashboard/assessments">
            {d.assessments.goToPage}
          </ActionLink>
        </div>
        {!compact ? (
          <p className="text-sm leading-6 text-muted-foreground">
            {d.assessments.description}
          </p>
        ) : null}
      </CardHeader>

      <CardContent className="max-sm:px-4 max-sm:pb-4">
        {assessments.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {d.assessments.empty}
          </p>
        ) : (
          <div className="space-y-3 lg:max-h-[30rem] lg:overflow-y-auto lg:pr-1">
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
  const locked = isScheduled || (!assessment.attemptCount && (isOverdue || assessment.canTake === false));
  const lockLabel = isScheduled ? a.lockedScheduled : isOverdue ? a.lockedOverdue :
    assessment.remainingAttempts === 0 ? a.noRetake : a.lockedPrerequisite;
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
        "space-y-2.5 rounded-xl border p-3.5",
        !locked && "interactive-row",
        assessment.status === "PASSED"
          ? "border-success/45 bg-card"
          : isOverdue || assessment.status === "FAILED"
            ? "border-destructive/55 bg-card"
            : isScheduled
              ? "border-border bg-muted/40"
              : "border-border bg-card",
      )}
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant={status.variant}
            dot
            className="h-5 px-2 text-[11px] font-semibold"
          >
            {status.label}
          </Badge>
          {assessment.status !== "PASSED" &&
          (assessment.remainingAttempts !== undefined
            ? assessment.remainingAttempts === 0
            : assessment.allowRetake === false &&
              (assessment.attemptCount ?? 0) > 0) ? (
            <Badge variant="outline" className="h-5 px-2 text-[11px]">
              {a.noRetake}
            </Badge>
          ) : null}
          <span className="text-[11px] font-medium text-muted-foreground">
            {placementLabel}
          </span>
        </div>
        <h3 className="text-sm font-semibold leading-snug text-foreground">
          {assessment.title}
        </h3>
      </div>

      <div className="space-y-1.5 text-xs">
        {assessment.courseTitle ? (
          <p className="flex items-center gap-1.5 font-medium text-foreground/85">
            <BookOpen
              aria-hidden="true"
              className="size-3.5 shrink-0 text-muted-foreground"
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

      <div className="flex pt-1 sm:justify-end lg:block">
        {locked ? (
          <Button
            type="button"
            variant="outline"
            disabled
            className="w-full rounded-lg text-xs sm:w-auto lg:w-full"
          >
            <Lock aria-hidden="true" className="size-3.5" />
            <span>{lockLabel}</span>
          </Button>
        ) : (
          <Button
            asChild
            variant={assessment.status === "PASSED" ? "outline" : "default"}
            className="w-full justify-between rounded-lg text-xs font-semibold sm:w-auto sm:justify-center lg:w-full"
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
