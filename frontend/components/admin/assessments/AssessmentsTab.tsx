"use client";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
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
import { CourseStatusBadge } from "@/components/admin/courses/CourseStatusBadge";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { courseStatuses, languageOptions } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  ASSESSMENT_VISIBILITIES,
  type Assessment,
  type AssessmentsPageResponse,
} from "@/types/admin-assessments";
import { AssessmentEditDrawer } from "./AssessmentEditDrawer";

export function AssessmentsTab({
  onManageAssignments,
}: {
  onManageAssignments: (assessmentId: string) => void;
}) {
  const { t, intlTag } = useLocale();
  const l = t.assessments.list;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState("ALL");
  const [visibility, setVisibility] = useState("ALL");
  const [language, setLanguage] = useState("ALL");
  const [drawerId, setDrawerId] = useState<string | "new" | null>(null);
  const [deleting, setDeleting] = useState<Assessment | null>(null);

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    status,
    visibility,
    language,
  });
  const resource = useAdminResource<AssessmentsPageResponse>(
    `/admin/assessments?${params}`,
  );
  const formatNum = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(n);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          className="min-w-52 flex-1"
          aria-label={l.searchPlaceholder}
          placeholder={l.searchPlaceholder}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={l.columns.status}
          className="w-40"
          value={status}
          onValueChange={(value) => {
            setStatus(value);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: l.allStatuses },
            ...courseStatuses.map((value) => ({
              value,
              label: t.courses.status[value],
            })),
          ]}
        />
        <EnterpriseSelect
          aria-label={l.columns.visibility}
          className="w-48"
          value={visibility}
          onValueChange={(value) => {
            setVisibility(value);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: l.allVisibilities },
            ...ASSESSMENT_VISIBILITIES.map((value) => ({
              value,
              label: t.assessments.visibilities[value],
            })),
          ]}
        />
        <EnterpriseSelect
          aria-label={l.columns.language}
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
        <Button onClick={() => setDrawerId("new")}>
          <Plus aria-hidden="true" />
          {l.createButton}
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
                    <TableHead>{l.columns.title}</TableHead>
                    <TableHead>{l.columns.language}</TableHead>
                    <TableHead>{l.columns.visibility}</TableHead>
                    <TableHead>{l.columns.scoring}</TableHead>
                    <TableHead>{l.columns.courses}</TableHead>
                    <TableHead>{l.columns.status}</TableHead>
                    <TableHead className="text-right">
                      {l.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="max-w-xs min-w-52">
                        <p className="truncate font-medium">{item.title}</p>
                        {item.description ? (
                          <p className="truncate text-xs text-muted-foreground">
                            {item.description}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {t.common.multiLang[item.language]}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={
                            item.visibility === "ASSIGNED_ONLY"
                              ? "border-info/30 bg-info-soft text-info"
                              : "bg-muted/40 text-foreground"
                          }
                        >
                          {t.assessments.visibilities[item.visibility]}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        <p className="text-sm">
                          {l.scoringSummary(
                            item.questionCount,
                            formatNum(item.totalPoints),
                            formatNum(item.passScore),
                            item.graded,
                          )}
                        </p>
                        {!item.graded ? (
                          <span className="text-xs text-muted-foreground">
                            {l.ungradedLabel}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {l.linkedCoursesCount(item.linkedCourseCount)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <CourseStatusBadge
                          status={item.status}
                          dict={t.courses}
                        />
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            aria-label={`${t.common.admin.edit} ${item.title}`}
                            onClick={() => setDrawerId(item.id)}
                          >
                            <Pencil aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                            aria-label={`${t.common.admin.delete} ${item.title}`}
                            onClick={() => setDeleting(item)}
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

      {drawerId !== null ? (
        <AssessmentEditDrawer
          key={drawerId}
          assessmentId={drawerId}
          onClose={() => setDrawerId(null)}
          onSaved={resource.reload}
          onManageAssignments={onManageAssignments}
        />
      ) : null}

      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={deleting ? l.deleteTitle(deleting.title) : ""}
        description={l.deleteHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/assessments/${deleting.id}`);
            toast.success(t.common.admin.deleted);
            if (resource.data?.items.length === 1 && list.page > 1) {
              list.setPage(list.page - 1);
            } else {
              resource.reload();
            }
          } catch (error) {
            if (isAxiosError(error) && error.response?.status === 409) {
              toast.error(l.hasAttemptsError);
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
