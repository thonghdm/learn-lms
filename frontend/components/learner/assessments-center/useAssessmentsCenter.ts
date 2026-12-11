import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchLearnerAssessments, fetchLearnerHomework } from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  LearnerAssessmentsResponse,
  LearnerHomeworkResponse,
  LearnerHomeworkRow,
} from "@/types/learner-dashboard";

type MainTab = "assessments" | "homework";
export type AssessmentFilter =
  | "ALL"
  | "NOT_STARTED"
  | "SCHEDULED"
  | "PASSED"
  | "FAILED"
  | "OVERDUE";
export type HomeworkFilter =
  | "ALL"
  | "RETURNED"
  | "NOT_STARTED"
  | "SUBMITTED"
  | "APPROVED"
  | "FAILED"
  | "SCHEDULED"
  | "OVERDUE";

export function useAssessmentsCenter() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const accessToken =
    (
      session as {
        user?: { accessToken?: string };
        accessToken?: string;
      } | null
    )?.user?.accessToken ??
    (session as { accessToken?: string } | null)?.accessToken ??
    "";
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;
  const hw = d.homework;

  const searchParams = useSearchParams();
  const [assignmentId] = useState(() => searchParams.get("assignmentId"));
  const [initialTab] = useState<MainTab>(() =>
    searchParams.get("tab") === "homework" || assignmentId
      ? "homework"
      : "assessments",
  );
  const [activeTab, setActiveTab] = useState(initialTab);
  const [assessmentFilter, setAssessmentFilter] =
    useState<AssessmentFilter>("NOT_STARTED");
  const [homeworkFilter, setHomeworkFilter] = useState<HomeworkFilter>(
    initialTab === "homework" ? "ALL" : "NOT_STARTED",
  );
  const [drawerSelection, setDrawerSelection] =
    useState<LearnerHomeworkRow | null>(null);
  const [deepLinkDismissed, setDeepLinkDismissed] = useState(false);
  const homeworkChanged = useRef(false);
  const [query, setQuery] = useState("");
  const delayedQuery = useDebouncedValue(query.trim(), 220);
  const debouncedQuery = query.trim() ? delayedQuery : "";
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [assessmentCounts, setAssessmentCounts] =
    useState<LearnerAssessmentsResponse["counts"]>();
  const [homeworkCounts, setHomeworkCounts] =
    useState<LearnerHomeworkResponse["counts"]>();
  const [countTab, setCountTab] = useState<MainTab>(
    initialTab === "homework" ? "assessments" : "homework",
  );

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/auth/signin");
  }, [router, sessionStatus]);

  const enabled = sessionStatus === "authenticated";
  const active = useAsyncResource(
    async (signal) => {
      const params = { q: debouncedQuery || undefined, page, pageSize };
      if (activeTab === "assessments") {
        const data = await fetchLearnerAssessments(
          { ...params, status: assessmentFilter },
          signal,
        );
        if (!signal.aborted && !params.q) setAssessmentCounts(data.counts);
        return { tab: activeTab, data } as const;
      }
      const data = await fetchLearnerHomework(
        { ...params, status: homeworkFilter },
        signal,
      );
      if (!signal.aborted && !params.q) setHomeworkCounts(data.counts);
      return { tab: activeTab, data } as const;
    },
    [
      activeTab,
      activeTab === "assessments" ? assessmentFilter : homeworkFilter,
      debouncedQuery,
      page,
      pageSize,
    ],
    { enabled, keepPreviousData: true },
  );
  const { reload: reloadCounts } = useAsyncResource(
    async (signal) => {
      const params = { status: "ALL", page: 1, pageSize: 1 } as const;
      if (countTab === "assessments") {
        const data = await fetchLearnerAssessments(params, signal);
        if (!signal.aborted) setAssessmentCounts(data.counts);
      } else {
        const data = await fetchLearnerHomework(params, signal);
        if (!signal.aborted) setHomeworkCounts(data.counts);
      }
    },
    [countTab],
    { enabled },
  );

  const assessmentsData =
    activeTab === "assessments" && active.data?.tab === "assessments"
      ? active.data.data
      : null;
  const homeworkData =
    activeTab === "homework" && active.data?.tab === "homework"
      ? active.data.data
      : null;
  const { loading, error, isRefreshing, reload } = active;
  const selectedHomework =
    drawerSelection ??
    (!deepLinkDismissed && activeTab === "homework" && assignmentId
      ? homeworkData?.items.find((item) => item.assignmentId === assignmentId)
      : null);

  const switchMainTab = (tab: MainTab) => {
    setActiveTab(tab);
    setQuery("");
    setPage(1);
  };

  const aCounts = assessmentsData?.counts ??
    assessmentCounts ?? {
      ALL: 0,
      NOT_STARTED: 0,
      SCHEDULED: 0,
      PASSED: 0,
      FAILED: 0,
      OVERDUE: 0,
    };
  const hwCounts = homeworkData?.counts ??
    homeworkCounts ?? {
      ALL: 0,
      NOT_STARTED: 0,
      RETURNED: 0,
      SUBMITTED: 0,
      APPROVED: 0,
      FAILED: 0,
      SCHEDULED: 0,
      OVERDUE: 0,
      actionNeeded: 0,
    };

  const assessmentTabs: {
    value: AssessmentFilter;
    label: string;
    count: number;
  }[] = [
    { value: "ALL", label: a.all, count: aCounts.ALL },
    { value: "NOT_STARTED", label: a.notStarted, count: aCounts.NOT_STARTED },
    { value: "SCHEDULED", label: a.scheduled, count: aCounts.SCHEDULED },
    { value: "OVERDUE", label: a.overdue, count: aCounts.OVERDUE },
    { value: "PASSED", label: a.passed, count: aCounts.PASSED },
    { value: "FAILED", label: a.failed, count: aCounts.FAILED },
  ];

  const homeworkTabs: {
    value: HomeworkFilter;
    label: string;
    count: number;
  }[] = [
    { value: "ALL", label: hw.all, count: hwCounts.ALL },
    { value: "NOT_STARTED", label: hw.notStarted, count: hwCounts.NOT_STARTED },
    { value: "RETURNED", label: hw.returned, count: hwCounts.RETURNED },
    { value: "SUBMITTED", label: hw.submitted, count: hwCounts.SUBMITTED },
    { value: "APPROVED", label: hw.approved, count: hwCounts.APPROVED },
    { value: "OVERDUE", label: hw.overdue, count: hwCounts.OVERDUE },
    { value: "SCHEDULED", label: hw.scheduled, count: hwCounts.SCHEDULED },
  ];

  const currentPagination =
    activeTab === "assessments"
      ? (assessmentsData?.pagination ?? {
          page: 1,
          pageSize,
          total: 0,
          totalPages: 1,
        })
      : (homeworkData?.pagination ?? {
          page: 1,
          pageSize,
          total: 0,
          totalPages: 1,
        });
  const currentItemCount =
    activeTab === "assessments"
      ? (assessmentsData?.items.length ?? 0)
      : (homeworkData?.items.length ?? 0);

  const onHomeworkSheetOpenChange = (open: boolean) => {
    if (!open) {
      setDrawerSelection(null);
      setDeepLinkDismissed(true);
      if (homeworkChanged.current) {
        homeworkChanged.current = false;
        reload();
        setCountTab("assessments");
        reloadCounts();
      }
    }
  };

  const onHomeworkSubmitted = () => {
    homeworkChanged.current = true;
  };

  return {
    sessionStatus,
    accessToken,
    t,
    intlTag,
    d,
    a,
    hw,
    activeTab,
    assessmentFilter,
    setAssessmentFilter,
    homeworkFilter,
    setHomeworkFilter,
    setDrawerSelection,
    query,
    setQuery,
    setPage,
    pageSize,
    setPageSize,
    assessmentsData,
    homeworkData,
    loading,
    error,
    isRefreshing,
    reload,
    selectedHomework,
    onHomeworkSheetOpenChange,
    onHomeworkSubmitted,
    switchMainTab,
    aCounts,
    hwCounts,
    assessmentTabs,
    homeworkTabs,
    currentPagination,
    currentItemCount,
  };
}

export type AssessmentsCenterState = ReturnType<typeof useAssessmentsCenter>;
