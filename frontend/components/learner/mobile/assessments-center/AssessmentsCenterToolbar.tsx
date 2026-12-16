import { Search } from "lucide-react";
import { StatusFilter } from "../../assessments-center/StatusFilter";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { AssessmentsCenterState } from "../../assessments-center/useAssessmentsCenter";

export function AssessmentsCenterToolbar({
  t,
  a,
  hw,
  activeTab,
  assessmentFilter,
  setAssessmentFilter,
  homeworkFilter,
  setHomeworkFilter,
  query,
  setQuery,
  setPage,
  switchMainTab,
  aCounts,
  hwCounts,
  assessmentTabs,
  homeworkTabs,
}: Pick<
  AssessmentsCenterState,
  | "t"
  | "a"
  | "hw"
  | "activeTab"
  | "assessmentFilter"
  | "setAssessmentFilter"
  | "homeworkFilter"
  | "setHomeworkFilter"
  | "query"
  | "setQuery"
  | "setPage"
  | "switchMainTab"
  | "aCounts"
  | "hwCounts"
  | "assessmentTabs"
  | "homeworkTabs"
>) {
  return (
    <>
      <header className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {a.title}
          </h1>
          <p className="hidden sm:block text-sm text-muted-foreground">
            {a.description}
          </p>
        </div>

        <SegmentedControl
          surface="line"
          ariaLabel={a.title}
          wrap
          size="sm"
          options={[
            { value: "assessments", label: a.tabLabel, count: aCounts?.ALL },
            { value: "homework", label: hw.tabLabel, count: hwCounts?.ALL },
          ]}
          value={activeTab}
          onValueChange={switchMainTab}
        />
      </header>

      <div className="flex items-center gap-2 lg:justify-between">
        {activeTab === "assessments" ? (
          <StatusFilter
            title={a.tabLabel}
            options={assessmentTabs}
            value={assessmentFilter}
            onChange={(value) => {
              setAssessmentFilter(value);
              setPage(1);
            }}
          />
        ) : (
          <StatusFilter
            title={hw.tabLabel}
            options={homeworkTabs}
            value={homeworkFilter}
            onChange={(value) => {
              setHomeworkFilter(value);
              setPage(1);
            }}
          />
        )}

        <div className="relative min-w-0 flex-1 lg:flex-none lg:w-72 lg:shrink-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={
              activeTab === "assessments"
                ? a.searchPlaceholder
                : hw.searchPlaceholder
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={t.learningCenter.courseHistory.searchTasks}
            className="h-11 bg-card pl-9"
          />
        </div>
      </div>
    </>
  );
}
