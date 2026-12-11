"use client";

import { useMemo, useState } from "react";
import { BookOpen, Layers, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type {
  AdminHomeworkAssignment,
  AdminHomeworkGraderOption,
} from "@/types/course-homework";
import { AssignmentEditorBody } from "./AssignmentEditorBody";

export function HomeworkSettingsStudio({
  course,
  onSaved,
  onDirtyChange,
  onInspectSubmissions,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onInspectSubmissions: (assignmentId: string) => void;
}) {
  const { t, intlTag } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const [selectedId, setSelectedId] = useState<string | "NEW">("");
  const [nowTs] = useState(() => Date.now());

  const assignmentsResource = useAdminResource<{
    items: AdminHomeworkAssignment[];
  }>(`/admin/courses/${course.id}/homework/assignments`);
  const gradersResource = useAdminResource<{
    items: AdminHomeworkGraderOption[];
  }>(`/admin/courses/${course.id}/homework/grader-options`);

  const assignments = useMemo(
    () => assignmentsResource.data?.items ?? [],
    [assignmentsResource.data],
  );

  const lessonOrderById = useMemo(
    () => new Map(course.lessons.map((lesson, idx) => [lesson.id, idx + 1])),
    [course.lessons],
  );

  const activeAssignment = useMemo(() => {
    if (selectedId === "NEW") return null;
    if (selectedId) {
      const found = assignments.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return assignments[0] ?? null;
  }, [assignments, selectedId]);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <aside className="rounded-xl border bg-card lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6">
        <div className="space-y-3 border-b p-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{hw.schedule.listHeading}</h2>
            <Badge variant="secondary">{assignments.length}</Badge>
          </div>

          <Button
            type="button"
            size="sm"
            variant={selectedId === "NEW" ? "secondary" : "default"}
            className="w-full"
            onClick={() => setSelectedId("NEW")}
          >
            <Plus aria-hidden="true" className="size-4" />
            {hw.multi.addAssignment}
          </Button>
        </div>

        <EnterpriseState
          loading={assignmentsResource.loading && !assignmentsResource.data}
          error={assignmentsResource.error}
          retry={assignmentsResource.reload}
        >
          <div className="max-h-[560px] divide-y overflow-y-auto overscroll-contain">
            {assignments.map((item) => {
              const isSelected =
                selectedId !== "NEW" && activeAssignment?.id === item.id;
              const isDefault = item.assignmentKey === "legacy-default";
              const title =
                item.title.trim() ||
                (isDefault ? hw.multi.defaultLabel : item.title);
              const lessonNum = item.lessonId
                ? lessonOrderById.get(item.lessonId)
                : undefined;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`flex w-full items-start gap-2.5 px-3.5 py-3 text-left transition-colors ${
                    isSelected ? "bg-primary/10" : "hover:bg-muted/40"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {item.lesson ? (
                      <Layers className="size-3.5" />
                    ) : (
                      <BookOpen className="size-3.5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 space-y-1">
                    <span
                      className={`block truncate text-sm font-medium ${
                        isSelected ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {title}
                    </span>
                    <span className="flex flex-wrap items-center gap-1">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          item.lesson
                            ? "border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                            : "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {item.session
                          ? t.offlineCourseAdmin.sessionLabel(
                              item.session.title,
                            )
                          : item.lesson
                            ? lessonNum
                              ? hw.multi.chapterOption(
                                  lessonNum,
                                  item.lesson.title,
                                )
                              : item.lesson.title
                            : hw.multi.courseWide}
                      </Badge>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{t.courses.status[item.status]}</span>
                      {item.status === "PUBLISHED" &&
                      item.availableFrom &&
                      new Date(item.availableFrom).getTime() > nowTs ? (
                        <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:text-indigo-300">
                          {hw.schedule.badge(
                            new Intl.DateTimeFormat(intlTag, {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(item.availableFrom)),
                          )}
                        </span>
                      ) : null}
                      {item.requiredForCompletion ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-300">
                            {hw.summary.required}
                          </span>
                        </>
                      ) : null}
                      {item.submissionCount > 0 ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-primary">
                            {item.submissionCount}
                          </span>
                        </>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </EnterpriseState>
      </aside>

      <div className="min-w-0 lg:col-span-8 xl:col-span-9">
        <EnterpriseState
          loading={assignmentsResource.loading && !assignmentsResource.data}
          error={assignmentsResource.error}
          retry={assignmentsResource.reload}
        >
          {selectedId === "NEW" || activeAssignment ? (
            <AssignmentEditorBody
              key={
                selectedId === "NEW"
                  ? "new-assignment"
                  : `${activeAssignment!.id}-${activeAssignment!.updatedAt}`
              }
              course={course}
              assignment={selectedId === "NEW" ? null : activeAssignment}
              graders={gradersResource.data?.items ?? []}
              gradersLoading={gradersResource.loading}
              gradersError={gradersResource.error}
              onReloadGraders={gradersResource.reload}
              onSaved={(savedId) => {
                if (savedId) setSelectedId(savedId);
                assignmentsResource.reload();
                onSaved();
              }}
              onArchived={() => {
                setSelectedId("");
                assignmentsResource.reload();
                onSaved();
              }}
              onCancelCreate={() => setSelectedId("")}
              onInspectSubmissions={onInspectSubmissions}
              onDirtyChange={onDirtyChange}
            />
          ) : null}
        </EnterpriseState>
      </div>
    </div>
  );
}
