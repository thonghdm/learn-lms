import { CourseReviewDialog } from "@/components/courses/CourseReviewDialog";
import { CourseSurveyDialog } from "@/components/courses/CourseSurveyDialog";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonFeedbackDialogs({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "courseId"
    | "token"
    | "course"
    | "reviewState"
    | "setReviewState"
    | "reviewDialogOpen"
    | "setReviewDialogOpen"
    | "surveyState"
    | "setSurveyState"
    | "surveyDialogOpen"
    | "setSurveyDialogOpen"
    | "refreshReviewState"
    | "refreshSurveyState"
  >;
}) {
  const {
    courseId,
    token,
    course,
    reviewState,
    setReviewState,
    reviewDialogOpen,
    setReviewDialogOpen,
    surveyState,
    setSurveyState,
    surveyDialogOpen,
    setSurveyDialogOpen,
    refreshReviewState,
    refreshSurveyState,
  } = player;
  return (
    <>
      <CourseReviewDialog
        open={reviewDialogOpen}
        onOpenChange={setReviewDialogOpen}
        courseId={courseId}
        courseTitle={course.title}
        token={token}
        reviewState={reviewState}
        onRefreshState={refreshReviewState}
        onSubmitted={(saved) =>
          setReviewState((prev) =>
            prev
              ? { ...prev, eligible: true, review: saved }
              : {
                  eligible: true,
                  courseCompleted: true,
                  reason: null,
                  review: saved,
                },
          )
        }
      />
      <CourseSurveyDialog
        open={surveyDialogOpen}
        onOpenChange={setSurveyDialogOpen}
        courseId={courseId}
        courseTitle={course.title}
        token={token}
        surveyState={surveyState}
        onRefreshState={refreshSurveyState}
        onSubmitted={(saved) =>
          setSurveyState((prev) => (prev ? { ...prev, response: saved } : prev))
        }
      />
    </>
  );
}
