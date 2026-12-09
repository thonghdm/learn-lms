"use client";

import { useEffect, useMemo, useState } from "react";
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
  Sparkles,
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
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { LearningCenterShell } from "./LearningCenterShell";
import { MandatoryCoursesCard } from "./MandatoryCoursesCard";
import { CourseHistoryCard } from "./CourseHistoryCard";
import { SkillDistributionCard } from "./SkillDistributionCard";
import { LearnerAssessmentsCard } from "./LearnerAssessmentsCard";
import { PendingHomeworkCard } from "./PendingHomeworkCard";
import { useLearnerDashboard } from "./useLearnerDashboard";

export function LearnerDashboardView() {
  const { session, dashboard, programs, loading, error, reload } =
    useLearnerDashboard();
  const { t, locale, intlTag } = useLocale();
  const d = t.learningCenter;
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const sync = () => setNow(new Date());
    const init = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, 60_000);
    return () => {
      window.clearTimeout(init);
      window.clearInterval(timer);
    };
  }, []);

  const dateLabel = useMemo(
    () =>
      now
        ? new Intl.DateTimeFormat(intlTag, { dateStyle: "full" }).format(now)
        : "",
    [intlTag, now],
  );
  const timeLabel = useMemo(
    () =>
      now
        ? new Intl.DateTimeFormat(intlTag, { timeStyle: "short" }).format(now)
        : "",
    [intlTag, now],
  );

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
      ? "border-destructive/30 bg-gradient-to-r from-destructive-soft/80 via-card to-card"
      : focusType === "DUE_SOON" || focusType === "RETURNED_HOMEWORK"
        ? "border-warning/35 bg-gradient-to-r from-warning-soft/80 via-card to-card"
        : "border-primary/25 bg-gradient-to-r from-accent/85 via-card to-card";

  return (
    <LearningCenterShell unreadNotifications={dashboard.unreadNotifications}>
      <main id="main-content" className="flex-1">
        <div className="container-page space-y-6 py-7 sm:py-8">
          {/* Executive Greeting + Learner Context */}
          <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                <span>{d.eyebrow}</span>
                {dateLabel ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{d.dateTime(dateLabel, timeLabel)}</span>
                  </>
                ) : null}
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {d.greeting(learnerName)}
              </h1>
            </div>

            {orgUnitName || roleNames.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {orgUnitName ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 font-medium text-foreground shadow-2xs">
                    <Building2
                      aria-hidden="true"
                      className="size-3.5 text-primary"
                    />
                    <span>{orgUnitName}</span>
                  </span>
                ) : null}
                {roleNames.slice(0, 2).map((role) => (
                  <span
                    key={role}
                    className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 font-medium text-muted-foreground shadow-2xs"
                  >
                    <Briefcase
                      aria-hidden="true"
                      className="size-3.5 text-primary"
                    />
                    <span>{role}</span>
                  </span>
                ))}
              </div>
            ) : null}
          </header>

          {/* Main 2-column Bento Workspace */}
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(20rem,1fr)]">
            {/* Left Primary Column */}
            <div className="min-w-0 space-y-6">
              {/* Today Focus Hero Strip */}
              <Card
                className={cn(
                  "overflow-hidden rounded-2xl border shadow-xs",
                  focusBannerClass,
                )}
              >
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
                        <Sparkles aria-hidden="true" className="size-3.5" />
                        {d.focus.label}
                      </span>
                      <Badge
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
                        <span className="inline-flex items-center gap-1 rounded-md bg-background/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          <CalendarClock
                            aria-hidden="true"
                            className="size-3"
                          />
                          {new Intl.DateTimeFormat(intlTag, {
                            dateStyle: "medium",
                          }).format(new Date(dashboard.todayFocus.dueAt))}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-base font-bold text-foreground sm:text-lg">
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
                    size="sm"
                    className="h-9 shrink-0 rounded-xl px-4 font-semibold shadow-xs"
                  >
                    <Link href={dashboard.todayFocus.href}>
                      {d.focus.open}
                      <ArrowRight aria-hidden="true" className="size-4" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>

              {/* 4 KPI Summary Strip */}
              <section
                aria-label={d.title}
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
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

              {/* Mandatory Courses */}
              <MandatoryCoursesCard dashboard={dashboard} />

              {/* Course & Program History */}
              <CourseHistoryCard dashboard={dashboard} programs={programs} />
            </div>

            {/* Right Secondary Sidebar */}
            <aside className="min-w-0 space-y-6 lg:sticky lg:top-28">
              <PendingHomeworkCard dashboard={dashboard} />
              <LearnerAssessmentsCard dashboard={dashboard} compact />
              <SkillDistributionCard dashboard={dashboard} />
            </aside>
          </div>
        </div>
      </main>
    </LearningCenterShell>
  );
}

const KPI_TONES = {
  primary: "bg-accent text-primary",
  info: "bg-info-soft text-info",
  success: "bg-success-soft text-success",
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
    <Card className="rounded-2xl shadow-xs transition-all hover:border-primary/35 hover:shadow-sm">
      <CardContent className="flex min-h-[6.75rem] flex-col justify-between gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
            {label}
          </p>
          <span
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg",
              KPI_TONES[tone],
            )}
          >
            <Icon aria-hidden="true" className="size-3.5" />
          </span>
        </div>
        <div>
          <p className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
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
    <main className="container-page flex-1 space-y-6 py-8">
      <LoadingRegion label={t.learningCenter.common.loading}>
        <div className="space-y-2.5">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-8 w-72" />
        </div>
        <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-6">
            <Skeleton className="h-28 rounded-2xl" />
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-26 rounded-2xl" />
              ))}
            </div>
            <Skeleton className="h-64 rounded-2xl" />
            <Skeleton className="h-80 rounded-2xl" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-56 rounded-2xl" />
            <Skeleton className="h-72 rounded-2xl" />
          </div>
        </div>
      </LoadingRegion>
    </main>
  );
}
