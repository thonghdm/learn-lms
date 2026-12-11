import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  PanelRightClose,
  PanelRightOpen,
  Timer,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatClock } from "@/components/courses/LessonConditionsCard";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonTopBar({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "t"
    | "d"
    | "course"
    | "currentLesson"
    | "setActiveTab"
    | "focusMode"
    | "setFocusMode"
    | "surveyState"
    | "setSurveyDialogOpen"
    | "totalLessons"
    | "currentIndex"
    | "rule"
    | "ruleMet"
  >;
}) {
  const {
    courseId,
    t,
    d,
    course,
    currentLesson,
    setActiveTab,
    focusMode,
    setFocusMode,
    surveyState,
    setSurveyDialogOpen,
    totalLessons,
    currentIndex,
    rule,
    ruleMet,
  } = player;
  return (
    <header className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-xs sm:px-5 lg:flex-row lg:items-center lg:justify-between">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Link
            href={`/courses/${courseId}`}
            className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary"
          >
            <ArrowLeft aria-hidden="true" className="size-3.5" />
            <span className="max-w-[16rem] truncate">{course.title}</span>
          </Link>
          <span aria-hidden="true">/</span>
          <span className="font-semibold text-primary">
            {d.lessonPosition(currentIndex + 1, totalLessons)}
          </span>
        </div>
        <h1 className="truncate text-lg font-bold tracking-tight text-foreground sm:text-xl">
          {currentLesson.title}
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {currentLesson.completed ? (
          <Badge
            variant="success"
            className="h-8 gap-1.5 px-3 text-xs font-semibold"
          >
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            {d.completed}
          </Badge>
        ) : rule.kind === "read" || rule.kind === "video" ? (
          <button
            type="button"
            onClick={() => setActiveTab("conditions")}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors",
              ruleMet
                ? "border-success/35 bg-success-soft text-success"
                : "border-warning/35 bg-warning-soft/70 text-warning hover:bg-warning-soft",
            )}
            title={d.conditionsTitle}
          >
            {ruleMet ? (
              <CheckCircle2 aria-hidden="true" className="size-3.5" />
            ) : (
              <Timer aria-hidden="true" className="size-3.5" />
            )}
            <span>
              {formatClock(rule.watchedSeconds)} /{" "}
              {formatClock(rule.requiredSeconds)}
            </span>
          </button>
        ) : null}

        {surveyState?.eligible ? (
          <button
            type="button"
            onClick={() => setSurveyDialogOpen(true)}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              surveyState.response
                ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                : "border-indigo-500/35 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300",
            )}
          >
            <ClipboardList aria-hidden="true" className="size-3.5" />
            <span>
              {surveyState.response
                ? t.courseSurvey.editSurveyBtn
                : t.courseSurvey.takeSurveyBtn}
            </span>
            <span
              className={cn(
                "rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold",
                surveyState.response
                  ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                  : "bg-indigo-500/20 text-indigo-700 dark:text-indigo-200",
              )}
            >
              {surveyState.response
                ? t.courseSurvey.submittedBadge
                : t.courseSurvey.pendingBadge}
            </span>
          </button>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={() => setFocusMode((v) => !v)}
          className="hidden h-9 w-9 rounded-xl lg:inline-flex"
          aria-label={focusMode ? d.showOutline : d.focusMode}
          title={focusMode ? d.showOutline : d.focusMode}
        >
          {focusMode ? (
            <PanelRightOpen aria-hidden="true" className="size-4" />
          ) : (
            <PanelRightClose aria-hidden="true" className="size-4" />
          )}
        </Button>
      </div>
    </header>
  );
}
