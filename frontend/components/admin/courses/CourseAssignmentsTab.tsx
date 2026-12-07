"use client";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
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
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useBuilderMutation, useListPage } from "@/hooks/useCourseBuilder";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  AssignmentRule,
  PageResponse,
} from "@/types/admin-course-builder";
import { AssignmentForm } from "./AssignmentForm";
export function CourseAssignmentsTab({ mode }: { mode: "course" | "program" }) {
  const { t, locale, intlTag } = useLocale();
  const a = t.courseAssignments;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<AssignmentRule | null>(null);
  const { run } = useBuilderMutation();
  const resource = useAdminResource<PageResponse<AssignmentRule>>(
    `/admin/course-assignments?${new URLSearchParams({ type: mode, search, page: String(list.page), pageSize: String(list.pageSize) })}`,
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          className="min-w-48 flex-1"
          type="search"
          aria-label={a.search}
          placeholder={a.search}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <Button onClick={() => setOpen(true)}>
          <Plus aria-hidden />
          {a.add}
        </Button>
      </div>
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {mode === "course" ? a.course : a.program}
                    </TableHead>
                    <TableHead>{a.target}</TableHead>
                    <TableHead>{a.matchedUsers}</TableHead>
                    <TableHead>{a.policy}</TableHead>
                    <TableHead>{t.courseBuilder.dueAt}</TableHead>
                    <TableHead>{t.common.admin.actions}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell className="min-w-48">
                        <p className="font-medium">
                          {rule.course?.title ?? rule.program?.title}
                        </p>
                        <p className="max-w-xs break-words text-xs text-muted-foreground">
                          {rule.note}
                        </p>
                      </TableCell>
                      <TableCell className="min-w-48">
                        <span className="text-xs text-muted-foreground">
                          {rule.targetType === "GROUP" ? a.group : a.individual}
                        </span>
                        <ul className="mt-1 space-y-1">
                          {rule.targets.orgUnits.map((unit) => (
                            <li key={unit.id}>
                              {resolveMultiLang(unit.nameI18n, locale)}
                            </li>
                          ))}
                          {rule.targets.roles.map((role) => (
                            <li key={role.id}>
                              {resolveMultiLang(role.nameI18n, locale)}
                            </li>
                          ))}
                          {rule.targets.users.map((user) => (
                            <li key={user.id}>{userName(user)}</li>
                          ))}
                        </ul>
                      </TableCell>
                      <TableCell>{rule.matchedUserCount}</TableCell>
                      <TableCell>{a.policies[rule.policy]}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {rule.dueAt
                          ? new Intl.DateTimeFormat(intlTag, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(rule.dueAt))
                          : t.common.admin.none}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="outline"
                          size="icon-sm"
                          aria-label={t.common.admin.delete}
                          onClick={() => setDeleting(rule)}
                        >
                          <Trash2 aria-hidden />
                        </Button>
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
      {open ? (
        <AssignmentForm
          mode={mode}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            resource.reload();
          }}
        />
      ) : null}
      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(value) => !value && setDeleting(null)}
        title={a.deleteTitle}
        description={a.deleteHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (
            deleting &&
            (await run(
              () => api.delete(`/admin/course-assignments/${deleting.id}`),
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
