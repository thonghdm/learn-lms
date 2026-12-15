"use client";

import { LoadingRegion } from "@/components/ui/loading";
import { useMemo, useState } from "react";
import { CheckCircle2, Clock3, FilePenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { CourseHomeworkResponse } from "@/types/course-homework";
import { HomeworkItem } from "./homework/HomeworkItem";
import { canLearnerSubmit } from "./homework/homework-submission-policy";
import { useCourseHomework } from "./homework/useCourseHomework";

export function CourseHomeworkPanel({
  courseId,
  token,
  assignmentId,
  collapsible,
  defaultExpanded,
  initialData,
  onSubmitted,
}: {
  courseId: string;
  token: string;
  assignmentId?: string;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  initialData?: CourseHomeworkResponse;
  onSubmitted?: () => void | Promise<void>;
}) {
  const { t, intlTag } = useLocale();
  const copy = t.courseHomework;
  const [owner, setOwner] = useState({ token, courseId, generation: 0 });
  if (owner.token !== token || owner.courseId !== courseId) {
    setOwner({ token, courseId, generation: owner.generation + 1 });
  }
  const { resource, data } = useCourseHomework(courseId, token, initialData);

  const visibleItems = useMemo(() => {
    if (!data) return [];
    return assignmentId
      ? data.items.filter((item) => item.id === assignmentId)
      : data.items;
  }, [assignmentId, data]);

  const stats = useMemo(() => {
    const total = visibleItems.length;
    const approved = visibleItems.filter(
      (item) => item.submission?.currentStatus === "APPROVED",
    ).length;
    const pending = visibleItems.filter(
      (item) =>
        data &&
        canLearnerSubmit(data.homeworkEnabled, item) &&
        (!item.submission || item.submission.currentStatus === "RETURNED"),
    ).length;
    return { total, approved, pending };
  }, [data, visibleItems]);

  if (resource.error) {
    return (
      <Card className={cn("rounded-xl", !assignmentId && "mt-8")}>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-6">
          <p className="text-sm text-destructive">{copy.loadError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={resource.reload}
          >
            {copy.retry}
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!data) {
    return (
      <LoadingRegion
        label={t.common.loading.section}
        className={cn("space-y-3", !assignmentId && "mt-8")}
      >
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </LoadingRegion>
    );
  }
  if (visibleItems.length === 0) {
    return null;
  }

  const isCollapsible =
    collapsible ?? (!assignmentId && visibleItems.length > 0);

  return (
    <section
      className={assignmentId ? "space-y-4" : "mt-10 space-y-5 border-t pt-8"}
      aria-labelledby={assignmentId ? undefined : "course-homework-heading"}
    >
      {!assignmentId ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <FilePenLine aria-hidden="true" className="size-5" />
            </span>
            <div>
              <h2
                id="course-homework-heading"
                className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl"
              >
                {copy.title}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {copy.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
            <span className="inline-flex items-center rounded-lg border bg-card px-2.5 py-1 text-foreground tabular-nums">
              {copy.summaryTotal(stats.total)}
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-success-soft px-2.5 py-1 text-success tabular-nums">
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
              {copy.summaryDone(stats.approved)}
            </span>
            {stats.pending > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-warning-soft px-2.5 py-1 text-warning tabular-nums">
                <Clock3 aria-hidden="true" className="size-3.5" />
                {copy.summaryPending(stats.pending)}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {!data.homeworkEnabled ? (
        <div className="rounded-xl border border-warning/30 bg-warning-soft/40 px-4 py-3 text-sm text-warning">
          {copy.disabled}
        </div>
      ) : null}

      <div className="space-y-4">
        {visibleItems.map((assignment) => {
          const itemDefaultExpanded =
            defaultExpanded !== undefined ? defaultExpanded : !isCollapsible;

          return (
            <HomeworkItem
              key={`${owner.generation}-${assignment.id}-${assignment.submission?.currentAttemptNumber ?? 0}`}
              courseId={courseId}
              homeworkEnabled={data.homeworkEnabled}
              assignment={assignment}
              token={token}
              intlTag={intlTag}
              defaultExpanded={itemDefaultExpanded}
              collapsible={isCollapsible}
              onSubmitted={async () => {
                if (initialData === undefined) resource.reload();
                await onSubmitted?.();
              }}
            />
          );
        })}
      </div>
    </section>
  );
}
