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
      {prevLesson && !prevLesson.locked ? (
        <Button
          variant="outline"
          asChild
          className="rounded-lg"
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
          disabled={nextChapterLocked}
          variant={
            nextChapterLocked
              ? "outline"
              : currentLesson.completed || canComplete
                ? "default"
                : "outline"
          }
          loading={isMarkingComplete}
          preserveWidth
          onClick={() => void handleProceedNext()}
          className="rounded-lg font-semibold"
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
          disabled={!canComplete}
          loading={isMarkingComplete}
          preserveWidth
          onClick={() => void handleProceedNext()}
          className="rounded-lg font-semibold"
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
        (reviewState?.eligible ||
          surveyState?.eligible ||
          (surveyState?.historicalResponseLocked &&
            surveyState.historicalResponse) ||
          certificateReady) ? (
        <div className="flex flex-wrap items-center gap-2">
          {reviewState?.eligible ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setReviewDialogOpen(true)}
              className="rounded-lg font-semibold"
            >
              <Star
                aria-hidden="true"
                className="size-4 text-warning"
                fill={reviewState.review ? "currentColor" : "none"}
              />
              <span>
                {reviewState.review
                  ? `${t.courseReview.ratedBadge(reviewState.review.rating)} · ${t.courseReview.editReviewBtn}`
                  : t.courseReview.rateCourseBtn}
              </span>
            </Button>
          ) : null}
          {surveyState?.eligible ||
          (surveyState?.historicalResponseLocked &&
            surveyState.historicalResponse) ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setSurveyDialogOpen(true)}
              className="rounded-lg font-semibold"
            >
              <ClipboardList aria-hidden="true" className="size-4" />
              <span>
                {surveyState.historicalResponseLocked
                  ? t.courseSurvey.viewHistoricalBtn
                  : surveyState.response
                    ? t.courseSurvey.editSurveyBtn
                    : t.courseSurvey.takeSurveyBtn}
              </span>
            </Button>
          ) : null}
          {certificateReady ? (
            <Button
              asChild
              className="rounded-lg font-semibold"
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
