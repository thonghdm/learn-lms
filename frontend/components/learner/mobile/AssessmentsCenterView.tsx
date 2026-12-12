"use client";

import { ErrorState } from "@/components/ui/error-state";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { SectionLoading, InlineLoading } from "@/components/ui/loading";
import { getLocalizedApiError } from "@/lib/api-error";
import { LearningCenterShell } from "@/components/learner/LearningCenterShell";
import { useAssessmentsCenter } from "../assessments-center/useAssessmentsCenter";
import { AssessmentsCenterToolbar } from "./assessments-center/AssessmentsCenterToolbar";
import { AssessmentsTabPanel } from "./assessments-center/AssessmentsTabPanel";
import { HomeworkTabPanel } from "./assessments-center/HomeworkTabPanel";
import { HomeworkDetailSheet } from "../assessments-center/HomeworkDetailSheet";

export function AssessmentsCenterView() {
  const center = useAssessmentsCenter();
  const {
    sessionStatus,
    t,
    d,
    a,
    activeTab,
    setPage,
    pageSize,
    setPageSize,
    assessmentsData,
    homeworkData,
    loading,
    error,
    isRefreshing,
    reload,
    currentPagination,
    currentItemCount,
  } = center;

  return (
    <LearningCenterShell unreadNotifications={0}>
      <main aria-busy={loading} id="main-content" className="flex-1">
        <div className="container-page space-y-4 py-4 sm:py-8">
          <AssessmentsCenterToolbar {...center} />
          <InlineLoading active={isRefreshing} />
          {sessionStatus !== "authenticated" ||
          (loading && !assessmentsData && !homeworkData) ? (
            <SectionLoading variant="list" />
          ) : error ? (
            <ErrorState
              title={a.title}
              message={getLocalizedApiError(error, t, {
                fallback: d.common.loadError,
              })}
              onRetry={reload}
              retryLabel={d.common.retry}
            />
          ) : loading && currentItemCount === 0 ? null : activeTab ===
            "assessments" ? (
            <AssessmentsTabPanel {...center} />
          ) : (
            <HomeworkTabPanel {...center} />
          )}

          {!loading &&
            !error &&
            !currentItemCount &&
            (center.query ||
              (activeTab === "assessments"
                ? center.assessmentFilter
                : center.homeworkFilter) !== "ALL") && (
              <button
                type="button"
                className="min-h-11 text-sm font-semibold text-primary hover:underline"
                onClick={() => {
                  center.setQuery("");
                  if (activeTab === "assessments")
                    center.setAssessmentFilter("ALL");
                  else center.setHomeworkFilter("ALL");
                  setPage(1);
                }}
              >
                {d.catalog.clearFilters}
              </button>
            )}

          <PaginationBar
            disabled={loading}
            page={currentPagination.page}
            totalPages={currentPagination.totalPages}
            total={currentPagination.total}
            pageSize={pageSize}
            itemCount={currentItemCount}
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            ariaLabel={a.pagination}
          />
        </div>
      </main>
      <HomeworkDetailSheet {...center} />
    </LearningCenterShell>
  );
}
