import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { AssessmentsCenterState } from "./useAssessmentsCenter";

export function AssessmentsCenterToolbar({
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
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {a.title}
          </h1>
          <p className="text-sm text-muted-foreground">{a.description}</p>
        </div>

        <SegmentedControl
          options={[
            { value: "assessments", label: a.tabLabel, count: aCounts.ALL },
            {
              value: "homework",
              label: hw.tabLabel,
              count: hwCounts.ALL,
              countTone: hwCounts.actionNeeded > 0 ? "warning" : undefined,
            },
          ]}
          value={activeTab}
          onValueChange={switchMainTab}
          ariaLabel={a.title}
        />
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {activeTab === "assessments" ? (
          <SegmentedControl
            options={assessmentTabs}
            value={assessmentFilter}
            onValueChange={(next) => {
              setAssessmentFilter(next);
              setPage(1);
            }}
            ariaLabel={a.tabLabel}
          />
        ) : (
          <SegmentedControl
            options={homeworkTabs}
            value={homeworkFilter}
            onValueChange={(next) => {
              setHomeworkFilter(next);
              setPage(1);
            }}
            ariaLabel={hw.tabLabel}
          />
        )}

        <div className="relative w-full lg:w-72">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={
              activeTab === "assessments"
                ? a.searchPlaceholder
                : hw.searchPlaceholder
            }
            className="h-9 bg-card pl-9"
          />
        </div>
      </div>
    </>
  );
}
