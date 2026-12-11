import { ClipboardCheck, FilePenLine, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { AssessmentFilter, AssessmentsCenterState, HomeworkFilter } from "./useAssessmentsCenter";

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

        <div className="inline-flex w-full rounded-xl border bg-card p-1 sm:w-fit">
          <button
            type="button"
            onClick={() => switchMainTab("assessments")}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all sm:flex-none",
              activeTab === "assessments"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ClipboardCheck aria-hidden="true" className="size-4" />
            <span>{a.tabLabel}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums",
                activeTab === "assessments"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {aCounts.ALL}
            </span>
          </button>
          <button
            type="button"
            onClick={() => switchMainTab("homework")}
            className={cn(
              "inline-flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap transition-all sm:flex-none",
              activeTab === "homework"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <FilePenLine aria-hidden="true" className="size-4" />
            <span>{hw.tabLabel}</span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums",
                activeTab === "homework"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : hwCounts.actionNeeded > 0
                    ? "bg-warning-soft text-warning"
                    : "bg-muted text-muted-foreground",
              )}
            >
              {hwCounts.ALL}
            </span>
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0"
          role="group"
          aria-label={a.title}
        >
          {(activeTab === "assessments" ? assessmentTabs : homeworkTabs).map(
            (tab) => {
              const active =
                activeTab === "assessments"
                  ? assessmentFilter === tab.value
                  : homeworkFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => {
                    if (activeTab === "assessments") {
                      setAssessmentFilter(tab.value as AssessmentFilter);
                    } else {
                      setHomeworkFilter(tab.value as HomeworkFilter);
                    }
                    setPage(1);
                  }}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all",
                    active
                      ? "border-primary bg-primary text-primary-foreground shadow-xs"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            },
          )}
        </div>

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
