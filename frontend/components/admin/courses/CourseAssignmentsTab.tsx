"use client";
import { useState } from "react";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { AssignmentSyncButton } from "./AssignmentSyncButton";
import { AssignmentForm } from "./AssignmentForm";
import { EditAssignmentDialog } from "./EditAssignmentDialog";

type AssignmentView = "create" | "list";

const POLICY_VARIANTS = {
  AUTO_ENROLL: "success",
  SELF_ENROLL: "info",
  APPROVAL_REQUIRED: "warning",
} as const;

export function CourseAssignmentsTab({ mode }: { mode: "course" | "program" }) {
  const { t, locale, intlTag } = useLocale();
  const a = t.courseAssignments;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [view, setView] = useState<AssignmentView>("create");
  const [editing, setEditing] = useState<AssignmentRule | null>(null);
  const [deleting, setDeleting] = useState<AssignmentRule | null>(null);
  const resource = useAdminResource<PageResponse<AssignmentRule>>(
    `/admin/course-assignments?${new URLSearchParams({ type: mode, search, page: String(list.page), pageSize: String(list.pageSize) })}`,
    { keepPreviousData: true },
  );
  const { run } = useBuilderMutation(resource.reload);
  const permissions = resource.data?.capabilities;
  return (
    <div className="space-y-4">
      <Tabs
        value={permissions?.create ? view : "list"}
        onValueChange={(next) => {
          if (next === "create" || next === "list") setView(next);
        }}
        className="space-y-4"
      >
        <TabsList className="grid h-10 w-full grid-cols-2 sm:w-auto sm:min-w-80">
          <TabsTrigger value="create" disabled={!permissions?.create}>
            <Plus aria-hidden="true" />
            {a.studio.tabs.create}
          </TabsTrigger>
          <TabsTrigger value="list">
            {a.studio.tabs.list(resource.data?.pagination.total ?? 0)}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="create" className="mt-0">
          <AssignmentForm
            key={mode}
            mode={mode}
            onUncertain={resource.reload}
            onSaved={() => resource.reload()}
            onShowList={() => setView("list")}
          />
        </TabsContent>
        <TabsContent value="list" className="mt-0 space-y-4">
          <div className="flex flex-wrap gap-3">
            <div className="relative min-w-48 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                className="pl-9"
                type="search"
                aria-label={a.search}
                placeholder={a.search}
                value={list.search}
                onChange={(event) => list.setSearch(event.target.value)}
              />
            </div>
          </div>
          <EnterpriseState
            loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={6}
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
                      {resource.data.items.map((rule) => {
                        const targets = [
                          ...rule.targets.orgUnits.map((unit) => ({
                            id: `unit-${unit.id}`,
                            label: resolveMultiLang(unit.nameI18n, locale),
                            className:
                              "border-warning/30 bg-warning-soft text-warning",
                          })),
                          ...rule.targets.roles.map((role) => ({
                            id: `role-${role.id}`,
                            label: resolveMultiLang(role.nameI18n, locale),
                            className:
                              "border-info/30 bg-info-soft text-info",
                          })),
                          ...rule.targets.users.map((user) => ({
                            id: `user-${user.id}`,
                            label: userName(user),
                            className:
                              "border-success/30 bg-success-soft text-success",
                          })),
                        ];
                        return (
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
                                {rule.targetType === "GROUP"
                                  ? a.group
                                  : a.individual}
                              </span>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {targets.slice(0, 3).map((target) => (
                                  <Badge
                                    key={target.id}
                                    variant="outline"
                                    className={target.className}
                                  >
                                    {target.label}
                                  </Badge>
                                ))}
                                {targets.length > 3 ? (
                                  <Badge variant="secondary">
                                    +{targets.length - 3}
                                  </Badge>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="tabular-nums">
                              {rule.matchedUserCount}
                            </TableCell>
                            <TableCell>
                              <Badge variant={POLICY_VARIANTS[rule.policy]}>
                                {a.policies[rule.policy]}
                              </Badge>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              {rule.dueAt
                                ? new Intl.DateTimeFormat(intlTag, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(rule.dueAt))
                                : t.common.admin.none}
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1.5">
                                {permissions?.create && rule.policy === "AUTO_ENROLL" && (
                                  <AssignmentSyncButton id={rule.id} reload={resource.reload} />
                                )}
                                <Button
                                  variant="outline"
                                  size="icon-sm"
                                  aria-label={a.editAction}
                                  disabled={!permissions?.update}
                                  onClick={() => setEditing(rule)}
                                >
                                  <Pencil aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="icon-sm"
                                  aria-label={t.common.admin.delete}
                                  disabled={!permissions?.delete}
                                  onClick={() => setDeleting(rule)}
                                >
                                  <Trash2 aria-hidden="true" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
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
            ) : null}
          </EnterpriseState>
        </TabsContent>
      </Tabs>
      <EditAssignmentDialog
        key={editing?.id ?? "closed"}
        rule={
          editing
            ? (resource.data?.items.find((item) => item.id === editing.id) ?? editing)
            : null
        }
        onClose={() => setEditing(null)}
        onSaved={() => resource.reload()}
        onReload={() => resource.reload()}
      />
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
