import type { ReportTab } from "@/types/admin-overview-logs";

export interface ReportFilterValues {
  mode: string;
  orgUnitId: string;
  courseId: string;
  assessmentId: string;
  enrollmentType: string;
  status: string;
  search: string;
  minViews: string;
}

export type ReportFilterKey = keyof ReportFilterValues;

export interface ReportFilterChip {
  key: ReportFilterKey;
  label: string;
  value: string;
}

export interface ReportFilterLabels {
  orgUnitId: string;
  courseId: string;
  assessmentId: string;
  enrollmentType: string;
  status: string;
  minViews: string;
  search: string;
}

export interface ReportFilterOption {
  id: string;
  label: string;
}

export interface ReportFilterProjectionInput {
  tab: ReportTab;
  filters: ReportFilterValues;
  defaults: ReportFilterValues;
  labels: ReportFilterLabels;
  units: readonly ReportFilterOption[];
  courses: readonly ReportFilterOption[];
  assessments: readonly ReportFilterOption[];
  resolveEnumLabel: (value: string) => string;
}

export interface ReportFilterProjection {
  secondaryFilterKeys: readonly ReportFilterKey[];
  activeSecondaryCount: number;
  activeChips: ReportFilterChip[];
}

const SECONDARY_FILTER_KEYS: Readonly<
  Record<ReportTab, readonly ReportFilterKey[]>
> = {
  progress: ["orgUnitId", "courseId", "enrollmentType", "status"],
  assessments: ["orgUnitId", "courseId", "assessmentId", "status"],
  units: ["orgUnitId"],
  "repeat-views": ["orgUnitId", "courseId", "minViews"],
  satisfaction: [],
};

type ChipFilterKey = Exclude<ReportFilterKey, "mode">;

const CHIP_ORDER: readonly ChipFilterKey[] = [
  "orgUnitId",
  "courseId",
  "assessmentId",
  "enrollmentType",
  "status",
  "minViews",
  "search",
];

const CHIP_VISIBLE_TABS: Readonly<
  Record<ChipFilterKey, readonly ReportTab[]>
> = {
  orgUnitId: ["progress", "assessments", "units", "repeat-views"],
  courseId: ["progress", "assessments", "repeat-views", "satisfaction"],
  assessmentId: ["assessments"],
  enrollmentType: ["progress"],
  status: ["progress", "assessments"],
  minViews: ["repeat-views"],
  search: ["progress", "assessments", "units", "repeat-views"],
};

function createOptionLabelMap(
  options: readonly ReportFilterOption[],
): ReadonlyMap<string, string> {
  return new Map(options.map((option) => [option.id, option.label]));
}

function lookupLabel(
  map: ReadonlyMap<string, string>,
  rawValue: string,
): string {
  return map.get(rawValue) ?? rawValue;
}

export function projectReportFilters({
  tab,
  filters,
  defaults,
  labels,
  units,
  courses,
  assessments,
  resolveEnumLabel,
}: ReportFilterProjectionInput): ReportFilterProjection {
  const secondaryFilterKeys = SECONDARY_FILTER_KEYS[tab];
  const activeSecondaryCount = secondaryFilterKeys.filter(
    (key) => filters[key] !== defaults[key],
  ).length;

  const unitLabels = createOptionLabelMap(units);
  const courseLabels = createOptionLabelMap(courses);
  const assessmentLabels = createOptionLabelMap(assessments);

  const activeChips: ReportFilterChip[] = [];

  for (const key of CHIP_ORDER) {
    if (!CHIP_VISIBLE_TABS[key].includes(tab)) {
      continue;
    }

    const rawValue = filters[key];
    const isActive =
      key === "minViews" ? rawValue !== defaults.minViews : Boolean(rawValue);
    if (!isActive) {
      continue;
    }

    let value: string;
    if (key === "orgUnitId") {
      value = lookupLabel(unitLabels, rawValue);
    } else if (key === "courseId") {
      value = lookupLabel(courseLabels, rawValue);
    } else if (key === "assessmentId") {
      value = lookupLabel(assessmentLabels, rawValue);
    } else if (key === "enrollmentType" || key === "status") {
      value = resolveEnumLabel(rawValue);
    } else {
      value = rawValue;
    }

    activeChips.push({
      key,
      label: labels[key],
      value,
    });
  }

  return {
    secondaryFilterKeys,
    activeSecondaryCount,
    activeChips,
  };
}
