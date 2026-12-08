"use client";
import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { CourseStatusBadge } from "./CourseStatusBadge";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useBuilderMutation, useListPage } from "@/hooks/useCourseBuilder";
import { courseStatuses } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  LearningProgram,
  PageResponse,
} from "@/types/admin-course-builder";
import { ProgramForm } from "./ProgramForm";
import { CourseCover } from "@/components/courses/course-cover";
export function ProgramsTab() {
  const { t } = useLocale();
  const p = t.programs;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState("ALL");
  const [editing, setEditing] = useState<LearningProgram | null | undefined>(
    undefined,
  );
  const [deleting, setDeleting] = useState<LearningProgram | null>(null);
  const { run } = useBuilderMutation();
  const resource = useAdminResource<PageResponse<LearningProgram>>(
    `/admin/programs?${new URLSearchParams({ search, status, page: String(list.page), pageSize: String(list.pageSize) })}`,
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          className="min-w-48 flex-1"
          aria-label={p.search}
          placeholder={p.search}
          type="search"
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={t.common.admin.status}
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: t.common.admin.all },
            ...courseStatuses.map((value) => ({
              value,
              label: t.courses.status[value],
            })),
          ]}
        />
        <Button onClick={() => setEditing(null)}>
          <Plus aria-hidden />
          {p.add}
        </Button>
      </div>
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        retry={resource.reload}
        empty={resource.data?.items.length === 0}
      >
        {resource.data ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{p.title}</TableHead>
                    <TableHead>{p.courses}</TableHead>
                    <TableHead>{t.common.admin.status}</TableHead>
                    <TableHead>{t.courseBuilder.enrollmentMode}</TableHead>
                    <TableHead>{t.common.admin.actions}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((program) => (
                    <TableRow key={program.id}>
                      <TableCell>
                        <CourseCover src={program.coverUrl} title={program.title} kind="program" className="mb-2 aspect-video w-28 rounded-lg" />
                        <button
                          className="text-left font-medium text-primary hover:underline"
                          onClick={() => setEditing(program)}
                        >
                          {program.title}
                        </button>
                        <p className="text-xs text-muted-foreground">
                          {program.code}
                        </p>
                      </TableCell>
                      <TableCell>
                        <ol className="max-w-sm space-y-1">
                          {program.courses.map((item) => (
                            <li key={item.courseId} className="text-sm">
                              {item.course.title}
                            </li>
                          ))}
                        </ol>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {p.count}: {program._count.courses}
                        </p>
                      </TableCell>
                      <TableCell>
                        <CourseStatusBadge
                          status={program.status}
                          dict={t.courses}
                        />
                      </TableCell>
                      <TableCell>
                        {t.courseBuilder.enrollment[program.enrollmentMode]}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label={t.common.admin.edit}
                            onClick={() => setEditing(program)}
                          >
                            <Pencil aria-hidden />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon-sm"
                            aria-label={t.common.admin.delete}
                            onClick={() => setDeleting(program)}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <EnterprisePagination
              pagination={resource.data.pagination}
              onPage={list.setPage}
              onSize={list.setPageSize}
            />
          </>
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
          } else throw new Error();
        }}
      />
    </div>
  );
}
