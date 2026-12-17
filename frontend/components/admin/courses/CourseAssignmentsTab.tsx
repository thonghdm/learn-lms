"use client";
import { useCallback, useState } from "react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { classifyApiError } from "@/lib/api-error";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  AssignmentChangePreviewResponse,
  AssignmentRule,
  PageResponse,
} from "@/types/admin-course-builder";
import { AssignmentSyncButton } from "./AssignmentSyncButton";
import { AssignmentForm } from "./AssignmentForm";
import { AssignmentPreviewPanel } from "./AssignmentPreviewPanel";
import { DeleteAssignmentExecutionSection } from "./DeleteAssignmentExecutionSection";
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
  const [deletePreview, setDeletePreview] =
    useState<AssignmentChangePreviewResponse | null>(null);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deletePreviewError, setDeletePreviewError] = useState<string | null>(
    null,
  );
  const resource = useAdminResource<PageResponse<AssignmentRule>>(
    `/admin/course-assignments?${new URLSearchParams({ type: mode, search, page: String(list.page), pageSize: String(list.pageSize) })}`,
    { keepPreviousData: true },
  );
  const permissions = resource.data?.capabilities;

  const loadDeletePreview = useCallback(
    async (rule: AssignmentRule) => {
      setDeletePreviewLoading(true);
      setDeletePreviewError(null);
      try {
        const res = await api.post<AssignmentChangePreviewResponse>(
          `/admin/course-assignments/${rule.id}/delete-preview`,
          { expectedRevision: rule.revision },
        );
        setDeletePreview(res.data);
      } catch (error) {
        const classified = classifyApiError(error);
        setDeletePreviewError(
          classified.serverMessage || t.common.loading.errorTitle,
        );
      } finally {
        setDeletePreviewLoading(false);
      }
    },
    [t.common.loading.errorTitle],
  );

  const openDeletePreview = useCallback(
    (rule: AssignmentRule) => {
      setDeleting(rule);
      setDeletePreview(null);
      setDeletePreviewError(null);
      void loadDeletePreview(rule);
    },
    [loadDeletePreview],
  );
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
                                  onClick={() => openDeletePreview(rule)}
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
      <Dialog
        open={deleting !== null}
        onOpenChange={(value) => {
          if (!value && !deletePreviewLoading) setDeleting(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>{a.preview.deletePreviewTitle}</DialogTitle>
            <DialogDescription>
              {a.preview.deletePreviewSubtitle}
            </DialogDescription>
          </DialogHeader>
          {deletePreviewLoading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              {t.common.loading.default}
            </div>
          ) : deletePreviewError ? (
            <div
              role="alert"
              className="space-y-3 rounded-lg border border-destructive/40 bg-destructive-soft p-4 text-sm text-destructive"
            >
              <p>{deletePreviewError}</p>
              {deleting ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => loadDeletePreview(deleting)}
                >
                  {t.common.loading.retry}
                </Button>
              ) : null}
            </div>
          ) : deletePreview && deleting ? (
            <div className="space-y-4">
              <AssignmentPreviewPanel
                preview={deletePreview}
                onPreviewRefreshed={(next) => setDeletePreview(next)}
                onRefreshRequested={async () => {
                  if (deleting) await loadDeletePreview(deleting);
                }}
                onReloadRuleList={() => resource.reload()}
              />
              <DeleteAssignmentExecutionSection
                ruleId={deleting.id}
                preview={deletePreview}
                onPreviewRefreshed={(next) => setDeletePreview(next)}
                onRefreshRequested={async () => {
                  if (deleting) await loadDeletePreview(deleting);
                }}
                onCompleted={() => resource.reload()}
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleting(null)}
              disabled={deletePreviewLoading}
            >
              {t.common.admin.cancel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
