"use client";

import { useState } from "react";
import { Eye, EyeOff, MessageSquareQuote, Star, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  AdminCoursePersonSummary,
  AdminCourseReviewsResponse,
} from "@/types/course-review";
import { panelClass } from "./BuilderUI";

const STAR_BAR_COLORS: Record<number, string> = {
  5: "bg-emerald-500",
  4: "bg-sky-500",
  3: "bg-amber-400",
  2: "bg-orange-500",
  1: "bg-rose-500",
};

const STAR_PILL_COLORS: Record<number, string> = {
  5: "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  4: "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
  3: "border-amber-500/35 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  2: "border-orange-500/35 bg-orange-500/12 text-orange-700 dark:text-orange-300",
  1: "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300",
};

function formatReviewerName(reviewer: AdminCoursePersonSummary): string {
  const full = [reviewer.firstName, reviewer.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ")
    .trim();
  return full || reviewer.username;
}

export function CourseReviewsTab({ courseId }: { courseId: string }) {
  const { t, intlTag } = useLocale();
  const r = t.courseReview.admin;

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [ratingFilter, setRatingFilter] = useState<number | null>(null);

  const queryParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (ratingFilter !== null) {
    queryParams.set("rating", String(ratingFilter));
  }

  const resource = useAdminResource<AdminCourseReviewsResponse>(
    `/admin/courses/${courseId}/reviews?${queryParams.toString()}`,
    { keepPreviousData: true },
  );
  const data = resource.data;

  const dateFormatter = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const handleToggleStarFilter = (star: number) => {
    setPage(1);
    setRatingFilter((current) => (current === star ? null : star));
  };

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
          <div className="space-y-1">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              {r.tabTitle}
            </h2>
            <p className="text-sm text-muted-foreground">{r.tabSubtitle}</p>
          </div>

          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div
              className={cn(
                panelClass,
                "border-amber-500/25 bg-gradient-to-br from-amber-500/[0.08] via-card to-card",
              )}
            >
              <p className="text-sm font-medium text-muted-foreground">
                {r.averageRating}
              </p>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="text-3xl font-bold tabular-nums text-foreground">
                  {data.summary.totalReviews > 0
                    ? data.summary.averageRating.toFixed(1)
                    : "0.0"}
                </span>
                <span className="text-sm font-medium text-muted-foreground">
                  / 5
                </span>
              </div>
              <div
                className="mt-2 flex items-center gap-0.5 text-amber-500"
                aria-hidden="true"
              >
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className="size-4"
                    fill={
                      data.summary.averageRating >= star - 0.25
                        ? "currentColor"
                        : "none"
                    }
                  />
                ))}
              </div>
            </div>

            <div
              className={cn(
                panelClass,
                "border-sky-500/25 bg-gradient-to-br from-sky-500/[0.07] via-card to-card",
              )}
            >
              <p className="text-sm font-medium text-muted-foreground">
                {r.totalReviews}
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                {data.summary.totalReviews}
              </p>
            </div>

            <div
              className={cn(
                panelClass,
                "border-violet-500/25 bg-gradient-to-br from-violet-500/[0.07] via-card to-card",
              )}
            >
              <p className="text-sm font-medium text-muted-foreground">
                {r.anonymousReviews}
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                {data.summary.anonymousCount}
              </p>
            </div>
          </div>

          {/* Rating Distribution + Star Filter */}
          <div className={panelClass}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {r.distributionTitle}
              </h3>
              {ratingFilter !== null ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPage(1);
                    setRatingFilter(null);
                  }}
                >
                  {r.clearFilter}
                </Button>
              ) : null}
            </div>

            <div className="space-y-2">
              {([5, 4, 3, 2, 1] as const).map((star) => {
                const count =
                  data.summary.distribution[
                    String(star) as keyof typeof data.summary.distribution
                  ] ?? 0;
                const percent =
                  data.summary.totalReviews > 0
                    ? Math.round((count / data.summary.totalReviews) * 100)
                    : 0;
                const active = ratingFilter === star;
                return (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={active}
                    aria-label={r.filterByStar(star)}
                    onClick={() => handleToggleStarFilter(star)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active ? "bg-accent/70 ring-1 ring-primary/40" : "",
                    )}
                  >
                    <Badge
                      variant="outline"
                      className={cn(
                        "w-14 shrink-0 justify-center text-xs font-bold tabular-nums",
                        STAR_PILL_COLORS[star],
                      )}
                    >
                      {r.starRowLabel(star)}
                    </Badge>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          STAR_BAR_COLORS[star],
                        )}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="w-20 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                      {count} ({percent}%)
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reviews List */}
          {data.items.length === 0 ? (
            <EmptyState
              size="sm"
              icon={MessageSquareQuote}
              title={r.emptyTitle}
              description={
                ratingFilter !== null
                  ? r.emptyFilteredDescription
                  : r.emptyDescription
              }
              action={
                ratingFilter !== null ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPage(1);
                      setRatingFilter(null);
                    }}
                  >
                    {r.clearFilter}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              <p className="text-xs font-medium text-muted-foreground">
                {r.reviewsCount(data.pagination.total)}
              </p>

              <div className="space-y-3">
                {data.items.map((item) => {
                  const isAnon = item.anonymous || !item.reviewer;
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
                              <EyeOff aria-hidden="true" className="size-4" />
                            ) : (
                              <User aria-hidden="true" className="size-4" />
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-semibold text-foreground">
                                {isAnon || !item.reviewer
                                  ? r.anonymousReviewer
                                  : formatReviewerName(item.reviewer)}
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
                                {isAnon ? r.anonymousBadge : r.publicBadge}
                              </Badge>
                            </div>
                            {!isAnon && item.reviewer ? (
                              <p className="truncate text-xs text-muted-foreground">
                                {[
                                  item.reviewer.employeeCode,
                                  item.reviewer.email,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              "gap-1 px-2.5 py-0.5 text-xs font-bold tabular-nums",
                              STAR_PILL_COLORS[item.rating] ??
                                STAR_PILL_COLORS[3],
                            )}
                          >
                            <Star
                              aria-hidden="true"
                              className="size-3 fill-current"
                            />
                            {item.rating} / 5
                          </Badge>
                          <time
                            dateTime={item.updatedAt}
                            className="text-xs text-muted-foreground"
                          >
                            {dateFormatter.format(new Date(item.updatedAt))}
                          </time>
                        </div>
                      </div>

                      {item.comment ? (
                        <p className="whitespace-pre-wrap rounded-xl bg-muted/25 px-3.5 py-2.5 text-sm leading-relaxed text-foreground/90">
                          {item.comment}
                        </p>
                      ) : (
                        <p className="text-xs italic text-muted-foreground">
                          {r.noComment}
                        </p>
                      )}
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
                ariaLabel={r.paginationAriaLabel}
                onPageChange={setPage}
                onPageSizeChange={(nextSize) => {
                  setPage(1);
                  setPageSize(nextSize);
                }}
              />
            </div>
          )}
        </div>
      ) : null}
    </EnterpriseState>
  );
}
