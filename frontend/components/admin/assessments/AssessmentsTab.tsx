"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import {
  CornerDownRight,
  List,
  MoreVertical,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ExpandToggleButton } from "@/components/ui/expand-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { courseStatuses } from "@/lib/admin-course-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import {
  ASSESSMENT_VISIBILITIES,
  type Assessment,
  type AssessmentPlacement,
  type AssessmentsPageResponse,
} from "@/types/admin-assessments";
import { AssessmentEditDrawer } from "./AssessmentEditDrawer";

function formatYmd(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}/${m}/${d}`;
}

const PLACEMENT_STYLES: Record<AssessmentPlacement, string> = {
  SESSION:
    "border-sky-500/20 bg-sky-500/12 text-sky-700 dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-sky-300",
  CHAPTER:
    "border-sky-500/20 bg-sky-500/12 text-sky-700 dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-sky-300",
  PRE_COURSE:
    "border-purple-500/20 bg-purple-500/12 text-purple-700 dark:border-purple-400/25 dark:bg-purple-500/20 dark:text-purple-300",
  POST_COURSE:
    "border-emerald-500/20 bg-emerald-500/12 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/20 dark:text-emerald-300",
};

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
  const [drawerId, setDrawerId] = useState<string | "new" | null>(null);
  const [nowTs] = useState(() => Date.now());
  const [deleting, setDeleting] = useState<Assessment | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    status,
    visibility,
  });
  const resource = useAdminResource<AssessmentsPageResponse>(
    `/admin/assessments?${params}`,
    { keepPreviousData: true },
  );
  const formatNum = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 2 }).format(n);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
        <Button onClick={() => setDrawerId("new")} className="rounded-xl">
          <Plus aria-hidden="true" />
          {l.createButton}
        </Button>
      </div>

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={8}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-x-auto rounded-xl border bg-card">
              <Table className="border-separate border-spacing-0">
                <TableHeader>
                  <TableRow className="bg-muted/35 hover:bg-muted/35">
                    <TableHead className="min-w-64 pl-4">
                      {l.columns.title}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.questions}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.passScore}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.status}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.visibility}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.createdAt}
                    </TableHead>
                    <TableHead className="whitespace-nowrap">
                      {l.columns.updatedAt}
                    </TableHead>
                    <TableHead className="sticky right-0 z-10 whitespace-nowrap border-l bg-muted/80 pr-4 text-right backdrop-blur-xs">
                      {l.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((item) => {
                    const links = item.courseLinks ?? [];
                    const hasLinks = links.length > 0;
                    const isExpanded = Boolean(expandedIds[item.id]);

                    return (
                      <Fragment key={item.id}>
                        <TableRow className="group">
                          <TableCell className="max-w-sm pl-4">
                            <div className="flex items-center gap-2.5">
                              {hasLinks ? (
                                <ExpandToggleButton
                                  expanded={isExpanded}
                                  aria-label={
                                    isExpanded ? l.collapseLinks : l.expandLinks
                                  }
                                  onClick={() => toggleExpand(item.id)}
                                />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="inline-block size-5 shrink-0"
                                />
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  hasLinks
                                    ? toggleExpand(item.id)
                                    : setDrawerId(item.id)
                                }
                                title={item.title}
                                className="min-w-0 truncate text-left text-sm font-medium text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {item.title}
                              </button>

                              {hasLinks ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(item.id)}
                                  className="inline-flex shrink-0 items-center whitespace-nowrap rounded-md border border-sky-500/20 bg-sky-500/12 px-2 py-0.5 text-[11px] font-medium text-sky-700 transition-colors hover:bg-sky-500/20 dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-sky-300"
                                >
                                  {l.linkedBadge(links.length)}
                                </button>
                              ) : null}
                            </div>
                          </TableCell>

                          <TableCell className="whitespace-nowrap tabular-nums text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5 text-sm">
                              <List
                                aria-hidden="true"
                                className="size-3.5 text-muted-foreground/70"
                              />
                              {item.questionCount}
                            </span>
                          </TableCell>

                          <TableCell className="whitespace-nowrap text-sm tabular-nums text-foreground">
                            {item.graded ? (
                              formatNum(item.passScore)
                            ) : (
                              <span className="text-xs text-muted-foreground">
                                {l.ungradedLabel}
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <CourseStatusBadge
                                status={item.status}
                                dict={t.courses}
                              />
                              {item.status === "PUBLISHED" &&
                              item.availableFrom &&
                              new Date(item.availableFrom).getTime() >
                                nowTs ? (
                                <span className="inline-flex items-center rounded-md border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                                  {t.courseBuilder.homeworkStudio.schedule.badge(
                                    new Intl.DateTimeFormat(intlTag, {
                                      dateStyle: "short",
                                      timeStyle: "short",
                                    }).format(new Date(item.availableFrom)),
                                  )}
                                </span>
                              ) : null}
                            </div>
                          </TableCell>

                          <TableCell className="whitespace-nowrap">
                            {hasLinks ? (
                              <span className="inline-flex items-center whitespace-nowrap rounded-md border border-amber-500/25 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/20 dark:text-amber-300">
                                {l.byCourseVisibility}
                              </span>
                            ) : item.visibility === "ASSIGNED_ONLY" ? (
                              <span className="inline-flex items-center whitespace-nowrap rounded-md border border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                                {t.assessments.visibilities.ASSIGNED_ONLY}
                              </span>
                            ) : (
                              <span className="inline-flex items-center whitespace-nowrap rounded-md border border-sky-500/20 bg-sky-500/12 px-2.5 py-0.5 text-xs font-medium text-sky-700 dark:border-sky-400/25 dark:bg-sky-500/20 dark:text-sky-300">
                                {t.assessments.visibilities.PUBLIC}
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                            {formatYmd(item.createdAt)}
                          </TableCell>

                          <TableCell className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                            {formatYmd(item.updatedAt)}
                          </TableCell>

                          <TableCell className="sticky right-0 z-10 whitespace-nowrap border-l bg-card pr-4 text-right shadow-[-6px_0_10px_-8px_rgba(0,0,0,0.12)] group-hover:bg-muted">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="outline"
                                className="size-8 rounded-full bg-card text-muted-foreground hover:border-primary/40 hover:text-primary"
                                aria-label={`${t.common.admin.edit} ${item.title}`}
                                onClick={() => setDrawerId(item.id)}
                              >
                                <Pencil
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                              </Button>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="outline"
                                    className="size-8 rounded-full bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                                    aria-label={`${l.columns.actions} ${item.title}`}
                                  >
                                    <MoreVertical
                                      aria-hidden="true"
                                      className="size-3.5"
                                    />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onClick={() => onManageAssignments(item.id)}
                                  >
                                    <UserPlus
                                      aria-hidden="true"
                                      className="size-4"
                                    />
                                    {l.manageAssignments}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => setDeleting(item)}
                                  >
                                    <Trash2
                                      aria-hidden="true"
                                      className="size-4"
                                    />
                                    {t.common.admin.delete}
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>

                        {hasLinks && isExpanded ? (
                          <TableRow className="bg-muted/25 hover:bg-muted/25">
                            <TableCell colSpan={8} className="py-2.5 pl-12 pr-4">
                              <ul className="space-y-1.5">
                                {links.map((link) => (
                                  <li
                                    key={link.id}
                                    className="flex flex-wrap items-center gap-2 text-xs"
                                  >
                                    <CornerDownRight
                                      aria-hidden="true"
                                      className="size-3.5 shrink-0 text-muted-foreground/70"
                                    />
                                    <span
                                      className={cn(
                                        "inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[11px] font-medium",
                                        PLACEMENT_STYLES[link.placement],
                                      )}
                                    >
                                      {l.placementShort[link.placement]}
                                    </span>
                                    <Link
                                      href={`/admin/courses/${link.course.id}`}
                                      className="font-medium text-foreground/90 hover:text-primary hover:underline"
                                    >
                                      {link.course.title}
                                      {link.chapter ? (
                                        <span className="font-normal text-muted-foreground">
                                          {" "}
                                          ({link.chapter.title})
                                        </span>
                                      ) : null}
                                    </Link>
                                  </li>
                                ))}
                              </ul>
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
