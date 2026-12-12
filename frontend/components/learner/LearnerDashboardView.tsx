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
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Progress } from "@/components/ui/progress";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { usePolling } from "@/hooks/usePolling";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { LearningCenterShell } from "./LearningCenterShell";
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
  const { session, dashboard, programs, loading, error, reload } =
    useLearnerDashboard();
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
        <div className="container-page space-y-4 pt-4 pb-6 sm:pt-8 sm:pb-6 lg:space-y-6">
          <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                <span>{d.eyebrow}</span>
                <LiveGreetingClock />
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {d.greeting(learnerName)}
              </h1>
            </div>

            {orgUnitName || roleNames.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5 text-xs sm:gap-2">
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
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3"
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
              hint={d.kpis.mandatoryHint(
                dashboard.kpis.mandatoryCompleted,
                dashboard.kpis.mandatoryTotal,
              )}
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
                dashboard.kpis.mandatoryOverdue > 0
                  ? AlertTriangle
                  : BookOpen
              }
              tone={
                dashboard.kpis.mandatoryOverdue > 0
                  ? "destructive"
                  : "neutral"
              }
              label={d.kpis.overdue}
              value={dashboard.kpis.mandatoryOverdue}
            />
          </section>

          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:gap-6">
            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
              <Card
                className={cn(
                  "interactive-card order-1 overflow-hidden rounded-xl border shadow-none lg:order-none",
                  focusBannerClass,
                )}
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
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
                          <span className="font-semibold tabular-nums text-primary">
                            {dashboard.todayFocus.progress}%
                          </span>
                        </div>
                        <Progress
                          value={dashboard.todayFocus.progress}
                          aria-label={d.common.progressLabel(
                            dashboard.todayFocus.progress,
                          )}
                          className="h-1.5"
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        {d.description}
                      </p>
                    )}
                  </div>
                  <Button
                    asChild
                    className="w-full shrink-0 justify-between rounded-lg font-semibold sm:w-auto sm:justify-center"
                  >
                    <Link href={dashboard.todayFocus.href}>
                      {d.focus.open}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>

              <div className="order-2 min-w-0 lg:order-none">
                <MandatoryCoursesCard dashboard={dashboard} />
              </div>

              <div className="order-4 min-w-0 lg:order-none">
                <CourseHistoryCard dashboard={dashboard} programs={programs} />
              </div>
            </div>

            <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
              <div className="order-3 flex min-w-0 flex-col gap-4 lg:order-none lg:gap-6">
                <PendingHomeworkCard dashboard={dashboard} />
                <LearnerAssessmentsCard dashboard={dashboard} compact />
              </div>

              <div className="order-5 min-w-0 lg:order-none">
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
    <Card className="rounded-xl shadow-none">
      <CardContent className="flex min-h-[4.75rem] flex-col justify-between gap-1.5 p-3 sm:min-h-[6.75rem] sm:gap-2 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-xs font-semibold text-foreground">
            {label}
          </p>
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-lg sm:size-7",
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
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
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
    <main className="container-page flex-1 space-y-4 pt-8 pb-6 lg:space-y-6">
      <LoadingRegion label={t.learningCenter.common.loading}>
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-8 w-72" />
        </div>
        <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)] lg:gap-6">
          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            <Skeleton className="h-28 rounded-xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-26 rounded-xl" />
              ))}
            </div>
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-80 rounded-xl" />
          </div>
          <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </div>
      </LoadingRegion>
    </main>
  );
}
