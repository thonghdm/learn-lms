"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Target,
  type LucideIcon,
} from "lucide-react";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Progress } from "@/components/ui/progress";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { usePolling } from "@/hooks/usePolling";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { LearningCenterShell } from "../LearningCenterShell";
import { MandatoryCoursesCard } from "./MandatoryCoursesCard";
import { CourseHistoryCard } from "./CourseHistoryCard";
import { SkillDistributionCard } from "./SkillDistributionCard";
import { LearnerAssessmentsCard } from "./LearnerAssessmentsCard";
import { PendingHomeworkCard } from "./PendingHomeworkCard";
import { useLearnerDashboard } from "./useLearnerDashboard";

function LiveGreetingClock() {
  const { t, intlTag } = useLocale();
  const [now, setNow] = useState<Date>(() => new Date());
  usePolling(() => setNow(new Date()), 60_000, { refetchOnFocus: true });

  const date = new Intl.DateTimeFormat(intlTag, { dateStyle: "full" }).format(
    now,
  );
  const time = new Intl.DateTimeFormat(intlTag, { timeStyle: "short" }).format(
    now,
  );
  return (
    <>
      <span aria-hidden="true">·</span>
      <span suppressHydrationWarning>
        {t.learningCenter.dateTime(date, time)}
      </span>
    </>
  );
}

export function LearnerDashboardView() {
  const { session, dashboard, loading, error, reload } = useLearnerDashboard();
  const { t, locale, intlTag } = useLocale();
  const d = t.learningCenter;
  if (loading) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <DashboardSkeleton />
      </LearningCenterShell>
    );
  }

  if (error || !dashboard) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 py-10">
          <ErrorState
            title={d.title}
            message={d.common.loadError}
            onRetry={reload}
            retryLabel={d.common.retry}
          />
        </main>
      </LearningCenterShell>
    );
  }

  const learnerName =
    [dashboard.learner.firstName, dashboard.learner.lastName]
      .filter(Boolean)
      .join(" ") ||
    session?.user?.name ||
    dashboard.learner.username;

  const orgUnitName = dashboard.learner.orgUnitNameI18n
    ? resolveMultiLang(dashboard.learner.orgUnitNameI18n, locale)
    : null;
  const roleNames = dashboard.learner.roleNamesI18n
    .map((role) => resolveMultiLang(role, locale))
    .filter(Boolean);

  const focusType = dashboard.todayFocus.type;
  const focusLabel =
    focusType === "OVERDUE"
      ? d.focus.overdue
      : focusType === "DUE_SOON"
        ? d.focus.dueSoon
        : focusType === "RETURNED_HOMEWORK"
          ? d.focus.returnedHomework
          : focusType === "IN_PROGRESS"
            ? d.focus.inProgress
            : d.focus.allClear;

  const focusBannerClass =
    focusType === "OVERDUE"
      ? "border-destructive/55 bg-card"
      : focusType === "DUE_SOON" || focusType === "RETURNED_HOMEWORK"
        ? "border-warning/55 bg-card"
        : "border-border bg-card";

  const focusDueToneClass =
    focusType === "OVERDUE"
      ? "bg-destructive-soft text-destructive"
      : focusType === "DUE_SOON" || focusType === "RETURNED_HOMEWORK"
        ? "bg-warning-soft text-warning"
        : "bg-muted text-muted-foreground";

  return (
    <LearningCenterShell unreadNotifications={dashboard.unreadNotifications}>
      <main id="main-content" className="flex-1">
        <div className="container-page space-y-4 py-4 sm:space-y-6 sm:py-8">
          <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <div className="hidden flex-wrap items-center gap-2 text-xs font-medium sm:flex text-muted-foreground">
                <span>{d.eyebrow}</span>
                <LiveGreetingClock />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                <span className="sm:hidden">{d.nav.dashboard}</span>
                <span className="hidden sm:inline">
                  {d.greeting(learnerName)}
                </span>
              </h1>
            </div>

            {orgUnitName || roleNames.length > 0 ? (
              <div className="hidden flex-wrap items-center gap-1.5 text-xs sm:flex sm:gap-2">
                {orgUnitName ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1 font-medium text-foreground sm:px-2.5 sm:py-1.5">
                    <Building2
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground"
                    />
                    <span>{orgUnitName}</span>
                  </span>
                ) : null}
                {roleNames.slice(0, 2).map((role) => (
                  <span
                    key={role}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2 py-1 font-medium text-muted-foreground sm:px-2.5 sm:py-1.5"
                  >
                    <Briefcase
                      aria-hidden="true"
                      className="size-3.5 text-muted-foreground"
                    />
                    <span>{role}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </header>

          <section
            aria-label={d.title}
            className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-border sm:bg-transparent sm:grid-cols-4 sm:gap-3"
          >
            <Kpi
              icon={Clock3}
              tone="primary"
              label={d.kpis.studyHours}
              value={dashboard.kpis.totalStudyHours.toLocaleString(intlTag)}
              suffix={d.kpis.hoursUnit}
            />
            <Kpi
              icon={Target}
              tone="info"
              label={d.kpis.mandatory}
              value={`${dashboard.kpis.mandatoryCompleted}/${dashboard.kpis.mandatoryTotal}`}
            />
            <Kpi
              icon={CheckCircle2}
              tone="success"
              label={d.kpis.completed}
              value={dashboard.kpis.completedTotal}
              hint={`${dashboard.kpis.enrolledTotal} ${d.kpis.enrolled.toLowerCase()}`}
            />
            <Kpi
              icon={
                dashboard.kpis.mandatoryOverdue > 0 ? AlertTriangle : BookOpen
              }
              tone={
                dashboard.kpis.mandatoryOverdue > 0 ? "destructive" : "neutral"
              }
              label={d.kpis.overdue}
              value={dashboard.kpis.mandatoryOverdue}
            />
          </section>

          <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
            <div className="contents lg:block lg:space-y-5">
              <Card
                className={cn(
                  "interactive-card relative overflow-hidden rounded-xl border shadow-none",
                  focusBannerClass,
                )}
              >
                <CardContent className="flex items-center gap-3 p-4 sm:justify-between sm:gap-4 sm:p-5">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {d.focus.label}
                      </span>
                      <Badge
                        dot
                        variant={
                          focusType === "OVERDUE"
                            ? "destructive"
                            : focusType === "ALL_CLEAR"
                              ? "success"
                              : focusType === "IN_PROGRESS"
                                ? "secondary"
                                : "warning"
                        }
                      >
                        {focusLabel}
                      </Badge>
                      {dashboard.todayFocus.dueAt ? (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                            focusDueToneClass,
                          )}
                        >
                          <CalendarClock
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                          {new Intl.DateTimeFormat(intlTag, {
                            dateStyle: "medium",
                          }).format(new Date(dashboard.todayFocus.dueAt))}
                        </span>
                      ) : null}
                    </div>
                    <p className="line-clamp-2 text-base font-semibold text-foreground sm:truncate sm:text-lg">
                      {focusType === "ALL_CLEAR"
                        ? d.focus.allClear
                        : dashboard.todayFocus.title}
                    </p>
                    {dashboard.todayFocus.progress !== undefined ? (
                      <div className="max-w-sm space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-muted-foreground">
                            {d.common.progressLabel(
                              dashboard.todayFocus.progress,
                            )}
                          </span>
                        </div>
                        <Progress
                          value={dashboard.todayFocus.progress}
                          aria-label={d.common.progressLabel(
                            dashboard.todayFocus.progress,
                          )}
                          className="h-1 [&>div]:bg-primary/75"
                        />
                      </div>
                    ) : (
                      <p className="hidden text-sm text-muted-foreground sm:block">
                        {d.description}
                      </p>
                    )}
                  </div>
                  <Link
                    href={dashboard.todayFocus.href}
                    aria-label={`${d.focus.open}: ${dashboard.todayFocus.title || d.focus.allClear}`}
                    className="flex shrink-0 items-center gap-2 text-sm font-semibold text-primary after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                  >
                    <span className="hidden sm:inline">{d.focus.open}</span>
                    <ArrowRight
                      aria-hidden
                      className="size-4 text-muted-foreground"
                    />
                  </Link>
                </CardContent>
              </Card>

              <MandatoryCoursesCard dashboard={dashboard} />
              <div className="order-1 min-w-0">
                <CourseHistoryCard dashboard={dashboard} />
              </div>
            </div>
            <div className="contents lg:block lg:space-y-5">
              <PendingHomeworkCard dashboard={dashboard} />
              {dashboard.assessments.length > 0 && (
                <LearnerAssessmentsCard dashboard={dashboard} compact />
              )}
              <div className="order-2 min-w-0">
                <SkillDistributionCard dashboard={dashboard} />
              </div>
            </div>
          </div>
        </div>
      </main>
    </LearningCenterShell>
  );
}

const KPI_TONES = {
  primary: "bg-muted text-muted-foreground",
  info: "bg-muted text-muted-foreground",
  success: "bg-muted text-muted-foreground",
  destructive: "bg-destructive-soft text-destructive",
  neutral: "bg-muted text-muted-foreground",
} as const;

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  suffix,
  hint,
}: {
  icon: LucideIcon;
  tone: keyof typeof KPI_TONES;
  label: string;
  value: string | number;
  suffix?: string;
  hint?: string;
}) {
  return (
    <Card className="rounded-xl shadow-none max-sm:rounded-none max-sm:border-0">
      <CardContent className="flex min-h-16 flex-col justify-between gap-1 p-2.5 sm:min-h-[6.75rem] sm:gap-2 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-foreground sm:text-sm">
            {label}
          </p>
          <span
            className={cn(
              "hidden sm:flex size-6 shrink-0 items-center justify-center rounded-lg sm:size-7",
              KPI_TONES[tone],
            )}
          >
            <Icon aria-hidden="true" className="size-3.5" />
          </span>
        </div>
        <div>
          <p className="text-xl font-bold tracking-tight text-foreground tabular-nums sm:text-2xl">
            {value}
            {suffix ? (
              <span className="ml-1 text-xs font-medium text-muted-foreground">
                {suffix}
              </span>
            ) : null}
          </p>
          {hint ? (
            <p className="sr-only sm:not-sr-only sm:mt-0.5 sm:text-xs text-muted-foreground">
              {hint}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  const { t } = useLocale();
  return (
    <main className="container-page flex-1 space-y-6 py-8">
      <LoadingRegion label={t.learningCenter.common.loading}>
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-8 w-72" />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-6">
            <Skeleton className="h-28 rounded-xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-26 rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      </LoadingRegion>
    </main>
  );
}
