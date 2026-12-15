import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FilePenLine,
  Lock,
  PlayCircle,
  Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonCurriculumSidebar({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "t"
    | "d"
    | "course"
    | "currentLesson"
    | "passedAssessmentIds"
    | "overallProgress"
    | "reviewState"
    | "setReviewDialogOpen"
    | "surveyState"
    | "setSurveyDialogOpen"
    | "completedLessons"
    | "totalLessons"
    | "assessmentLinks"
    | "courseLevelAssessments"
    | "unmetPreCourseAssessments"
    | "firstBlockingChapterIndex"
    | "certificateReady"
    | "handleNavigateToLesson"
  >;
}) {
  const {
    courseId,
    t,
    d,
    course,
    currentLesson,
    passedAssessmentIds,
    overallProgress,
    reviewState,
    setReviewDialogOpen,
    surveyState,
    setSurveyDialogOpen,
    completedLessons,
    totalLessons,
    assessmentLinks,
    courseLevelAssessments,
    unmetPreCourseAssessments,
    firstBlockingChapterIndex,
    certificateReady,
    handleNavigateToLesson,
  } = player;
  return (
    <aside
      aria-labelledby="lesson-list-heading"
      className="space-y-4 lg:sticky lg:top-24 lg:self-start"
    >
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="space-y-3 border-b bg-muted/20 p-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="lesson-list-heading"
              className="text-sm font-semibold text-foreground"
            >
              {d.courseProgress}
            </h2>
            <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-bold tabular-nums text-primary">
              {Math.round(overallProgress)}%
            </span>
          </div>
          <Progress
            value={overallProgress}
            aria-label={d.courseProgress}
            className="h-2"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {d.lessonsCount(completedLessons, totalLessons)}
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {reviewState?.eligible ? (
                <button
                  type="button"
                  onClick={() => setReviewDialogOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground transition-[color,background-color,border-color,box-shadow,translate,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-surface-hover hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  <Star
                    aria-hidden="true"
                    className="size-3 text-warning"
                    fill={reviewState.review ? "currentColor" : "none"}
                  />
                  <span>
                    {reviewState.review
                      ? t.courseReview.ratedBadge(reviewState.review.rating)
                      : t.courseReview.rateCourseBtn}
                  </span>
                </button>
              ) : null}
              {surveyState?.eligible ||
              (surveyState?.historicalResponseLocked &&
                surveyState.historicalResponse) ? (
                <button
                  type="button"
                  onClick={() => setSurveyDialogOpen(true)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 font-semibold text-foreground transition-[color,background-color,border-color,box-shadow,translate,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-surface-hover hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  <ClipboardList aria-hidden="true" className="size-3" />
                  <span>
                    {surveyState.response ||
                    surveyState.historicalResponseLocked
                      ? t.courseSurvey.submittedBadge
                      : t.courseSurvey.takeSurveyBtn}
                  </span>
                </button>
              ) : null}
              {certificateReady ? (
                <Link
                  href={`/courses/${courseId}/certificate`}
                  className="inline-flex items-center gap-1 font-semibold text-success hover:underline"
                >
                  <Award aria-hidden="true" className="size-3.5" />
                  {d.certificate}
                </Link>
              ) : null}
            </div>
          </div>
        </div>

        <ol className="divide-y divide-border/50 p-1.5 lg:max-h-[calc(100vh-19rem)] lg:overflow-y-auto">
          {course.lessons.map((lesson, index) => {
            const isCurrent = lesson.id === currentLesson.id;
            const isLockedByPrevQuiz =
              lesson.locked ||
              unmetPreCourseAssessments.length > 0 ||
              (firstBlockingChapterIndex >= 0 &&
                index > firstBlockingChapterIndex);
            const quizCount = assessmentLinks.filter(
              (l) => l.placement === "CHAPTER" && l.chapterId === lesson.id,
            ).length;
            const hwCount = (course.homeworkAssignments ?? []).filter(
              (h) => h.lessonId === lesson.id,
            ).length;

            const itemInner = (
              <>
                <span className="mt-0.5 shrink-0">
                  {isLockedByPrevQuiz ? (
                    <Lock
                      aria-hidden="true"
                      className="size-[17px] text-muted-foreground/70"
                    />
                  ) : lesson.completed ? (
                    <CheckCircle2
                      aria-hidden="true"
                      className="size-[18px] text-success"
                    />
                  ) : isCurrent ? (
                    <PlayCircle
                      aria-hidden="true"
                      className="size-[18px] text-primary"
                    />
                  ) : (
                    <Circle
                      aria-hidden="true"
                      className="size-[18px] text-muted-foreground/60"
                    />
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block truncate text-sm leading-snug",
                      isLockedByPrevQuiz
                        ? "font-medium text-muted-foreground"
                        : isCurrent
                          ? "font-semibold text-primary"
                          : "font-medium text-foreground",
                    )}
                  >
                    {lesson.title}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>{d.lessonNumber(index + 1)}</span>
                    {lesson.minReadMinutes ? (
                      <span className="inline-flex items-center gap-0.5">
                        <Clock aria-hidden="true" className="size-3" />
                        {lesson.minReadMinutes}m
                      </span>
                    ) : null}
                    {quizCount > 0 ? (
                      <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground">
                        <ClipboardCheck aria-hidden="true" className="size-3" />
                        {quizCount}
                      </span>
                    ) : null}
                    {hwCount > 0 ? (
                      <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground">
                        <FilePenLine aria-hidden="true" className="size-3" />
                        {hwCount}
                      </span>
                    ) : null}
                  </span>
                </span>
              </>
            );

            return (
              <li key={lesson.id}>
                {isLockedByPrevQuiz ? (
                  <div
                    className="flex cursor-not-allowed items-start gap-3 rounded-xl px-3 py-3 opacity-60"
                    title={d.assessmentRequiredLocked}
                  >
                    {itemInner}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleNavigateToLesson(lesson.id)}
                    aria-current={isCurrent ? "page" : undefined}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2",
                      isCurrent
                        ? "bg-accent text-accent-foreground ring-1 ring-inset ring-primary/40"
                        : "interactive-row",
                    )}
                  >
                    {itemInner}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {courseLevelAssessments.length > 0 ? (
        <div className="overflow-hidden rounded-xl border bg-card p-4">
          <h3 className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <ClipboardCheck
              aria-hidden="true"
              className="size-3.5 text-muted-foreground"
            />
            {d.courseAssessmentsTitle}
          </h3>
          <div className="space-y-2">
            {courseLevelAssessments.map((link) => (
              <Link
                key={link.id}
                href={`/dashboard/assessments/${link.assessmentId}`}
                className="interactive-row flex items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-primary">
                    {link.placement === "PRE_COURSE"
                      ? d.preCourseQuiz
                      : d.postCourseQuiz}
                  </p>
                  <p className="truncate font-medium text-foreground">
                    {link.assessment.title}
                  </p>
                </div>
                {passedAssessmentIds.has(link.assessmentId) ? (
                  <CheckCircle2
                    aria-hidden="true"
                    className="size-4 shrink-0 text-success"
                  />
                ) : (
                  <ArrowUpRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                )}
              </Link>
            ))}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
