import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowUpRight, Lock } from "lucide-react";
import type { CourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";

export function LessonAssessmentBanner({
  player,
}: {
  player: Pick<
    CourseLessonPlayer,
    | "d"
    | "passedAssessmentIds"
    | "chapterRequiredAssessments"
    | "unmetPreCourseAssessments"
    | "isBlockedByPreviousChapter"
    | "chapterQuizMet"
  >;
}) {
  const {
    d,
    passedAssessmentIds,
    chapterRequiredAssessments,
    unmetPreCourseAssessments,
    isBlockedByPreviousChapter,
    chapterQuizMet,
  } = player;
  return (
    <>
      {unmetPreCourseAssessments.length === 0 &&
      !isBlockedByPreviousChapter &&
      !chapterQuizMet ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-warning/40 bg-warning-soft/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5 text-sm">
            <Lock
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-warning"
            />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                {d.assessmentRequiredLocked}
              </p>
              <p className="text-xs text-muted-foreground">
                {chapterRequiredAssessments
                  .filter((link) => !passedAssessmentIds.has(link.assessmentId))
                  .map((link) => link.assessment.title)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {chapterRequiredAssessments
              .filter((link) => !passedAssessmentIds.has(link.assessmentId))
              .map((link) => (
                <Button
                  key={link.id}
                  asChild
                  size="sm"
                  className="h-8 rounded-lg text-xs font-semibold"
                >
                  <Link href={`/dashboard/assessments/${link.assessmentId}`}>
                    {d.takeAssessment}
                    <ArrowUpRight aria-hidden="true" className="size-3.5" />
                  </Link>
                </Button>
              ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
