import { ButtonLoading } from "@/components/ui/loading";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Lock,
  Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonNavigation({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "t"
    | "d"
    | "currentLesson"
    | "isMarkingComplete"
    | "reviewState"
    | "setReviewDialogOpen"
    | "surveyState"
    | "setSurveyDialogOpen"
    | "prevLesson"
    | "nextLesson"
    | "nextChapterLocked"
    | "canComplete"
    | "certificateReady"
    | "incompleteReason"
    | "handleProceedNext"
  >;
}) {
  const {
    courseId,
    t,
    d,
    currentLesson,
    isMarkingComplete,
    reviewState,
    setReviewDialogOpen,
    surveyState,
    setSurveyDialogOpen,
    prevLesson,
    nextLesson,
    nextChapterLocked,
    canComplete,
    certificateReady,
    incompleteReason,
    handleProceedNext,
  } = player;
  return (
    <nav
      aria-label={d.courseProgress}
      className="flex flex-wrap items-center justify-between gap-3 pt-1"
    >
      {prevLesson ? (
        <Button
          variant="outline"
          size="sm"
          asChild
          className="h-10 rounded-xl px-4"
        >
          <Link href={`/courses/${courseId}/lessons/${prevLesson.id}`}>
            <ChevronLeft aria-hidden="true" className="size-4" />
            <span className="max-w-[14rem] truncate">
              {d.previousLesson}: {prevLesson.title}
            </span>
          </Link>
        </Button>
      ) : (
        <span />
      )}

      {nextLesson ? (
        <ButtonLoading
          type="button"
          variant={
            nextChapterLocked
              ? "outline"
              : currentLesson.completed || canComplete
                ? "default"
                : "outline"
          }
          size="sm"
          loading={isMarkingComplete}
          preserveWidth
          onClick={() => void handleProceedNext()}
          className="h-10 rounded-xl px-4 font-semibold"
          title={nextChapterLocked ? d.assessmentRequiredLocked : undefined}
        >
          {nextChapterLocked ? (
            <Lock aria-hidden="true" className="size-3.5" />
          ) : null}
          <span className="max-w-[14rem] truncate">
            {d.nextLesson}: {nextLesson.title}
          </span>
          {!nextChapterLocked ? (
            <ChevronRight aria-hidden="true" className="size-4" />
          ) : null}
        </ButtonLoading>
      ) : !currentLesson.completed ? (
        <ButtonLoading
          type="button"
          size="sm"
          disabled={!canComplete}
          loading={isMarkingComplete}
          preserveWidth
          onClick={() => void handleProceedNext()}
          className="h-10 rounded-xl px-4 font-semibold"
          title={!canComplete ? incompleteReason : undefined}
        >
          {canComplete ? (
            <CheckCircle2 aria-hidden="true" className="size-4" />
          ) : (
            <Lock aria-hidden="true" className="size-3.5" />
          )}
          <span>{d.finishCourse}</span>
        </ButtonLoading>
      ) : currentLesson.completed &&
        (reviewState?.eligible || surveyState?.eligible || certificateReady) ? (
        <div className="flex flex-wrap items-center gap-2">
          {reviewState?.eligible ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReviewDialogOpen(true)}
              className={cn(
                "h-10 rounded-xl px-4 font-semibold",
                reviewState.review
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-amber-500/45 bg-amber-500/12 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300",
              )}
            >
              <Star
                aria-hidden="true"
                className="size-4 text-amber-500"
                fill={reviewState.review ? "currentColor" : "none"}
              />
              <span>
                {reviewState.review
                  ? `${t.courseReview.ratedBadge(reviewState.review.rating)} · ${t.courseReview.editReviewBtn}`
                  : t.courseReview.rateCourseBtn}
              </span>
            </Button>
          ) : null}
          {surveyState?.eligible ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setSurveyDialogOpen(true)}
              className="h-10 rounded-xl border-indigo-500/40 bg-indigo-500/10 px-4 font-semibold text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300"
            >
              <ClipboardList aria-hidden="true" className="size-4" />
              <span>
                {surveyState.response
                  ? t.courseSurvey.editSurveyBtn
                  : t.courseSurvey.takeSurveyBtn}
              </span>
            </Button>
          ) : null}
          {certificateReady ? (
            <Button
              size="sm"
              asChild
              className="h-10 rounded-xl px-4 font-semibold"
            >
              <Link href={`/courses/${courseId}/certificate`}>
                <Award aria-hidden="true" className="size-4" />
                {d.certificate}
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </nav>
  );
}
