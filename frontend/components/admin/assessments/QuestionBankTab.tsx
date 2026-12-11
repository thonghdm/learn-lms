"use client";
import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Tag as TagIcon, Trash2, Upload } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { ProgressLoading } from "@/components/ui/loading";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useCourseOptions, useListPage } from "@/hooks/useCourseBuilder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import {
  QUESTION_TYPES,
  type Question,
  type QuestionsPageResponse,
} from "@/types/admin-assessments";
import type { Tag } from "@/types/admin-tags-media";
import { BulkQuestionTagsModal } from "./BulkQuestionTagsModal";
import { QuestionFormModal } from "./QuestionFormModal";
import { QuestionTypeBadge } from "./QuestionTypeBadge";

function formatCorrectLetters(indices: number[]) {
  return indices
    .map((idx) => String.fromCharCode(65 + idx))
    .join(", ");
}

export function QuestionBankTab() {
  const { t, locale } = useLocale();
  const b = t.assessments.bank;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [type, setType] = useState("ALL");
  const [tagId, setTagId] = useState("ALL");
  const [editing, setEditing] = useState<Question | "new" | null>(null);
  const [deleting, setDeleting] = useState<Question | null>(null);
  const [forceDeleting, setForceDeleting] = useState<Question | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkTagsOpen, setBulkTagsOpen] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  const tags = useCourseOptions<Tag>("/admin/tags");

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    type,
    tagId,
  });
  const resource = useAdminResource<QuestionsPageResponse>(
    `/admin/questions?${params}`,
    { keepPreviousData: true },
  );

  const items = resource.data?.items ?? [];
  const visibleIds = items.map((q) => q.id);
  const activeSelectedIds = selectedIds.filter((id) => visibleIds.includes(id));
  const allSelected =
    visibleIds.length > 0 && activeSelectedIds.length === visibleIds.length;
  const someSelected =
    activeSelectedIds.length > 0 && activeSelectedIds.length < visibleIds.length;

  const toggleAll = (checked: boolean) => {
    setSelectedIds(checked ? visibleIds : []);
  };

  const toggleRow = (id: string, checked: boolean) => {
    setSelectedIds((prev) =>
      checked ? [...new Set([...prev, id])] : prev.filter((item) => item !== id),
    );
  };

  const reloadAfterDelete = (deletedCount = 1) => {
    setSelectedIds([]);
    if (items.length <= deletedCount && list.page > 1) {
      list.setPage(list.page - 1);
    } else {
      resource.reload();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          className="min-w-52 flex-1"
          aria-label={b.searchPlaceholder}
          placeholder={b.searchPlaceholder}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={b.columns.type}
          className="w-44"
          value={type}
          onValueChange={(value) => {
            setType(value);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: b.allTypes },
            ...QUESTION_TYPES.map((value) => ({
              value,
              label: t.assessments.questionTypes[value],
            })),
          ]}
        />
        <EnterpriseSelect
          aria-label={b.columns.tags}
          className="w-44"
          searchable
          value={tagId}
          onValueChange={(value) => {
            setTagId(value);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: t.courseBuilder.allTags },
            ...tags.data.map((tag) => ({
              value: tag.id,
              label: resolveMultiLang(tag.nameI18n, locale),
            })),
          ]}
        />
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/admin/assessments/import">
            <Upload aria-hidden="true" />
            {b.importCsv}
          </Link>
        </Button>
        <Button onClick={() => setEditing("new")} className="rounded-xl">
          <Plus aria-hidden="true" />
          {b.addQuestion}
        </Button>
      </div>

      {activeSelectedIds.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/45 bg-primary/5 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-medium text-foreground tabular-nums">
              {b.selectedCount(activeSelectedIds.length)}
            </span>
            <Button
              type="button"
              size="sm"
              onClick={() => setBulkTagsOpen(true)}
              className="h-9 rounded-lg px-3.5 text-xs font-medium"
            >
              <TagIcon aria-hidden="true" className="size-3.5" />
              {b.bulkAdjustTags}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setBulkDeleteOpen(true)}
              className="h-9 rounded-lg px-3.5 text-xs font-medium"
            >
              <Trash2 aria-hidden="true" className="size-3.5" />
              {b.bulkDelete}
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setSelectedIds([])}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {b.clearSelection}
          </Button>
        </div>
      ) : null}

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={7}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableHead className="w-11 pl-4">
                      <Checkbox
                        aria-label={b.selectAllPage}
                        checked={
                          allSelected
                            ? true
                            : someSelected
                              ? "indeterminate"
                              : false
                        }
                        onCheckedChange={(checked) =>
                          toggleAll(checked === true)
                        }
                      />
                    </TableHead>
                    <TableHead>{b.columns.type}</TableHead>
                    <TableHead>{b.columns.prompt}</TableHead>
                    <TableHead>{b.columns.answers}</TableHead>
                    <TableHead>{b.columns.tags}</TableHead>
                    <TableHead>{b.columns.usage}</TableHead>
                    <TableHead className="pr-4 text-right">
                      {b.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((question) => {
                    const isChecked = activeSelectedIds.includes(question.id);
                    return (
                      <TableRow
                        key={question.id}
                        className={cn(isChecked && "bg-primary/[0.04]")}
                      >
                        <TableCell className="w-11 pl-4">
                          <Checkbox
                            aria-label={b.selectRow(question.prompt)}
                            checked={isChecked}
                            onCheckedChange={(checked) =>
                              toggleRow(question.id, checked === true)
                            }
                          />
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <QuestionTypeBadge type={question.type} />
                        </TableCell>
                        <TableCell className="max-w-md min-w-56">
                          <p className="line-clamp-2 font-medium text-foreground">
                            {question.prompt}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                          {b.answersSummary(
                            formatCorrectLetters(question.correctIndices),
                            question.options.length,
                          )}
                        </TableCell>
                        <TableCell className="max-w-48">
                          <div className="flex flex-wrap gap-1">
                            {question.tags.length > 0 ? (
                              question.tags.map((tag) => (
                                <Badge
                                  key={tag.id}
                                  variant="secondary"
                                  className="rounded-md bg-muted font-normal text-muted-foreground"
                                >
                                  {resolveMultiLang(tag.nameI18n, locale)}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                          {b.usageCount(question.assessmentCount)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap pr-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              className="size-8 rounded-full text-muted-foreground hover:border-primary/40 hover:text-primary"
                              aria-label={`${t.common.admin.edit} ${question.prompt}`}
                              onClick={() => setEditing(question)}
                            >
                              <Pencil aria-hidden="true" className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="outline"
                              className="size-8 rounded-full text-destructive/80 hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                              aria-label={`${t.common.admin.delete} ${question.prompt}`}
                              onClick={() => setDeleting(question)}
                            >
                              <Trash2 aria-hidden="true" className="size-3.5" />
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

      {editing !== null ? (
        <QuestionFormModal
          key={editing === "new" ? "new" : editing.id}
          question={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            resource.reload();
          }}
        />
      ) : null}

      <BulkQuestionTagsModal
        open={bulkTagsOpen}
        questionIds={activeSelectedIds}
        tags={tags.data}
        onOpenChange={setBulkTagsOpen}
        onSaved={(completed) => {
          if (completed) setSelectedIds([]);
          resource.reload();
        }}
      />

      <ConfirmActionDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={b.bulkDeleteTitle(activeSelectedIds.length)}
        description={b.bulkDeleteHint}
        pendingContent={bulkProgress && <ProgressLoading {...bulkProgress} />}
        destructive
        confirmLabel={b.bulkDelete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          let deleted = 0;
          let skipped = 0;
          const total = activeSelectedIds.length;
          setBulkProgress({ current: 0, total });
          try {
            for (const id of activeSelectedIds) {
              try {
                await api.delete(`/admin/questions/${id}`);
                deleted++;
              } catch (error) {
                if (isAxiosError(error) && error.response?.status === 409) {
                  skipped++;
                } else {
                  toast.error(enterpriseError(error, t));
                  const processedIds = new Set(activeSelectedIds.slice(0, deleted + skipped));
                  setSelectedIds((ids) => ids.filter((id) => !processedIds.has(id)));
                  resource.reload();
                  throw error;
                }
              }
              setBulkProgress({ current: deleted + skipped, total });
            }
            toast.success(b.bulkDeleteSuccess(deleted, skipped));
            reloadAfterDelete(deleted);
          } finally {
            setBulkProgress(null);
          }
        }}
      />

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={b.deleteTitle}
        description={b.deleteHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting) return;
          const target = deleting;
          try {
            await api.delete(`/admin/questions/${target.id}`);
            toast.success(t.common.admin.deleted);
            reloadAfterDelete(1);
          } catch (error) {
            if (isAxiosError(error) && error.response?.status === 409) {
              setDeleting(null);
              setForceDeleting(target);
              return;
            }
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />

      <ConfirmActionDialog
        open={forceDeleting !== null}
        onOpenChange={(open) => !open && setForceDeleting(null)}
        title={b.forceDeleteTitle}
        description={b.forceDeleteHint}
        destructive
        confirmLabel={b.forceDeleteConfirm}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!forceDeleting) return;
          try {
            await api.delete(`/admin/questions/${forceDeleting.id}?force=true`);
            toast.success(t.common.admin.deleted);
            reloadAfterDelete(1);
          } catch (error) {
            if (isAxiosError(error) && error.response?.status === 400) {
              toast.error(b.forceDeleteBlocked);
            } else {
              toast.error(enterpriseError(error, t));
            }
            throw error;
          }
        }}
      />
    </div>
  );
}
