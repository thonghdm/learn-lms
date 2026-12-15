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
    <header className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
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
        <h1 className="truncate text-lg font-semibold tracking-tight text-foreground sm:text-xl">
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
              "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-[color,background-color,border-color,box-shadow,translate,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
              ruleMet
                ? "border-success/35 bg-success-soft text-success hover:bg-surface-hover"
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

        {surveyState?.eligible ||
        (surveyState?.historicalResponseLocked &&
          surveyState.historicalResponse) ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setSurveyDialogOpen(true)}
            className="gap-1.5 rounded-lg px-2.5 text-xs font-semibold"
          >
            <ClipboardList aria-hidden="true" className="size-3.5" />
            <span>
              {surveyState.historicalResponseLocked
                ? t.courseSurvey.viewHistoricalBtn
                : surveyState.response
                  ? t.courseSurvey.editSurveyBtn
                  : t.courseSurvey.takeSurveyBtn}
            </span>
            <Badge
              dot={Boolean(
                surveyState.response || surveyState.historicalResponseLocked,
              )}
              variant={
                surveyState.response || surveyState.historicalResponseLocked
                  ? "success"
                  : "secondary"
              }
              className="px-1.5 py-0 text-[11px] leading-tight"
            >
              {surveyState.response || surveyState.historicalResponseLocked
                ? t.courseSurvey.submittedBadge
                : t.courseSurvey.pendingBadge}
            </Badge>
          </Button>
        ) : null}

        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => setFocusMode((v) => !v)}
          className="hidden rounded-lg lg:inline-flex"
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
