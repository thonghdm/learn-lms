"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Building2,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Play,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { CourseCover } from "@/components/courses/course-cover";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import type {
  LearnerDashboard,
  MandatoryCourseItem,
} from "@/types/learner-dashboard";
import { LearnerPagination } from "./LearnerPagination";

type Mode = "group" | "due";
type MandatoryGroup = LearnerDashboard["mandatoryGroups"][number];

export function MandatoryCoursesCard({
  dashboard,
}: {
  dashboard: LearnerDashboard;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.learningCenter;
  const [mode, setMode] = useState<Mode>("group");
  const [duePage, setDuePage] = useState(1);
  const duePageSize = 6;
  const dueTotalPages = Math.max(
    1,
    Math.ceil(dashboard.mandatoryByDue.length / duePageSize),
  );
  const currentDuePage = Math.min(duePage, dueTotalPages);
  const visibleDue = dashboard.mandatoryByDue.slice(
    (currentDuePage - 1) * duePageSize,
    currentDuePage * duePageSize,
  );

  const setModeAndReset = (next: Mode) => {
    setMode(next);
    setDuePage(1);
  };

  const hasCourses =
    mode === "due"
      ? dashboard.mandatoryByDue.length > 0
      : dashboard.mandatoryGroups.length > 0;

  const modeOptions = [
    { value: "group" as const, label: d.mandatory.byGroup },
    { value: "due" as const, label: d.mandatory.byDue },
  ];

  return (
    <Card id="mandatory-courses" className="scroll-mt-28 rounded-xl shadow-none">
      <CardHeader className="gap-3 max-sm:p-4 max-sm:pb-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
        <div className="space-y-1">
          <CardTitle>{d.mandatory.title}</CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">
            {d.mandatory.description}
          </p>
        </div>
        <SegmentedControl
          options={modeOptions}
          value={mode}
          onValueChange={setModeAndReset}
          ariaLabel={d.mandatory.viewMode}
          size="sm"
          surface="muted"
          className="shrink-0 self-start max-sm:w-full max-sm:[&>button]:flex-1"
        />
      </CardHeader>
      <CardContent className="max-sm:px-4 max-sm:pb-4">
        {!hasCourses ? (
          <EmptyMandatory />
        ) : mode === "group" ? (
          <div className="space-y-3 lg:max-h-[30rem] lg:overflow-y-auto lg:pr-1">
            {dashboard.mandatoryGroups.map((group, index) => (
              <MandatoryGroupAccordion
                key={group.key}
                group={group}
                defaultOpen={
                  index === 0 || dashboard.mandatoryGroups.length === 1
                }
                locale={locale}
                intlTag={intlTag}
              />
            ))}
          </div>
        ) : (
          <>
            <div className="divide-y rounded-xl border bg-background/40 lg:max-h-[30rem] lg:overflow-y-auto lg:pr-1">
              {visibleDue.map((course) => (
                <MandatoryCourseRow
                  key={course.courseId}
                  course={course}
                  intlTag={intlTag}
                />
              ))}
            </div>
            <LearnerPagination
              page={currentDuePage}
              totalPages={dueTotalPages}
              onPageChange={setDuePage}
              ariaLabel={d.mandatory.pagination}
            />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function MandatoryGroupAccordion({
  group,
  defaultOpen,
  locale,
  intlTag,
}: {
  group: MandatoryGroup;
  defaultOpen: boolean;
  locale: "vi" | "zh-TW" | "en";
  intlTag: string;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(group.courses.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visible = group.courses.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const rawLabel = resolveMultiLang(group.labelI18n, locale);
  const title =
    group.sourceType === "DIRECT"
      ? d.mandatory.directGroup
      : group.sourceType === "ROLE"
        ? rawLabel
          ? d.mandatory.roleGroup(rawLabel)
          : d.mandatory.directGroup
        : rawLabel
          ? d.mandatory.orgUnitGroup(rawLabel)
          : d.mandatory.directGroup;

  const GroupIcon =
    group.sourceType === "ROLE"
      ? ShieldCheck
      : group.sourceType === "ORG_UNIT"
        ? Building2
        : UserCheck;
  const pct =
    group.totalCount > 0
      ? Math.round((group.completedCount / group.totalCount) * 100)
      : 0;

  return (
    <details
      open={defaultOpen}
      className="group rounded-xl border bg-background/40"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-3 text-sm font-semibold marker:hidden sm:gap-3 sm:px-4 sm:py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <GroupIcon aria-hidden="true" className="size-4" />
          </span>
          <span title={title} className="truncate">{title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="hidden items-center gap-2 sm:flex">
            <Progress
              value={pct}
              aria-label={`${title} ${d.common.progressLabel(pct)}`}
              className="h-1.5 w-20"
            />
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {d.mandatory.completedSummary(
                group.completedCount,
                group.totalCount,
              )}
            </span>
          </div>
          <span className="text-xs font-medium tabular-nums text-muted-foreground sm:hidden">
            {group.completedCount}/{group.totalCount}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
          />
        </div>
      </summary>
      <div className="divide-y border-t">
        {visible.map((course) => (
          <MandatoryCourseRow
            key={course.courseId}
            course={course}
            intlTag={intlTag}
          />
        ))}
      </div>
      {totalPages > 1 ? (
        <div className="px-4 pb-3">
          <LearnerPagination
            page={currentPage}
            totalPages={totalPages}
            onPageChange={setPage}
            ariaLabel={d.mandatory.pagination}
          />
        </div>
      ) : null}
    </details>
  );
}

function MandatoryCourseRow({
  course,
  intlTag,
}: {
  course: MandatoryCourseItem;
  intlTag: string;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const href = course.nextLessonId
    ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
    : `/courses/${course.courseId}`;
  const dueLabel = course.overdue
    ? d.mandatory.overdue
    : course.dueSoon
      ? d.mandatory.dueSoon
      : course.dueAt
        ? `${d.mandatory.due}: ${new Intl.DateTimeFormat(intlTag, { dateStyle: "medium" }).format(new Date(course.dueAt))}`
        : d.mandatory.noDueDate;
  const statusBadge = course.overdue
    ? { label: d.mandatory.overdue, variant: "destructive" as const }
    : course.status === "COMPLETED"
      ? { label: d.common.statusCompleted, variant: "success" as const }
      : course.status === "IN_PROGRESS"
        ? { label: d.common.statusInProgress, variant: "info" as const }
        : { label: d.common.statusNotStarted, variant: "secondary" as const };
  return (
    <div className="interactive-row flex flex-col gap-3 px-3.5 py-3.5 sm:grid sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:items-center sm:px-4 sm:py-4">
      <div className="flex min-w-0 items-start gap-3 sm:contents">
        <CourseCover
          src={course.imageUrl}
          title={course.title}
          alt=""
          className="aspect-[4/3] w-16 shrink-0 rounded-lg border sm:aspect-square"
          fallbackClassName="min-h-0 [&_svg]:size-5"
        />
        <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <p title={course.title} className="line-clamp-2 font-semibold text-foreground sm:truncate">
              {course.title}
            </p>
            <Badge variant={statusBadge.variant} dot className="font-semibold">
              {statusBadge.label}
            </Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                course.overdue
                  ? "bg-destructive-soft text-destructive"
                  : course.dueSoon
                    ? "bg-warning-soft text-warning"
                    : "bg-muted text-muted-foreground",
              )}
            >
              <CalendarClock aria-hidden="true" className="size-3.5" />
              {dueLabel}
            </span>
            <span className="inline-flex items-center rounded-md bg-muted/60 px-2 py-0.5 font-medium text-muted-foreground">
              {d.mandatory.completedSummary(
                course.completedLessonCount,
                course.lessonCount,
              )}
            </span>
          </div>
          <Progress
            value={course.progress}
            aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`}
            className="h-2"
          />
        </div>
      </div>
      <div className="flex sm:block">
        <Button
          asChild
          variant={course.status === "COMPLETED" ? "outline" : "default"}
          className="w-full justify-between rounded-lg font-semibold sm:w-auto sm:justify-center"
        >
          <Link href={href}>
            {course.status === "COMPLETED" ? (
              <CircleCheck aria-hidden="true" />
            ) : (
              <Play aria-hidden="true" />
            )}
            <span>
              {course.status === "COMPLETED"
                ? d.courseHistory.review
                : d.mandatory.openCourse}
            </span>
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </div>
  );
}

function EmptyMandatory() {
  const { t } = useLocale();
  return (
    <div className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
      {t.learningCenter.mandatory.empty}
    </div>
  );
}
