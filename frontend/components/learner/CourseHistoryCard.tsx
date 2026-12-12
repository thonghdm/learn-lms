"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  Layers,
  ListOrdered,
  Play,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CourseCover } from "@/components/courses/course-cover";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerDashboard,
  LearnerDashboardStatus,
  LearnerMyProgramItem,
} from "@/types/learner-dashboard";
import { LearnerPagination } from "./LearnerPagination";

type KindTab = "course" | "program";
type Filter = "ALL" | LearnerDashboardStatus;

export function CourseHistoryCard({
  dashboard,
  programs = [],
}: {
  dashboard: LearnerDashboard;
  programs?: LearnerMyProgramItem[];
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const [kind, setKind] = useState<KindTab>("course");
  const [filter, setFilter] = useState<Filter>("ALL");
  const [page, setPage] = useState(1);

  const activeItems = kind === "course" ? dashboard.courseHistory : programs;

  const counts = useMemo(
    () => ({
      ALL: activeItems.length,
      IN_PROGRESS: activeItems.filter((item) => item.status === "IN_PROGRESS")
        .length,
      COMPLETED: activeItems.filter((item) => item.status === "COMPLETED")
        .length,
      NOT_STARTED: activeItems.filter((item) => item.status === "NOT_STARTED")
        .length,
    }),
    [activeItems],
  );

  const filteredCourses = useMemo(
    () =>
      filter === "ALL"
        ? dashboard.courseHistory
        : dashboard.courseHistory.filter((course) => course.status === filter),
    [dashboard.courseHistory, filter],
  );

  const filteredPrograms = useMemo(
    () =>
      filter === "ALL"
        ? programs
        : programs.filter((program) => program.status === filter),
    [programs, filter],
  );

  const totalItems =
    kind === "course" ? filteredCourses.length : filteredPrograms.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / 5));
  const currentPage = Math.min(page, totalPages);

  const pagedCourses = filteredCourses.slice(
    (currentPage - 1) * 5,
    currentPage * 5,
  );
  const pagedPrograms = filteredPrograms.slice(
    (currentPage - 1) * 5,
    currentPage * 5,
  );

  const filters: { value: Filter; label: string; count: number }[] = [
    { value: "ALL", label: d.courseHistory.all, count: counts.ALL },
    {
      value: "IN_PROGRESS",
      label: d.courseHistory.inProgress,
      count: counts.IN_PROGRESS,
    },
    {
      value: "COMPLETED",
      label: d.courseHistory.completed,
      count: counts.COMPLETED,
    },
    {
      value: "NOT_STARTED",
      label: d.courseHistory.notStarted,
      count: counts.NOT_STARTED,
    },
  ];

  const switchKind = (next: KindTab) => {
    setKind(next);
    setFilter("ALL");
    setPage(1);
  };

  const updateFilter = (next: Filter) => {
    setFilter(next);
    setPage(1);
  };

  return (
    <div id="course-history" className="scroll-mt-28">
      <Card className="rounded-2xl shadow-xs">
        <CardHeader className="space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <CardTitle>{d.courseHistory.title}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {d.courseHistory.description}
              </p>
            </div>
            <Link
              href="/dashboard/courses"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              {d.courseHistory.goToPage}
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>

          {/* Primary Kind Switcher (Khóa học | Lộ trình) + Status Filters */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="inline-flex w-fit rounded-xl border bg-muted/40 p-1">
              <button
                type="button"
                aria-pressed={kind === "course"}
                onClick={() => switchKind("course")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
                  kind === "course"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <BookOpen aria-hidden="true" className="size-3.5" />
                <span>{d.catalog.coursesTab}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                    kind === "course"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-background text-muted-foreground",
                  )}
                >
                  {dashboard.courseHistory.length}
                </span>
              </button>

              <button
                type="button"
                aria-pressed={kind === "program"}
                onClick={() => switchKind("program")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
                  kind === "program"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Layers aria-hidden="true" className="size-3.5" />
                <span>{d.catalog.programsTab}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                    kind === "program"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-background text-muted-foreground",
                  )}
                >
                  {programs.length}
                </span>
              </button>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={d.courseHistory.title}
            >
              {filters.map(({ value, label, count }) => {
                const active = filter === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFilter(value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border/80 bg-card text-muted-foreground hover:border-primary/40 hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span>{label}</span>
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                        active
                          ? "bg-primary-foreground/20 text-primary-foreground"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {kind === "course" ? (
            pagedCourses.length === 0 ? (
              <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
                {d.courseHistory.empty}
              </div>
            ) : (
              <div className="max-h-[34rem] divide-y overflow-y-auto rounded-xl border bg-background/40">
                {pagedCourses.map((course) => (
                  <CourseHistoryRow key={course.courseId} course={course} />
                ))}
              </div>
            )
          ) : pagedPrograms.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center">
              <p className="text-sm text-muted-foreground">
                {d.programs.empty}
              </p>
              <Button asChild size="sm" variant="outline">
                <Link href="/courses">
                  {d.programs.exploreCta}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </Link>
              </Button>
            </div>
          ) : (
            <div className="max-h-[34rem] divide-y overflow-y-auto rounded-xl border bg-background/40">
              {pagedPrograms.map((program) => (
                <ProgramHistoryRow key={program.programId} program={program} />
              ))}
            </div>
          )}

          <LearnerPagination
            page={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            ariaLabel={d.courseHistory.pagination}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function CourseHistoryRow({
  course,
}: {
  course: LearnerDashboard["courseHistory"][number];
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const completed = course.status === "COMPLETED";
  const href =
    course.nextLessonId && !completed
      ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
      : `/courses/${course.courseId}`;
  const statusBadge =
    course.status === "COMPLETED"
      ? { label: d.common.statusCompleted, variant: "success" as const }
      : course.status === "IN_PROGRESS"
        ? { label: d.common.statusInProgress, variant: "info" as const }
        : { label: d.common.statusNotStarted, variant: "secondary" as const };

  return (
    <article data-learner-row className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center">
      <CourseCover
        src={course.imageUrl}
        title={course.title}
        alt=""
        className="aspect-[4/3] w-16 shrink-0 rounded-lg border"
      />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {course.title}
          </h3>
          <Badge
            variant={statusBadge.variant}
            className="shrink-0 font-semibold"
          >
            {statusBadge.label}
          </Badge>
        </div>
        <div className="flex items-center gap-3">
          <Progress
            value={course.progress}
            aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`}
            className="h-2 flex-1"
          />
          <span className="w-10 shrink-0 text-right text-xs font-bold tabular-nums text-foreground">
            {course.progress}%
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {d.courseHistory.lessons(
            course.completedLessonCount,
            course.lessonCount,
          )}
        </p>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1.5 sm:w-36">
        {completed ? (
          <Button
            asChild
            size="icon-sm"
            variant="outline"
            title={d.courseHistory.certificate}
          >
            <Link
              href={`/courses/${course.courseId}/certificate`}
              aria-label={`${d.courseHistory.certificate}: ${course.title}`}
            >
              <Award aria-hidden="true" className="size-4 text-success" />
            </Link>
          </Button>
        ) : null}
        <Button
          asChild
          size="sm"
          variant={completed ? "outline" : "default"}
          className="min-w-28 justify-center rounded-lg font-semibold shadow-xs"
        >
          <Link href={href}>
            {completed ? (
              <RotateCcw aria-hidden="true" className="size-3.5" />
            ) : (
              <Play aria-hidden="true" className="size-3.5" />
            )}
            <span>
              {completed
                ? d.courseHistory.review
                : course.progress
                  ? d.courseHistory.continue
                  : d.courseHistory.start}
            </span>
          </Link>
        </Button>
      </div>
    </article>
  );
}

function ProgramHistoryRow({ program }: { program: LearnerMyProgramItem }) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;
  const completed = program.status === "COMPLETED";
  const statusBadge =
    program.status === "COMPLETED"
      ? { label: d.common.statusCompleted, variant: "success" as const }
      : program.status === "IN_PROGRESS"
        ? { label: d.common.statusInProgress, variant: "info" as const }
        : { label: d.common.statusNotStarted, variant: "secondary" as const };

  return (
    <article data-learner-row className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40 sm:flex-row sm:items-center">
      {/* Stacked thumbnail to visually distinguish a program */}
      <div className="relative shrink-0 pt-1 pr-1">
        <div
          aria-hidden="true"
          className="absolute top-0 right-0 h-12 w-16 rounded-lg border border-primary/25 bg-accent/80"
        />
        <CourseCover
          src={program.imageUrl}
          title={program.title}
          alt=""
          className="relative aspect-[4/3] w-16 rounded-lg border shadow-2xs"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
            <Layers aria-hidden="true" className="size-3" />
            {c.programBadge}
          </span>
          <h3 className="truncate text-sm font-semibold text-foreground">
            {program.title}
          </h3>
          <Badge
            variant={statusBadge.variant}
            className="shrink-0 font-semibold"
          >
            {statusBadge.label}
          </Badge>
          {program.staged ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 text-[10px] font-semibold text-warning">
              <ListOrdered aria-hidden="true" className="size-3" />
              {c.stagedBadge}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          <Progress
            value={program.progress}
            aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`}
            className="h-2 flex-1"
          />
          <span className="w-10 shrink-0 text-right text-xs font-bold tabular-nums text-primary">
            {program.progress}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 font-medium text-foreground/80">
            {d.programs.completedCourses(
              program.completedCourseCount,
              program.courseCount,
            )}
          </span>
          {program.completion.requiredTotal > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-success-soft/70 px-2 py-0.5 font-medium text-success">
              <CheckCircle2 aria-hidden="true" className="size-3" />
              {c.requiredProgress(
                program.completion.requiredCompleted,
                program.completion.requiredTotal,
              )}
            </span>
          ) : null}
          {program.completion.electiveRequired > 0 ? (
            <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-medium text-primary">
              {c.electiveProgress(
                program.completion.electiveCompleted,
                program.completion.electiveRequired,
              )}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-end sm:w-36">
        <Button
          asChild
          size="sm"
          variant={completed ? "outline" : "default"}
          className="min-w-28 justify-center rounded-lg font-semibold shadow-xs"
        >
          <Link href={`/programs/${program.programId}`}>
            {completed ? (
              <>
                <span>{c.viewProgram}</span>
                <ArrowUpRight aria-hidden="true" className="size-3.5" />
              </>
            ) : (
              <>
                <Play aria-hidden="true" className="size-3.5" />
                <span>
                  {program.progress
                    ? d.courseHistory.continue
                    : d.courseHistory.start}
                </span>
              </>
            )}
          </Link>
        </Button>
      </div>
    </article>
  );
}
