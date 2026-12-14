"use client";

import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { FileQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCourseLessonPlayer } from "@/hooks/useCourseLessonPlayer";
import { LessonTopBar } from "./player/LessonTopBar";
import { LessonAssessmentBanner } from "./player/LessonAssessmentBanner";
import { LessonContentTabs } from "./player/LessonContentTabs";
import { LessonNavigation } from "./player/LessonNavigation";
import { LessonCurriculumSidebar } from "./player/LessonCurriculumSidebar";
import { LeaveLessonConfirmDialog } from "./player/LeaveLessonConfirmDialog";
import { LessonFeedbackDialogs } from "./player/LessonFeedbackDialogs";

interface VideoPlayerProps {
  courseId: string;
  lessonId: string;
}

export default function VideoPlayer({ courseId, lessonId }: VideoPlayerProps) {
  const { data } = useSession();
  return (
    <LessonSession
      key={JSON.stringify([data?.user?.id, courseId, lessonId])}
      courseId={courseId}
      lessonId={lessonId}
    />
  );
}

function LessonSession({ courseId, lessonId }: VideoPlayerProps) {
  const player = useCourseLessonPlayer(courseId, lessonId);
  const { d } = player;
  if (player.status === "loading") {
    return (
      <LoadingRegion label={d.loadingLesson} className="space-y-6">
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="space-y-4">
            <Skeleton className="aspect-video w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
          <Skeleton className="h-[28rem] w-full rounded-xl" />
        </div>
      </LoadingRegion>
    );
  }

  if (player.status === "error") {
    return (
      <ErrorState
        title={d.lessonLoadFailed}
        message={d.lessonLoadHint}
        onRetry={player.loadCourseData}
        action={
          <Button variant="ghost" asChild>
            <Link href={`/courses/${courseId}`}>{d.backToCourse}</Link>
          </Button>
        }
      />
    );
  }

  if (player.status === "missing") {
    return (
      <EmptyState
        icon={FileQuestion}
        title={d.lessonNotFound}
        description={d.lessonNotFoundHint}
        action={
          <Button asChild>
            <Link href={`/courses/${courseId}`}>{d.backToCourse}</Link>
          </Button>
        }
      />
    );
  }

  const { focusMode } = player;
  return (
    <div className="space-y-5">
      <LessonTopBar player={player} />
      <LessonAssessmentBanner player={player} />
      <div
        className={cn(
          "grid grid-cols-1 gap-6",
          focusMode ? "w-full" : "lg:grid-cols-[minmax(0,1fr)_21rem]",
        )}
      >
        <article className="min-w-0 space-y-5">
          <LessonContentTabs player={player} />
          <LessonNavigation player={player} />
        </article>
        {!focusMode ? <LessonCurriculumSidebar player={player} /> : null}
      </div>
      <LeaveLessonConfirmDialog player={player} />
      <LessonFeedbackDialogs player={player} />
    </div>
  );
}
