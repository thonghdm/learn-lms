"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  Clock3,
  FilePenLine,
  Layers,
  Lock,
  Search,
} from "lucide-react";
import { CourseHomeworkPanel } from "@/components/courses/CourseHomeworkPanel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { PaginationBar } from "@/components/ui/pagination-bar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { fetchLearnerAssessments, fetchLearnerHomework } from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerAssessmentsResponse,
  LearnerHomeworkResponse,
  LearnerHomeworkRow,
} from "@/types/learner-dashboard";
import { LearningCenterShell } from "./LearningCenterShell";

type MainTab = "assessments" | "homework";
type AssessmentFilter =
  | "ALL"
  | "NOT_STARTED"
  | "SCHEDULED"
  | "PASSED"
  | "FAILED"
  | "OVERDUE";
type HomeworkFilter =
  | "ALL"
  | "RETURNED"
  | "NOT_STARTED"
  | "SUBMITTED"
  | "APPROVED"
  | "FAILED"
  | "SCHEDULED"
  | "OVERDUE";

export function AssessmentsCenterView() {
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
    active.data?.tab === "assessments" ? active.data.data : null;
  const homeworkData =
    active.data?.tab === "homework" ? active.data.data : null;
  const { loading, error, reload } = active;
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

  if (
    sessionStatus === "loading" ||
    (loading && !assessmentsData && !homeworkData)
  ) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 space-y-6 py-8">
          <LoadingRegion label={d.common.loading}>
            <Skeleton className="h-8 w-56" />
            <Skeleton className="mt-4 h-96 rounded-2xl" />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 py-10">
          <ErrorState
            title={a.title}
            message={d.common.loadError}
            onRetry={reload}
            retryLabel={d.common.retry}
          />
        </main>
      </LearningCenterShell>
    );
  }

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

  return (
    <LearningCenterShell unreadNotifications={0}>
      <main id="main-content" className="flex-1">
        <div className="container-page space-y-6 py-7 sm:py-8">
          {/* Header + Primary Tab Switcher (Bài kiểm tra | Bài tập cần nộp) */}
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

          {/* Status Filter Pills + Search */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0"
              role="group"
              aria-label={a.title}
            >
              {(activeTab === "assessments"
                ? assessmentTabs
                : homeworkTabs
              ).map((tab) => {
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
              })}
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

          {/* Tab 1: Assessments */}
          {activeTab === "assessments" ? (
            (assessmentsData?.items.length ?? 0) === 0 ? (
              <Card className="rounded-2xl">
                <CardContent className="py-14 text-center text-sm text-muted-foreground">
                  {a.empty}
                </CardContent>
              </Card>
            ) : (
              <Card
                className={cn(
                  "overflow-hidden rounded-2xl transition-opacity",
                  loading && "opacity-60",
                )}
              >
                <div className="divide-y">
                  {assessmentsData!.items.map((item) => {
                    const statusBadge =
                      item.status === "PASSED"
                        ? { label: a.passed, variant: "success" as const }
                        : item.status === "FAILED"
                          ? { label: a.failed, variant: "destructive" as const }
                          : item.status === "OVERDUE"
                            ? {
                                label: a.overdue,
                                variant: "destructive" as const,
                              }
                            : item.status === "SCHEDULED"
                              ? {
                                  label: a.scheduled,
                                  variant: "secondary" as const,
                                }
                              : {
                                  label: a.notStarted,
                                  variant: "outline" as const,
                                };
                    const locked =
                      item.status === "SCHEDULED" || item.status === "OVERDUE";

                    const placementLabel =
                      item.placement === "SESSION"
                        ? item.sessionTitle
                          ? t.offlineCourseAdmin.sessionLabel(item.sessionTitle)
                          : t.assessments.placements.SESSION
                        : item.placement === "PRE_COURSE"
                          ? a.placementPreCourse
                          : item.placement === "CHAPTER"
                            ? a.placementChapter
                            : item.placement === "POST_COURSE"
                              ? a.placementPostCourse
                              : a.placementStandalone;

                    return (
                      <article
                        key={item.id}
                        className={cn(
                          "flex flex-col gap-3 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5",
                          locked ? "bg-muted/25" : "hover:bg-muted/35",
                        )}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={cn(
                              "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                              locked
                                ? "bg-muted text-muted-foreground"
                                : "bg-accent text-primary",
                            )}
                          >
                            {locked ? (
                              <Lock aria-hidden="true" className="size-4" />
                            ) : (
                              <ClipboardCheck
                                aria-hidden="true"
                                className="size-4"
                              />
                            )}
                          </span>
                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <h2 className="truncate text-sm font-semibold text-foreground">
                                {item.title}
                              </h2>
                              <Badge variant={statusBadge.variant}>
                                {statusBadge.label}
                              </Badge>
                              <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                                {placementLabel}
                              </span>
                              {!item.allowRetake &&
                              item.attemptCount > 0 &&
                              item.status !== "PASSED" ? (
                                <Badge variant="outline">{a.noRetake}</Badge>
                              ) : null}
                            </div>

                            {/* Structured Course + Chapter + Deadline chips */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                              {item.courseTitle ? (
                                <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
                                  <BookOpen
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0 text-primary"
                                  />
                                  <span className="truncate">
                                    {item.courseTitle}
                                  </span>
                                </span>
                              ) : null}
                              {item.chapterTitle ? (
                                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                                  <Layers
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                  />
                                  <span className="truncate">
                                    {hw.chapterLabel(
                                      item.chapterOrder,
                                      item.chapterTitle,
                                    )}
                                  </span>
                                </span>
                              ) : null}
                              {item.availableFrom &&
                              item.status === "SCHEDULED" ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 font-medium text-warning">
                                  <Clock3
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                  />
                                  {a.available}:{" "}
                                  {new Intl.DateTimeFormat(intlTag, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(item.availableFrom))}
                                </span>
                              ) : item.dueAt ? (
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                                    item.overdue
                                      ? "bg-destructive-soft text-destructive"
                                      : "bg-muted text-foreground/80",
                                  )}
                                >
                                  <CalendarClock
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                  />
                                  {a.due}:{" "}
                                  {new Intl.DateTimeFormat(intlTag, {
                                    dateStyle: "medium",
                                    timeStyle: "short",
                                  }).format(new Date(item.dueAt))}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-muted-foreground">
                                  <CalendarClock
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0"
                                  />
                                  {a.noDueDate}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span>
                                {a.questionsCount(item.questionCount)}
                              </span>
                              {item.timeLimitMinutes ? (
                                <span>
                                  · {a.timeLimit(item.timeLimitMinutes)}
                                </span>
                              ) : null}
                              {item.graded ? (
                                <span>
                                  ·{" "}
                                  {a.passScore(
                                    item.passScore,
                                    item.totalPoints,
                                  )}
                                </span>
                              ) : null}
                              {item.bestScore !== null ? (
                                <span className="font-medium text-foreground">
                                  · {a.score(item.bestScore)}
                                </span>
                              ) : null}
                              {item.attemptCount > 0 ? (
                                <span>
                                  · {a.attemptsCount(item.attemptCount)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center justify-end pl-12 sm:pl-0">
                          {item.status === "SCHEDULED" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled
                            >
                              <Lock aria-hidden="true" className="size-3.5" />
                              {a.lockedScheduled}
                            </Button>
                          ) : item.status === "OVERDUE" ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled
                            >
                              <Lock aria-hidden="true" className="size-3.5" />
                              {a.lockedOverdue}
                            </Button>
                          ) : (
                            <Button
                              asChild
                              size="sm"
                              variant={
                                item.status === "PASSED" ? "outline" : "default"
                              }
                            >
                              <Link href={`/dashboard/assessments/${item.id}`}>
                                {a.openCourse}
                                <ArrowUpRight
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </Link>
                            </Button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </Card>
            )
          ) : /* Tab 2: Homework to submit */
          (homeworkData?.items.length ?? 0) === 0 ? (
            <Card className="rounded-2xl">
              <CardContent className="py-14 text-center text-sm text-muted-foreground">
                {hw.empty}
              </CardContent>
            </Card>
          ) : (
            <Card
              className={cn(
                "overflow-hidden rounded-2xl transition-opacity",
                loading && "opacity-60",
              )}
            >
              <div className="divide-y">
                {homeworkData!.items.map((item) => {
                  const statusBadge =
                    item.status === "APPROVED"
                      ? { label: hw.approved, variant: "success" as const }
                      : item.status === "RETURNED"
                        ? { label: hw.returned, variant: "warning" as const }
                        : item.status === "SUBMITTED"
                          ? {
                              label: hw.submitted,
                              variant: "secondary" as const,
                            }
                          : item.status === "FAILED"
                            ? {
                                label: hw.failed,
                                variant: "destructive" as const,
                              }
                            : item.status === "OVERDUE"
                              ? {
                                  label: hw.overdue,
                                  variant: "destructive" as const,
                                }
                              : item.status === "SCHEDULED"
                                ? {
                                    label: hw.scheduled,
                                    variant: "secondary" as const,
                                  }
                                : {
                                    label: hw.notStarted,
                                    variant: "outline" as const,
                                  };
                  const isScheduled = item.status === "SCHEDULED";
                  const effectiveDue =
                    item.status === "RETURNED"
                      ? (item.resubmitDueAt ?? item.dueAt)
                      : item.dueAt;

                  return (
                    <article
                      key={item.assignmentId}
                      className={cn(
                        "flex flex-col gap-3 px-4 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-5",
                        item.status === "RETURNED"
                          ? "border-l-[3px] border-l-warning bg-warning-soft/30"
                          : isScheduled
                            ? "bg-muted/25"
                            : "hover:bg-muted/35",
                      )}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className={cn(
                            "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                            isScheduled
                              ? "bg-muted text-muted-foreground"
                              : item.status === "RETURNED"
                                ? "bg-warning-soft text-warning"
                                : "bg-accent text-primary",
                          )}
                        >
                          {isScheduled ? (
                            <Lock aria-hidden="true" className="size-4" />
                          ) : (
                            <FilePenLine
                              aria-hidden="true"
                              className="size-4"
                            />
                          )}
                        </span>
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-sm font-semibold text-foreground">
                              {item.title}
                            </h2>
                            <Badge variant={statusBadge.variant}>
                              {statusBadge.label}
                            </Badge>
                            <span className="rounded-md bg-accent px-2 py-0.5 text-[11px] font-medium text-accent-foreground">
                              {item.lessonId ? hw.typeChapter : hw.typeCourse}
                            </span>
                            {item.requiredForCompletion ? (
                              <Badge variant="outline">
                                {hw.requiredBadge}
                              </Badge>
                            ) : null}
                          </div>

                          {/* Structured Course + Chapter + Deadline chips */}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-foreground/85">
                              <BookOpen
                                aria-hidden="true"
                                className="size-3.5 shrink-0 text-primary"
                              />
                              <span className="truncate">
                                {item.courseTitle}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <Layers
                                aria-hidden="true"
                                className="size-3.5 shrink-0"
                              />
                              <span className="truncate">
                                {item.sessionTitle
                                  ? t.offlineCourseAdmin.sessionLabel(
                                      item.sessionTitle,
                                    )
                                  : item.lessonTitle
                                    ? hw.chapterLabel(
                                        item.lessonOrder,
                                        item.lessonTitle,
                                      )
                                    : hw.courseScope}
                              </span>
                            </span>
                            {item.availableFrom && isScheduled ? (
                              <span className="inline-flex items-center gap-1 rounded-md bg-warning-soft px-2 py-0.5 font-medium text-warning">
                                <Clock3
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0"
                                />
                                {a.available}:{" "}
                                {new Intl.DateTimeFormat(intlTag, {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                }).format(new Date(item.availableFrom))}
                              </span>
                            ) : effectiveDue ? (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium",
                                  item.overdue
                                    ? "bg-destructive-soft text-destructive"
                                    : item.status === "RETURNED"
                                      ? "bg-warning-soft text-warning"
                                      : "bg-muted text-foreground/80",
                                )}
                              >
                                <CalendarClock
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0"
                                />
                                {item.status === "RETURNED"
                                  ? hw.resubmitDue
                                  : hw.due}
                                :{" "}
                                {new Intl.DateTimeFormat(intlTag, {
                                  dateStyle: "medium",
                                  timeStyle: "short",
                                }).format(new Date(effectiveDue))}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-muted-foreground">
                                <CalendarClock
                                  aria-hidden="true"
                                  className="size-3.5 shrink-0"
                                />
                                {hw.noDueDate}
                              </span>
                            )}
                            {item.attemptCount > 0 || item.maxAttempts ? (
                              <span className="text-muted-foreground">
                                ·{" "}
                                {hw.attempts(
                                  item.attemptCount,
                                  item.maxAttempts,
                                )}
                              </span>
                            ) : null}
                          </div>

                          {item.reviewNote &&
                          (item.status === "RETURNED" ||
                            item.status === "FAILED") ? (
                            <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-xs text-foreground">
                              {item.reviewNote}
                            </p>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center justify-end pl-12 sm:pl-0">
                        {isScheduled ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled
                          >
                            <Lock aria-hidden="true" className="size-3.5" />
                            {a.lockedScheduled}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant={item.canSubmit ? "default" : "outline"}
                            onClick={() => setDrawerSelection(item)}
                          >
                            {item.canSubmit ? hw.submitNow : hw.viewSubmission}
                            <ArrowUpRight
                              aria-hidden="true"
                              className="size-4"
                            />
                          </Button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </Card>
          )}

          <PaginationBar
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

      {/* Inline Homework Submission Drawer */}
      <Sheet
        open={Boolean(selectedHomework)}
        onOpenChange={(open) => {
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
        }}
      >
        <SheetContent
          className="max-w-2xl p-0"
          closeLabel={d.notifications.closeDetail}
        >
          {selectedHomework ? (
            <>
              <SheetHeader>
                <SheetTitle>{selectedHomework.title}</SheetTitle>
                <SheetDescription className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{selectedHomework.courseTitle}</span>
                  <span>·</span>
                  <span>
                    {selectedHomework.sessionTitle
                      ? t.offlineCourseAdmin.sessionLabel(
                          selectedHomework.sessionTitle,
                        )
                      : selectedHomework.lessonTitle
                        ? hw.chapterLabel(
                            selectedHomework.lessonOrder,
                            selectedHomework.lessonTitle,
                          )
                        : hw.courseScope}
                  </span>
                  <Link
                    href={`/courses/${selectedHomework.courseId}`}
                    className="ml-auto inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  >
                    {d.mandatory.openCourse}
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </SheetDescription>
              </SheetHeader>
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {accessToken ? (
                  <CourseHomeworkPanel
                    courseId={selectedHomework.courseId}
                    token={accessToken}
                    assignmentId={selectedHomework.assignmentId}
                    onSubmitted={() => {
                      homeworkChanged.current = true;
                    }}
                  />
                ) : null}
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </LearningCenterShell>
  );
}
