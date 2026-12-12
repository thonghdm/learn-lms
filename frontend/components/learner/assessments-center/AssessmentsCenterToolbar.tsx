import { ClipboardCheck, FilePenLine, Search } from "lucide-react";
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
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {a.title}
          </h1>
          <p className="text-sm text-muted-foreground">{a.description}</p>
        </div>

        <SegmentedControl
          ariaLabel={a.title}
          wrap
          size="sm"
          options={[
            { value: "assessments", label: a.tabLabel, count: aCounts.ALL, icon: <ClipboardCheck /> },
            { value: "homework", label: hw.tabLabel, count: hwCounts.ALL, icon: <FilePenLine /> },
          ]}
          value={activeTab}
          onValueChange={switchMainTab}
        />
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {activeTab === "assessments" ? (
          <SegmentedControl
            ariaLabel={a.tabLabel}
            wrap
            size="sm"
            options={assessmentTabs}
            value={assessmentFilter}
            onValueChange={(value) => {
              setAssessmentFilter(value);
              setPage(1);
            }}
          />
        ) : (
          <SegmentedControl
            ariaLabel={hw.tabLabel}
            wrap
            size="sm"
            options={homeworkTabs}
            value={homeworkFilter}
            onValueChange={(value) => {
              setHomeworkFilter(value);
              setPage(1);
            }}
          />
        )}

        <div className="relative w-full lg:w-72 lg:shrink-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label={activeTab === "assessments" ? a.searchPlaceholder : hw.searchPlaceholder}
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
