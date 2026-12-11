"use client";

import {
  Fragment,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  ArrowUpDown,
  Award,
  Copy,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { enterpriseError } from "@/lib/admin-enterprise";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { CourseStatusBadge } from "./CourseStatusBadge";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useBuilderMutation, useListPage } from "@/hooks/useCourseBuilder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  LearningProgram,
  ProgramListResponse,
} from "@/types/admin-course-builder";
import { ProgramForm } from "./ProgramForm";
import { ProgramLearnerOrderModal } from "./ProgramLearnerOrderModal";
import { CourseCover } from "@/components/courses/course-cover";
import { ExpandToggleButton } from "@/components/ui/expand-toggle";

const COURSE_ORDER_LIMIT = 12;

const ENROLLMENT_BADGE_STYLES: Record<string, string> = {
  PUBLIC: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  ASSIGNED_ONLY: "border-border bg-muted/60 text-muted-foreground",
  APPROVAL_REQUIRED:
    "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
};

export function ProgramsTab() {
  const { t, intlTag } = useLocale();
  const p = t.programs;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [editing, setEditing] = useState<LearningProgram | null | undefined>(
    undefined,
  );
  const [deleting, setDeleting] = useState<LearningProgram | null>(null);
  const [showLearnerOrder, setShowLearnerOrder] = useState(false);
  const [expandedPrograms, setExpandedPrograms] = useState<Set<string>>(
    () => new Set(),
  );
  const [showAllCourses, setShowAllCourses] = useState<Set<string>>(
    () => new Set(),
  );
  const { run } = useBuilderMutation();
  const { isBusy, runKeyed } = useKeyedBusy();
  const query = new URLSearchParams({
    search,
    page: String(list.page),
    pageSize: String(list.pageSize),
  });
  const resource = useAdminResource<ProgramListResponse>(
    `/admin/programs?${query}`,
    { keepPreviousData: true },
  );
  const hasFilters = Boolean(list.search.trim());

  const toggleSetValue = (
    setter: Dispatch<SetStateAction<Set<string>>>,
    id: string,
  ) => {
    setter((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const formatUpdatedAt = (value: string) =>
    new Intl.DateTimeFormat(intlTag, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(new Date(value));

  const togglePin = (program: LearningProgram) => runKeyed(`${program.id}:pin`, async () => {
    try {
      await api.patch(`/admin/programs/${program.id}/pin`, { pinned: !program.pinned });
      toast.success(t.common.admin.saved);
      resource.reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  });

  const duplicateProgram = (program: LearningProgram) => runKeyed(`${program.id}:duplicate`, async () => {
    try {
      const { data } = await api.post<LearningProgram>(`/admin/programs/${program.id}/duplicate`);
      toast.success(t.common.admin.saved);
      resource.reload();
      setEditing(data);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    }
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-60 flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="program-search"
            className="max-w-xl pl-9"
            aria-label={p.search}
            placeholder={p.searchHint}
            type="search"
            value={list.search}
            onChange={(event) => list.setSearch(event.target.value)}
          />
        </div>
        {hasFilters ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            aria-label={p.clearFiltersAria}
            onClick={() => list.setSearch("")}
          >
            {p.clearFilters}
          </Button>
        ) : null}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setShowLearnerOrder(true)}
          >
            <ArrowUpDown aria-hidden="true" />
            {p.learnerOrder}
          </Button>
          <Button type="button" onClick={() => setEditing(null)}>
            <Plus aria-hidden="true" />
            {p.add}
          </Button>
        </div>
      </div>

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={6}
        error={resource.error}
        retry={resource.reload}
      >
        {resource.data ? (
          resource.data.items.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-card px-5 py-10 text-center">
              <h3 className="font-medium text-foreground">
                {hasFilters ? p.noResultsTitle : p.emptyTitle}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {hasFilters ? p.noResultsDescription : p.emptyDescription}
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead>{p.title}</TableHead>
                      <TableHead>{p.courses}</TableHead>
                      <TableHead>{t.courseBuilder.enrollmentMode}</TableHead>
                      <TableHead>{t.common.admin.status}</TableHead>
                      <TableHead>{p.updatedAt}</TableHead>
                      <TableHead className="text-right">
                        {t.common.admin.actions}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {resource.data.items.map((program) => {
                      const expanded = expandedPrograms.has(program.id);
                      const allCoursesVisible = showAllCourses.has(program.id);
                      const remainingCourses = Math.max(
                        0,
                        program.courses.length - COURSE_ORDER_LIMIT,
                      );
                      const visibleCourses = allCoursesVisible
                        ? program.courses
                        : program.courses.slice(0, COURSE_ORDER_LIMIT);

                      return (
                        <Fragment key={program.id}>
                          <TableRow className="align-top">
                            <TableCell className="min-w-64 whitespace-normal">
                              <div className="flex items-center gap-2.5">
                                <ExpandToggleButton
                                  expanded={expanded}
                                  aria-label={
                                    expanded
                                      ? p.collapseCourses(program.title)
                                      : p.expandCourses(program.title)
                                  }
                                  onClick={() =>
                                    toggleSetValue(
                                      setExpandedPrograms,
                                      program.id,
                                    )
                                  }
                                />
                                <CourseCover
                                  src={program.coverUrl}
                                  title={program.title}
                                  kind="program"
                                  className="size-11 shrink-0 rounded-lg"
                                />
                                <div className="min-w-0">
                                  <button
                                    type="button"
                                    className="line-clamp-2 text-left text-sm font-semibold text-foreground hover:text-primary hover:underline"
                                    onClick={() => setEditing(program)}
                                  >
                                    {program.title}
                                  </button>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs text-muted-foreground">
                                      {program.code ?? "—"}
                                    </span>
                                    {program.pinned ? (
                                      <span
                                        role="img"
                                        aria-label={p.pinned}
                                        title={p.pinned}
                                        className="text-amber-600 dark:text-amber-400"
                                      >
                                        <Pin
                                          aria-hidden="true"
                                          className="size-3.5"
                                        />
                                      </span>
                                    ) : null}
                                    {program.certificateTemplateId ? (
                                      <span
                                        role="img"
                                        aria-label={p.certificate}
                                        title={p.certificate}
                                        className="text-violet-600 dark:text-violet-400"
                                      >
                                        <Award
                                          aria-hidden="true"
                                          className="size-3.5"
                                        />
                                      </span>
                                    ) : null}
                                    {program.staged ? (
                                      <Badge
                                        variant="outline"
                                        className="h-5 border-sky-200 bg-sky-50 px-1.5 text-[10px] text-sky-800 dark:border-sky-900 dark:bg-sky-950/35 dark:text-sky-200"
                                      >
                                        {p.staged}
                                      </Badge>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-normal">
                              <div className="space-y-1">
                                <p className="text-sm font-medium tabular-nums">
                                  {p.courseSummary(
                                    program.totalCourses,
                                    program.requiredCount,
                                    program.electiveCount,
                                  )}
                                </p>
                                <div className="flex flex-wrap gap-1.5 text-xs">
                                  <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                                    {p.required}: {program.requiredCount}
                                  </span>
                                  <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                                    {p.elective}: {program.electiveCount}
                                  </span>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant="outline"
                                className={
                                  ENROLLMENT_BADGE_STYLES[
                                    program.enrollmentMode
                                  ] ?? ""
                                }
                              >
                                {
                                  t.courseBuilder.enrollment[
                                    program.enrollmentMode
                                  ]
                                }
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <CourseStatusBadge
                                status={program.status}
                                dict={t.courses}
                              />
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              <time dateTime={program.updatedAt}>
                                {formatUpdatedAt(program.updatedAt)}
                              </time>
                            </TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-1">
                                <ButtonLoading
                                  type="button"
                                  variant="outline"
                                  size="icon-sm"
                                  className="size-8 rounded-full text-muted-foreground hover:text-amber-600"
                                  aria-label={
                                    program.pinned
                                      ? p.unpinAction(program.title)
                                      : p.pinAction(program.title)
                                  }
                                  title={
                                    program.pinned
                                      ? p.unpinAction(program.title)
                                      : p.pinAction(program.title)
                                  }
                                  loading={isBusy(`${program.id}:pin`)}
                    disabled={isBusy(`${program.id}:duplicate`)}
                                  onClick={() => void togglePin(program)}
                                >
                                  <Pin
                                    aria-hidden="true"
                                    className={
                                      program.pinned
                                        ? "size-3.5 fill-current text-amber-600 dark:text-amber-400"
                                        : "size-3.5"
                                    }
                                  />
                                </ButtonLoading>
                                <ButtonLoading
                                  type="button"
                                  variant="outline"
                                  size="icon-sm"
                                  className="size-8 rounded-full text-muted-foreground hover:text-primary"
                                  aria-label={p.duplicateAction(program.title)}
                                  title={p.duplicateAction(program.title)}
                                  loading={isBusy(`${program.id}:duplicate`)}
                    disabled={isBusy(`${program.id}:pin`)}
                                  onClick={() =>
                                    void duplicateProgram(program)
                                  }
                                >
                                  <Copy aria-hidden="true" className="size-3.5" />
                                </ButtonLoading>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon-sm"
                                  className="size-8 rounded-full text-muted-foreground hover:text-primary"
                                  aria-label={p.editAction(program.title)}
                                  title={p.editAction(program.title)}
                                  onClick={() => setEditing(program)}
                                >
                                  <Pencil aria-hidden="true" className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon-sm"
                                  className="size-8 rounded-full text-destructive hover:bg-destructive-soft"
                                  aria-label={p.deleteAction(program.title)}
                                  title={p.deleteAction(program.title)}
                                  onClick={() => setDeleting(program)}
                                >
                                  <Trash2 aria-hidden="true" className="size-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                          {expanded ? (
                            <TableRow className="bg-muted/20 hover:bg-muted/20">
                              <TableCell colSpan={6} className="whitespace-normal">
                                {program.courses.length > 0 ? (
                                  <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                    {visibleCourses.map((item, index) => (
                                      <li
                                        key={item.courseId}
                                        className="flex min-w-0 items-center gap-2 rounded-lg border bg-background px-2.5 py-2"
                                      >
                                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular-nums text-muted-foreground">
                                          {String(index + 1).padStart(2, "0")}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                                          {item.course.title}
                                        </span>
                                        <span
                                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.isRequired ? "bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200" : "bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200"}`}
                                        >
                                          {item.isRequired
                                            ? p.required
                                            : p.elective}
                                        </span>
                                      </li>
                                    ))}
                                  </ol>
                                ) : (
                                  <p className="py-2 text-sm text-muted-foreground">
                                    {p.noCourses}
                                  </p>
                                )}
                                {remainingCourses > 0 ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="mt-2"
                                    onClick={() =>
                                      toggleSetValue(
                                        setShowAllCourses,
                                        program.id,
                                      )
                                    }
                                  >
                                    {allCoursesVisible
                                      ? p.showFewerCourses
                                      : p.showMoreCourses(remainingCourses)}
                                  </Button>
                                ) : null}
                              </TableCell>
                            </TableRow>
                          ) : null}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              <EnterprisePagination
                disabled={resource.loading}
                pagination={resource.data.pagination}
                onPage={list.setPage}
                onSize={list.setPageSize}
              />
            </>
          )
        ) : null}
      </EnterpriseState>

      {editing !== undefined ? (
        <ProgramForm
          key={editing?.id ?? "new"}
          program={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            resource.reload();
          }}
        />
      ) : null}
      {showLearnerOrder ? (
        <ProgramLearnerOrderModal
          onClose={() => setShowLearnerOrder(false)}
          onSaved={() => {
            setShowLearnerOrder(false);
            resource.reload();
          }}
        />
      ) : null}
      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={p.deleteTitle}
        description={p.deleteHint}
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        destructive
        onConfirm={async () => {
          if (
            deleting &&
            (await run(
              () => api.delete(`/admin/programs/${deleting.id}`),
              t.common.admin.deleted,
            ))
          ) {
            if (resource.data?.items.length === 1 && list.page > 1)
              list.setPage(list.page - 1);
            else resource.reload();
            setDeleting(null);
          } else throw new Error();
        }}
      />
    </div>
  );
}
