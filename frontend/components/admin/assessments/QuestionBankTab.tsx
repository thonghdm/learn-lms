"use client";
import { useState } from "react";
import Link from "next/link";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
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
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useCourseOptions, useListPage } from "@/hooks/useCourseBuilder";
import { languageOptions } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  QUESTION_TYPES,
  type Question,
  type QuestionsPageResponse,
} from "@/types/admin-assessments";
import type { Tag } from "@/types/admin-tags-media";
import { QuestionFormModal } from "./QuestionFormModal";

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
  const [language, setLanguage] = useState("ALL");
  const [tagId, setTagId] = useState("ALL");
  const [editing, setEditing] = useState<Question | "new" | null>(null);
  const [deleting, setDeleting] = useState<Question | null>(null);
  const [forceDeleting, setForceDeleting] = useState<Question | null>(null);

  const tags = useCourseOptions<Tag>("/admin/tags");

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    type,
    language,
    tagId,
  });
  const resource = useAdminResource<QuestionsPageResponse>(
    `/admin/questions?${params}`,
  );

  const reloadAfterDelete = () => {
    if (resource.data?.items.length === 1 && list.page > 1) {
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
          aria-label={b.columns.language}
          className="w-40"
          value={language}
          onValueChange={(value) => {
            setLanguage(value);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: t.courseBuilder.allLanguages },
            ...languageOptions(t.common.multiLang),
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
        <Button asChild variant="outline">
          <Link href="/admin/assessments/import">
            <Upload aria-hidden="true" />
            {b.importCsv}
          </Link>
        </Button>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden="true" />
          {b.addQuestion}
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
                    <TableHead>{b.columns.prompt}</TableHead>
                    <TableHead>{b.columns.type}</TableHead>
                    <TableHead>{b.columns.answers}</TableHead>
                    <TableHead>{b.columns.language}</TableHead>
                    <TableHead>{b.columns.tags}</TableHead>
                    <TableHead>{b.columns.usage}</TableHead>
                    <TableHead className="text-right">
                      {b.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((question) => (
                    <TableRow key={question.id}>
                      <TableCell className="max-w-md min-w-56">
                        <p className="line-clamp-2 font-medium">
                          {question.prompt}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant="secondary">
                          {t.assessments.questionTypes[question.type]}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm tabular-nums">
                        {b.answersSummary(
                          formatCorrectLetters(question.correctIndices),
                          question.options.length,
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {t.common.multiLang[question.language]}
                      </TableCell>
                      <TableCell className="max-w-48">
                        <div className="flex flex-wrap gap-1">
                          {question.tags.length > 0 ? (
                            question.tags.map((tag) => (
                              <Badge key={tag.id} variant="outline">
                                {resolveMultiLang(tag.nameI18n, locale)}
                              </Badge>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {t.common.admin.none}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {b.usageCount(question.assessmentCount)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            aria-label={`${t.common.admin.edit} ${question.prompt}`}
                            onClick={() => setEditing(question)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={`${t.common.admin.delete} ${question.prompt}`}
                            onClick={() => setDeleting(question)}
                          >
                            <Trash2 aria-hidden="true" />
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
            reloadAfterDelete();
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
            reloadAfterDelete();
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
