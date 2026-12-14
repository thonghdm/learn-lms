"use client";

import { ActionLink, InteractiveRow } from "@/components/ui/interactive";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Layers,
  Play,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CourseCover } from "@/components/courses/course-cover";
import { ErrorState } from "@/components/ui/error-state";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/use-locale";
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
  programsTotal,
  programsLoading = false,
  programsError = false,
  onRetryPrograms,
}: {
  dashboard: LearnerDashboard;
  programs?: LearnerMyProgramItem[];
  programsTotal?: number | null;
  programsLoading?: boolean;
  programsError?: boolean;
  onRetryPrograms?: () => void;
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

  const kindOptions = [
    {
      value: "course" as const,
      label: d.catalog.coursesTab,
      count: dashboard.courseHistory.length,
      icon: <BookOpen aria-hidden="true" className="size-3.5" />,
    },
    {
      value: "program" as const,
      label: d.catalog.programsTab,
      count: typeof programsTotal === "number" ? programsTotal : undefined,
      icon: <Layers aria-hidden="true" className="size-3.5" />,
    },
  ];

  return (
    <div id="course-history" className="scroll-mt-28">
      <Card className="rounded-xl shadow-none">
        <CardHeader className="space-y-3 max-sm:p-4 max-sm:pb-3 sm:space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <CardTitle>{d.courseHistory.title}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {d.courseHistory.description}
              </p>
            </div>
            <ActionLink href="/dashboard/courses">
              {d.courseHistory.goToPage}
            </ActionLink>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <SegmentedControl
              options={kindOptions}
              value={kind}
              onValueChange={switchKind}
              ariaLabel={d.courseHistory.filterByKind}
              size="sm"
              surface="muted"
              className="self-start max-sm:w-full max-sm:[&>button]:flex-1"
            />

            <SegmentedControl
              options={filters}
              value={filter}
              onValueChange={updateFilter}
              ariaLabel={d.courseHistory.filterByStatus}
              size="sm"
              surface="card"
              wrap
              className="max-sm:grid max-sm:grid-cols-2 max-sm:[&>button]:min-w-0 max-sm:[&>button]:whitespace-normal"
            />
          </div>
        </CardHeader>

        <CardContent className="max-sm:px-4 max-sm:pb-4">
          {kind === "course" ? (
            pagedCourses.length === 0 ? (
              <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
                {d.courseHistory.empty}
              </div>
            ) : (
              <div className="divide-y rounded-xl border bg-background/40 lg:max-h-[34rem] lg:overflow-y-auto">
                {pagedCourses.map((course) => (
                  <CourseHistoryRow key={course.courseId} course={course} />
                ))}
              </div>
            )
          ) : programsLoading && programs.length === 0 ? (
            <LoadingRegion label={d.common.loading} className="space-y-3">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </LoadingRegion>
          ) : programsError && programs.length === 0 ? (
            <ErrorState
              title={d.catalog.programsTab}
              message={d.common.loadError}
              onRetry={onRetryPrograms}
              retryLabel={d.common.retry}
            />
          ) : (
            <div className="space-y-3">
              {programsError ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-2.5 text-sm">
                  <span className="text-foreground">{d.common.loadError}</span>
                  {onRetryPrograms ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={onRetryPrograms}
                    >
                      {d.common.retry}
                    </Button>
                  ) : null}
                </div>
              ) : null}
              {pagedPrograms.length === 0 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center">
                  <p className="text-sm text-muted-foreground">
                    {d.programs.empty}
                  </p>
                  <Button asChild variant="outline">
                    <Link href="/courses">
                      {d.programs.exploreCta}
                      <ArrowUpRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  </Button>
                </div>
              ) : (
                <div className="divide-y rounded-xl border bg-background/40 lg:max-h-[34rem] lg:overflow-y-auto">
                  {pagedPrograms.map((program) => (
                    <ProgramHistoryRow key={program.programId} program={program} />
                  ))}
                </div>
              )}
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
    <InteractiveRow>
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
        <CourseCover
          src={course.imageUrl}
          title={course.title}
          alt=""
          className="aspect-[4/3] w-16 shrink-0 rounded-lg border"
          fallbackClassName="min-h-0 [&_svg]:size-5"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <h3 title={course.title} className="line-clamp-2 text-sm font-semibold text-foreground sm:truncate">
              {course.title}
            </h3>
            <Badge
              variant={statusBadge.variant}
              dot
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
            <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
              {course.progress}%
            </span>
          </div>
          <p className="hidden text-xs text-muted-foreground sm:block">
            {d.courseHistory.lessons(
              course.completedLessonCount,
              course.lessonCount,
            )}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 sm:w-36 sm:flex-nowrap sm:justify-end sm:gap-1.5">
        <p className="text-xs text-muted-foreground sm:hidden">
          {d.courseHistory.lessons(
            course.completedLessonCount,
            course.lessonCount,
          )}
        </p>
        <div className="flex items-center gap-1.5">
          {completed && course.hasCertificate === true ? (
            <Button
              asChild
              size="icon"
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
            variant={completed ? "outline" : "default"}
            className="justify-center rounded-lg font-semibold sm:min-w-28"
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
      </div>
    </InteractiveRow>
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

  const secondaryMeta: string[] = [
    d.programs.completedCourses(
      program.completedCourseCount,
      program.courseCount,
    ),
  ];
  if (program.staged) {
    secondaryMeta.push(c.stagedBadge);
  }
  if (program.completion.requiredTotal > 0) {
    secondaryMeta.push(
      c.requiredProgress(
        program.completion.requiredCompleted,
        program.completion.requiredTotal,
      ),
    );
  }
  if (program.completion.electiveRequired > 0) {
    secondaryMeta.push(
      c.electiveProgress(
        program.completion.electiveCompleted,
        program.completion.electiveRequired,
      ),
    );
  }

  return (
    <InteractiveRow>
      <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
        <div className="relative shrink-0 pt-1 pr-1">
          <div
            aria-hidden="true"
            className="absolute top-0 right-0 h-12 w-16 rounded-lg border border-border bg-muted"
          />
          <CourseCover
            src={program.imageUrl}
            title={program.title}
            alt=""
            kind="program"
            className="relative aspect-[4/3] w-16 rounded-lg border"
            fallbackClassName="min-h-0 [&_svg]:size-5"
          />
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="shrink-0">
              <Layers aria-hidden="true" className="size-3" />
              {c.programBadge}
            </Badge>
            <h3 title={program.title} className="line-clamp-2 text-sm font-semibold text-foreground sm:truncate">
              {program.title}
            </h3>
            <Badge
              variant={statusBadge.variant}
              dot
              className="shrink-0 font-semibold"
            >
              {statusBadge.label}
            </Badge>
          </div>

          <div className="flex items-center gap-3">
            <Progress
              value={program.progress}
              aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`}
              className="h-2 flex-1"
            />
            <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-foreground">
              {program.progress}%
            </span>
          </div>

          <p className="hidden text-xs leading-relaxed text-muted-foreground sm:block">
            {secondaryMeta.join(" · ")}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 sm:w-36 sm:justify-end">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground sm:hidden">
          {secondaryMeta.join(" · ")}
        </p>
        <Button
          asChild
          variant={completed ? "outline" : "default"}
          className="shrink-0 justify-center rounded-lg font-semibold sm:min-w-28"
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
    </InteractiveRow>
  );
}
