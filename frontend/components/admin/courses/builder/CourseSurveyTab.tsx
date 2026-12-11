"use client";

import { useState } from "react";
import { ClipboardList, Eye, EyeOff, FileSpreadsheet, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  AdminCoursePersonSummary,
  AdminCourseSurveyReportResponse,
} from "@/types/course-review";
import { panelClass } from "./BuilderUI";

function formatPersonName(person: AdminCoursePersonSummary): string {
  const full = [person.firstName, person.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ")
    .trim();
  return full || person.username;
}

export function CourseSurveyTab({ courseId }: { courseId: string }) {
  const { t, locale, intlTag } = useLocale();
  const s = t.courseSurvey.admin;

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });

  const resource = useAdminResource<AdminCourseSurveyReportResponse>(
    `/admin/courses/${courseId}/survey-responses?${queryParams.toString()}`,
    { keepPreviousData: true },
  );
  const data = resource.data;

  const dateFormatter = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const templateTitle = data?.attachedTemplate
    ? resolveMultiLang(data.attachedTemplate.nameI18n, locale)
    : "";

  return (
    <EnterpriseState
      skeletonVariant="detail"
      loading={resource.loading}
        isRefreshing={resource.isRefreshing}
      error={resource.error}
      retry={resource.reload}
    >
      {data ? (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {s.tabTitle}
              </h2>
              <p className="text-sm text-muted-foreground">{s.tabSubtitle}</p>
            </div>
            {data.attachedTemplate ? (
              <Badge
                variant="outline"
                className="gap-1.5 border-indigo-500/35 bg-indigo-500/12 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300"
              >
                <ClipboardList aria-hidden="true" className="size-3.5" />
                <span>
                  {s.attachedTemplateLabel}: {templateTitle}
                </span>
              </Badge>
            ) : (
              <Badge
                variant="outline"
                className="border-border bg-muted/60 px-3 py-1 text-xs font-medium text-muted-foreground"
              >
                {s.notAttachedBadge}
              </Badge>
            )}
          </div>

          {!data.attachedTemplate && data.summary.totalResponses === 0 ? (
            <EmptyState
              size="sm"
              icon={FileSpreadsheet}
              title={s.notAttachedTitle}
              description={s.notAttachedDescription}
            />
          ) : (
            <>
              {/* KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div
                  className={cn(
                    panelClass,
                    "border-indigo-500/25 bg-gradient-to-br from-indigo-500/[0.08] via-card to-card",
                  )}
                >
                  <p className="text-sm font-medium text-muted-foreground">
                    {s.totalResponses}
                  </p>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                    {data.summary.totalResponses}
                  </p>
                </div>

                <div
                  className={cn(
                    panelClass,
                    "border-violet-500/25 bg-gradient-to-br from-violet-500/[0.07] via-card to-card",
                  )}
                >
                  <p className="text-sm font-medium text-muted-foreground">
                    {s.anonymousResponses}
                  </p>
                  <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                    {data.summary.anonymousCount}
                  </p>
                </div>

                <div
                  className={cn(
                    panelClass,
                    "border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.07] via-card to-card",
                  )}
                >
                  <p className="text-sm font-medium text-muted-foreground">
                    {s.attachedTemplateLabel}
                  </p>
                  <p className="mt-2 truncate text-base font-semibold text-foreground">
                    {templateTitle || s.notAttachedBadge}
                  </p>
                  {data.attachedTemplate ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {s.questionCountLabel(
                        data.attachedTemplate.questions.length,
                      )}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Per-question Stats */}
              {data.questionStats.length > 0 ? (
                <div className={panelClass}>
                  <h3 className="mb-4 text-sm font-semibold text-foreground">
                    {s.questionSummaryTitle}
                  </h3>
                  <div className="space-y-4">
                    {data.questionStats.map((stat, idx) => (
                      <div
                        key={stat.questionId}
                        className="space-y-2.5 rounded-xl border border-border/75 bg-muted/15 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-foreground">
                            {idx + 1}. {stat.prompt}
                          </p>
                          <div className="flex items-center gap-2">
                            {stat.averageScore !== null ? (
                              <Badge
                                variant="outline"
                                className="border-amber-500/35 bg-amber-500/12 text-xs font-bold tabular-nums text-amber-700 dark:text-amber-300"
                              >
                                {s.averageScoreLabel(
                                  stat.averageScore.toFixed(1),
                                  stat.type === "RATING" ? 5 : 10,
                                )}
                              </Badge>
                            ) : null}
                            <Badge
                              variant="outline"
                              className="border-indigo-500/30 bg-indigo-500/10 text-xs font-semibold tabular-nums text-indigo-700 dark:text-indigo-300"
                            >
                              {s.answeredCountLabel(stat.answerCount)}
                            </Badge>
                          </div>
                        </div>

                        {stat.optionCounts ? (
                          <div className="space-y-1.5 pt-1">
                            {Object.entries(stat.optionCounts).map(
                              ([opt, count]) => {
                                const pct =
                                  stat.answerCount > 0
                                    ? Math.round(
                                        (count / stat.answerCount) * 100,
                                      )
                                    : 0;
                                return (
                                  <div
                                    key={opt}
                                    className="flex items-center gap-3 text-xs"
                                  >
                                    <span className="w-40 shrink-0 truncate font-medium text-foreground">
                                      {opt}
                                    </span>
                                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                      <div
                                        className="h-full rounded-full bg-indigo-500 transition-all"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="w-16 shrink-0 text-right tabular-nums text-muted-foreground">
                                      {count} ({pct}%)
                                    </span>
                                  </div>
                                );
                              },
                            )}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Individual Responses */}
              {data.items.length === 0 ? (
                <EmptyState
                  size="sm"
                  icon={ClipboardList}
                  title={s.emptyResponsesTitle}
                  description={s.emptyResponsesDescription}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      {s.responsesListTitle}
                    </h3>
                    <span className="text-xs font-medium text-muted-foreground">
                      {s.responsesCount(data.pagination.total)}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {data.items.map((item) => {
                      const isAnon = item.anonymous || !item.respondent;
                      return (
                        <article
                          key={item.id}
                          className="space-y-3 rounded-xl border bg-card p-4 shadow-xs sm:p-5"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <span
                                className={cn(
                                  "flex size-9 shrink-0 items-center justify-center rounded-full border",
                                  isAnon
                                    ? "border-violet-500/30 bg-violet-500/12 text-violet-600 dark:text-violet-300"
                                    : "border-sky-500/30 bg-sky-500/12 text-sky-600 dark:text-sky-300",
                                )}
                              >
                                {isAnon ? (
                                  <EyeOff
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                ) : (
                                  <User aria-hidden="true" className="size-4" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-semibold text-foreground">
                                    {isAnon || !item.respondent
                                      ? s.anonymousRespondent
                                      : formatPersonName(item.respondent)}
                                  </p>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "gap-1 px-2 py-0 text-[10px] font-semibold",
                                      isAnon
                                        ? "border-violet-500/35 bg-violet-500/12 text-violet-700 dark:text-violet-300"
                                        : "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
                                    )}
                                  >
                                    {isAnon ? (
                                      <EyeOff
                                        aria-hidden="true"
                                        className="size-2.5"
                                      />
                                    ) : (
                                      <Eye
                                        aria-hidden="true"
                                        className="size-2.5"
                                      />
                                    )}
                                    {isAnon ? s.anonymousBadge : s.publicBadge}
                                  </Badge>
                                </div>
                                {!isAnon && item.respondent ? (
                                  <p className="truncate text-xs text-muted-foreground">
                                    {[
                                      item.respondent.employeeCode,
                                      item.respondent.email,
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                ) : null}
                              </div>
                            </div>

                            <time
                              dateTime={item.updatedAt}
                              className="text-xs text-muted-foreground"
                            >
                              {dateFormatter.format(new Date(item.updatedAt))}
                            </time>
                          </div>

                          <dl className="grid gap-2.5 rounded-xl bg-muted/20 p-3.5 sm:grid-cols-2">
                            {item.answers.map((ans) => (
                              <div
                                key={ans.questionId}
                                className="space-y-0.5 rounded-lg border border-border/50 bg-card/80 px-3 py-2"
                              >
                                <dt className="text-xs font-medium text-muted-foreground">
                                  {ans.prompt || ans.questionId}
                                </dt>
                                <dd className="text-xs font-semibold text-foreground">
                                  {Array.isArray(ans.value)
                                    ? ans.value.join(", ")
                                    : String(ans.value)}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </article>
                      );
                    })}
                  </div>

                  <PaginationBar
                    disabled={resource.loading}
                    page={data.pagination.page}
                    totalPages={data.pagination.totalPages}
                    total={data.pagination.total}
                    pageSize={pageSize}
                    pageSizeOptions={[10, 20, 50]}
                    itemCount={data.items.length}
                    ariaLabel={s.paginationAriaLabel}
                    onPageChange={setPage}
                    onPageSizeChange={(nextSize) => {
                      setPage(1);
                      setPageSize(nextSize);
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </EnterpriseState>
  );
}
