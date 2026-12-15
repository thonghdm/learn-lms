"use client";

import { useState } from "react";
import {
  Eye,
  EyeOff,
  MessageSquareQuote,
  ShieldAlert,
  Star,
  User,
} from "lucide-react";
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
  5: "bg-success",
  4: "bg-info",
  3: "bg-warning",
  2: "bg-warning/75",
  1: "bg-destructive",
};

const STAR_PILL_COLORS: Record<number, string> = {
  5: "border-success/35 bg-success-soft text-success",
  4: "border-info/35 bg-info-soft text-info",
  3: "border-warning/35 bg-warning-soft text-warning",
  2: "border-warning/35 bg-warning-soft text-warning",
  1: "border-destructive/35 bg-destructive-soft text-destructive",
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

          {data.privacy?.anonymousSuppressed ||
          data.privacy?.listAnonymousSuppressed ||
          data.privacy?.distributionSuppressed ? (
            <div
              role="status"
              className="flex items-start gap-2.5 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-xs font-medium text-foreground"
            >
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-warning"
              />
              <span>
                {r.suppressedBanner(data.privacy.minimumCohortSize)}
              </span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className={panelClass}>
              <p className="text-sm font-medium text-muted-foreground">
                {r.averageRating}
              </p>
              <div className="mt-2 flex items-baseline gap-2.5">
                <span className="text-3xl font-bold tabular-nums text-foreground">
                  {data.summary.averageRating === null
                    ? r.suppressedValue
                    : data.summary.totalReviews
                      ? data.summary.averageRating.toFixed(1)
                      : "0.0"}
                </span>
                {data.summary.averageRating !== null ? (
                  <span className="text-sm font-medium text-muted-foreground">
                    / 5
                  </span>
                ) : null}
              </div>
              {data.summary.averageRating !== null ? (
                <div
                  className="mt-2 flex items-center gap-0.5 text-warning"
                  aria-hidden="true"
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      className="size-4"
                      fill={
                        (data.summary.averageRating ?? 0) >= star - 0.25
                          ? "currentColor"
                          : "none"
                      }
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div className={panelClass}>
              <p className="text-sm font-medium text-muted-foreground">
                {r.totalReviews}
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                {data.summary.totalReviews === null
                  ? r.suppressedValue
                  : data.summary.totalReviews}
              </p>
            </div>

            <div className={panelClass}>
              <p className="text-sm font-medium text-muted-foreground">
                {r.anonymousReviews}
              </p>
              <p className="mt-2 text-3xl font-bold tabular-nums text-foreground">
                {data.summary.anonymousCount === null
                  ? r.suppressedValue
                  : data.summary.anonymousCount}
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

            {data.summary.distribution === null ? (
              <p className="text-sm text-muted-foreground">
                {r.distributionSuppressed}
              </p>
            ) : (
              <div className="space-y-2">
                {([5, 4, 3, 2, 1] as const).map((star) => {
                  const count =
                    data.summary.distribution?.[
                      String(star) as keyof NonNullable<
                        typeof data.summary.distribution
                      >
                    ] ?? 0;
                  const totalForPercent = data.summary.totalReviews ?? 0;
                  const percent =
                    totalForPercent > 0
                      ? Math.round((count / totalForPercent) * 100)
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
                        "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                        active
                          ? "bg-accent text-accent-foreground ring-1 ring-inset ring-accent-foreground/65"
                          : "",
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
                            "h-full rounded-full transition-[width]",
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
            )}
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
                {data.items.map((item, index) => {
                  const isAnon = item.anonymous || !item.reviewer;
                  return (
                    <article
                      key={item.id ?? `anon-review-${index}`}
                      className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-full border",
                              isAnon
                                ? "border-border bg-muted text-muted-foreground"
                                : "border-info/30 bg-info-soft text-info",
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
                                variant={isAnon ? "secondary" : "info"}
                                className="gap-1 px-2 py-0 text-[11px] font-semibold"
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
                          {item.updatedAt ? (
                            <time
                              dateTime={item.updatedAt}
                              className="text-xs text-muted-foreground"
                            >
                              {dateFormatter.format(new Date(item.updatedAt))}
                            </time>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {r.timestampHidden}
                            </span>
                          )}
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
                disabled={resource.loading || resource.isRefreshing}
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
