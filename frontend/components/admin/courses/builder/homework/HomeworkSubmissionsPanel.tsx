"use client";

import { useRef, useEffect, useMemo, useState } from "react";
import {
  Download,
  FileSpreadsheet,
  Search,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { downloadCourseHomeworkFile } from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { CourseBuilderDetail } from "@/types/admin-course-builder";
import type {
  AdminHomeworkAssignment,
  AdminHomeworkSubmissionsResponse,
  HomeworkReportStatus,
} from "@/types/course-homework";
import { HomeworkReviewDrawer } from "./HomeworkReviewDrawer";

type StatusFilter = "ALL" | HomeworkReportStatus;

const STATUS_PILLS: StatusFilter[] = [
  "ALL",
  "SUBMITTED",
  "RETURNED",
  "APPROVED",
  "FAILED",
  "NOT_SUBMITTED",
];

function badgeVariant(status: HomeworkReportStatus) {
  if (status === "APPROVED") return "success" as const;
  if (status === "RETURNED") return "warning" as const;
  if (status === "FAILED") return "destructive" as const;
  if (status === "SUBMITTED") return "info" as const;
  return "secondary" as const;
}

export function HomeworkSubmissionsPanel({
  course,
  initialAssignmentId = "ALL",
  onCountsChange,
}: {
  course: CourseBuilderDetail;
  initialAssignmentId?: string;
  onCountsChange?: (pendingCount: number) => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const hw = t.courseBuilder.homeworkStudio;
  const list = useListPage();
  const debouncedSearch = useDebouncedValue(list.search);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [assignmentFilter, setAssignmentFilter] = useState(initialAssignmentId);
  const [orgUnitFilter, setOrgUnitFilter] = useState("ALL");
  const [exportingCsv, setExportingCsv] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [reviewIndex, setReviewIndex] = useState<number | null>(null);

  const assignmentsResource = useAdminResource<{
    items: AdminHomeworkAssignment[];
  }>(`/admin/courses/${course.id}/homework/assignments`);
  const courseAssignments = useMemo(
    () => assignmentsResource.data?.items ?? [],
    [assignmentsResource.data],
  );

  const queryParams = useMemo(() => {
    const params = new URLSearchParams({
      page: String(list.page),
      pageSize: String(list.pageSize),
    });
    if (assignmentFilter !== "ALL") params.set("assignmentId", assignmentFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (orgUnitFilter !== "ALL") params.set("orgUnitId", orgUnitFilter);
    return params;
  }, [
    assignmentFilter,
    debouncedSearch,
    list.page,
    list.pageSize,
    orgUnitFilter,
    statusFilter,
  ]);

  const resource = useAdminResource<AdminHomeworkSubmissionsResponse>(
    `/admin/courses/${course.id}/homework/submissions?${queryParams.toString()}`,
    { keepPreviousData: true },
  );

  const counts = resource.data?.counts;
  const pendingCount = counts?.SUBMITTED ?? 0;
  const approvedCount = counts?.APPROVED ?? 0;
  const totalCount = counts?.total ?? 0;
  const submittedAny =
    (counts?.SUBMITTED ?? 0) +
    (counts?.RETURNED ?? 0) +
    (counts?.APPROVED ?? 0) +
    (counts?.FAILED ?? 0);

  useEffect(() => {
    if (counts && onCountsChange) {
      onCountsChange(counts.SUBMITTED);
    }
  }, [counts, onCountsChange]);

  const items = useMemo(() => resource.data?.items ?? [], [resource.data]);
  const reviewableRows = useMemo(
    () => items.filter((row) => row.submission?.currentAttempt),
    [items],
  );

  const openReviewForRow = (rowSubmissionId: string) => {
    const idx = reviewableRows.findIndex(
      (candidate) => candidate.submission?.id === rowSubmissionId,
    );
    if (idx >= 0) setReviewIndex(idx);
  };

  const openQuickReview = () => {
    const firstPending = reviewableRows.findIndex(
      (candidate) => candidate.status === "SUBMITTED",
    );
    if (firstPending >= 0) {
      setReviewIndex(firstPending);
      return;
    }
    setStatusFilter("SUBMITTED");
    list.setPage(1);
  };

  const buildFilterQuery = () => {
    const params = new URLSearchParams();
    if (assignmentFilter !== "ALL") params.set("assignmentId", assignmentFilter);
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (orgUnitFilter !== "ALL") params.set("orgUnitId", orgUnitFilter);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  };

  const exportingCsvLock = useRef(false);
  const handleExportCsv = async () => {
    if (exportingCsvLock.current) return;
    exportingCsvLock.current = true;
    setExportingCsv(true);
    try {
      await downloadCourseHomeworkFile(
        `/admin/courses/${course.id}/homework/submissions/export${buildFilterQuery()}`,
        undefined,
        `homework-submissions-${course.code || course.id.slice(0, 8)}.csv`,
      );
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      exportingCsvLock.current = false;
      setExportingCsv(false);
    }
  };

  const downloadingZipLock = useRef(false);
  const handleDownloadBulk = async () => {
    if (downloadingZipLock.current) return;
    downloadingZipLock.current = true;
    setDownloadingZip(true);
    try {
      await downloadCourseHomeworkFile(
        `/admin/courses/${course.id}/homework/submissions/download-bulk${buildFilterQuery()}`,
        undefined,
        `homework-submissions-${course.code || course.id.slice(0, 8)}.zip`,
      );
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      downloadingZipLock.current = false;
      setDownloadingZip(false);
    }
  };

  return (
    <div className="space-y-4">
      {!course.homeworkEnabled ? (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
          {hw.submissions.disabledBanner}
        </div>
      ) : null}

      <div className="rounded-xl border bg-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{hw.submissions.title}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {hw.submissions.subtitle}
            </p>
          </div>
          {pendingCount > 0 ? (
            <Button type="button" size="sm" onClick={openQuickReview}>
              <Sparkles aria-hidden="true" className="size-4" />
              {hw.submissions.quickReview(pendingCount)}
            </Button>
          ) : null}
        </div>

        {totalCount > 0 ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {hw.submissions.progressSummary(
                  approvedCount,
                  totalCount,
                  pendingCount,
                )}
              </span>
              <span className="tabular-nums font-medium">
                {Math.round((approvedCount / totalCount) * 100)}%
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{
                  width: `${Math.min(100, (approvedCount / totalCount) * 100)}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {STATUS_PILLS.map((key) => {
            const count =
              key === "ALL" ? totalCount : (counts?.[key] ?? 0);
            const active = statusFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setStatusFilter(key);
                  list.setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                }`}
              >
                <span>
                  {key === "ALL" ? hw.statuses.ALL : hw.statuses[key]}
                </span>
                <span className="tabular-nums font-semibold">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              className="h-10 pl-9"
              aria-label={hw.submissions.searchPlaceholder}
              placeholder={hw.submissions.searchPlaceholder}
              value={list.search}
              onChange={(event) => list.setSearch(event.target.value)}
            />
          </div>

          {courseAssignments.length > 1 ? (
            <div className="w-full shrink-0 lg:w-52">
              <Select
                value={assignmentFilter}
                onValueChange={(next) => {
                  setAssignmentFilter(next);
                  list.setPage(1);
                }}
              >
                <SelectTrigger
                  className="h-10 w-full"
                  aria-label={hw.multi.assignmentFilter}
                >
                  <SelectValue placeholder={hw.multi.allAssignments} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    {hw.multi.allAssignments}
                  </SelectItem>
                  {courseAssignments.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.assignmentKey === "legacy-default"
                        ? hw.multi.defaultLabel
                        : item.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <div className="w-full shrink-0 lg:w-52">
            <Select
              value={orgUnitFilter}
              onValueChange={(next) => {
                setOrgUnitFilter(next);
                list.setPage(1);
              }}
            >
              <SelectTrigger
                className="h-10 w-full"
                aria-label={hw.submissions.orgUnitFilter}
              >
                <SelectValue placeholder={hw.submissions.allOrgUnits} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">
                  {hw.submissions.allOrgUnits}
                </SelectItem>
                {(resource.data?.orgUnits ?? []).map((unit) => (
                  <SelectItem key={unit.id} value={unit.id}>
                    {resolveMultiLang(unit.nameI18n, locale)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <ButtonLoading
              type="button"
              variant="outline"
              className="h-10"
              disabled={downloadingZip || submittedAny === 0}
              loading={downloadingZip}
              loadingText={t.common.loading.downloading}
              onClick={() => void handleDownloadBulk()}
            >
              <Download aria-hidden="true" className="size-4" />
              {hw.submissions.downloadBulk}
            </ButtonLoading>
            <ButtonLoading
              type="button"
              variant="outline"
              className="h-10"
              disabled={exportingCsv || totalCount === 0}
              loading={exportingCsv}
              loadingText={t.common.loading.exporting}
              onClick={() => void handleExportCsv()}
            >
              <FileSpreadsheet aria-hidden="true" className="size-4" />
              {hw.submissions.exportCsv}
            </ButtonLoading>
          </div>
        </div>

        <EnterpriseState
          loading={resource.loading}
          isRefreshing={resource.isRefreshing}
          error={resource.error}
          retry={resource.reload}
        >
          {items.length === 0 ? (
            <p className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
              {hw.submissions.empty}
            </p>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{hw.submissions.columns.learner}</TableHead>
                      <TableHead>{hw.submissions.columns.orgUnit}</TableHead>
                      <TableHead>{hw.submissions.columns.status}</TableHead>
                      <TableHead>
                        {hw.submissions.columns.submittedAt}
                      </TableHead>
                      <TableHead className="text-right">
                        {hw.submissions.columns.action}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((row) => {
                      const attempt = row.submission?.currentAttempt ?? null;
                      return (
                        <TableRow
                          key={`${row.assignment.id}-${row.learner.id}`}
                        >
                          <TableCell className="min-w-44">
                            <p className="font-medium">
                              {userName(row.learner)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {row.learner.employeeCode ?? row.learner.username}
                              {courseAssignments.length > 1
                                ? ` · ${
                                    row.assignment.assignmentKey ===
                                    "legacy-default"
                                      ? hw.multi.defaultLabel
                                      : row.assignment.title
                                  }`
                                : ""}
                            </p>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.learner.orgUnit
                              ? resolveMultiLang(
                                  row.learner.orgUnit.nameI18n,
                                  locale,
                                )
                              : t.common.admin.none}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={badgeVariant(row.status)}>
                                {hw.statuses[row.status]}
                              </Badge>
                              {attempt && attempt.attemptNumber > 1 ? (
                                <Badge variant="outline" className="text-[11px]">
                                  {t.courseHomework.attempt(
                                    attempt.attemptNumber,
                                  )}
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                            {attempt
                              ? new Intl.DateTimeFormat(intlTag, {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                }).format(new Date(attempt.submittedAt))
                              : t.common.admin.none}
                          </TableCell>
                          <TableCell className="text-right">
                            {row.submission?.currentAttempt ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={
                                  row.status === "SUBMITTED"
                                    ? "default"
                                    : "outline"
                                }
                                onClick={() =>
                                  openReviewForRow(row.submission!.id)
                                }
                              >
                                {row.status === "SUBMITTED"
                                  ? hw.submissions.reviewButton
                                  : hw.submissions.viewButton}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {t.common.admin.none}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
              {resource.data ? (
                <EnterprisePagination
                  disabled={resource.loading}
                  pagination={resource.data.pagination}
                  onPage={list.setPage}
                  onSize={list.setPageSize}
                />
              ) : null}
            </>
          )}
        </EnterpriseState>
      </div>

      {reviewIndex !== null && reviewableRows[reviewIndex] ? (
        <HomeworkReviewDrawer
          key={reviewableRows[reviewIndex].submission?.id}
          courseId={course.id}
          rows={reviewableRows}
          activeIndex={reviewIndex}
          onSelectIndex={setReviewIndex}
          onClose={() => setReviewIndex(null)}
          onReviewed={resource.reload}
        />
      ) : null}
    </div>
  );
}
