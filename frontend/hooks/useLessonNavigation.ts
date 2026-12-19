"use client";

import { useState } from "react";
import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { toast } from "sonner";
import type { StudioTab } from "@/components/courses/player/lesson-player-rules";
import type { Messages } from "@/lib/i18n/types";
import type { LearnerCourseReviewState } from "@/types/course-review";
import type { Lesson } from "@/types";

export function isTargetLessonLocked({
  targetIndex,
  lessons,
  unmetPreCourseCount,
  firstBlockingChapterIndex,
}: {
  targetIndex: number;
  lessons: Pick<Lesson, "locked">[];
  unmetPreCourseCount: number;
  firstBlockingChapterIndex: number;
}) {
  return (
    targetIndex < 0 ||
    Boolean(lessons[targetIndex]?.locked) ||
    unmetPreCourseCount > 0 ||
    (firstBlockingChapterIndex >= 0 && targetIndex > firstBlockingChapterIndex)
  );
}

export function useLessonNavigation({
  courseId,
  lessons,
  currentLessonId,
  currentLessonCompleted,
  nextLessonId,
  isMarkingComplete,
  unmetPreCourseCount,
  firstBlockingChapterIndex,
  nextChapterLocked,
  chapterQuizMet,
  chapterHomeworkMet,
  canComplete,
  certificateReady,
  certificationEnabled,
  incompleteReason,
  d,
  router,
  setActiveTab,
  markAsCompleted,
  maybeAutoOpenReview,
}: {
  courseId: string;
  lessons: Lesson[];
  currentLessonId: string | undefined;
  currentLessonCompleted: boolean;
  nextLessonId: string | undefined;
  isMarkingComplete: boolean;
  unmetPreCourseCount: number;
  firstBlockingChapterIndex: number;
  nextChapterLocked: boolean;
  chapterQuizMet: boolean;
  chapterHomeworkMet: boolean;
  canComplete: boolean;
  certificateReady: boolean;
  certificationEnabled: boolean;
  incompleteReason: string;
  d: Messages["learningUi"];
  router: AppRouterInstance;
  setActiveTab: (tab: StudioTab) => void;
  markAsCompleted: (options?: {
    suppressAutoPrompt?: boolean;
  }) => Promise<{
    saved: boolean;
    approved?: boolean;
    reviewState: LearnerCourseReviewState | null;
  }>;
  maybeAutoOpenReview: (state: LearnerCourseReviewState | null) => boolean;
}) {
  const [pendingTargetLessonId, setPendingTargetLessonId] = useState<
    string | null
  >(null);

  const handleNavigateToLesson = async (targetLessonId: string) => {
    if (!currentLessonId || isMarkingComplete || targetLessonId === currentLessonId) {
      return;
    }
    const targetIndex = lessons.findIndex((l) => l.id === targetLessonId);
    const targetLocked = isTargetLessonLocked({
      targetIndex,
      lessons,
      unmetPreCourseCount,
      firstBlockingChapterIndex,
    });
    if (targetLocked) {
      setActiveTab("work");
      toast.error(
        !chapterQuizMet ? d.assessmentRequiredToast : d.homeworkRequiredToast,
      );
      return;
    }
    if (currentLessonCompleted) {
      router.push(`/courses/${courseId}/lessons/${targetLessonId}`);
      return;
    }
    if (canComplete) {
      const { saved } = await markAsCompleted();
      if (!saved) return;
      router.push(`/courses/${courseId}/lessons/${targetLessonId}`);
      return;
    }
    setPendingTargetLessonId(targetLessonId);
  };

  const handleProceedNext = async () => {
    if (isMarkingComplete) return;
    if (nextChapterLocked || !chapterQuizMet || !chapterHomeworkMet) {
      setActiveTab("work");
      toast.error(
        !chapterQuizMet ? d.assessmentRequiredToast : d.homeworkRequiredToast,
      );
      return;
    }
    if (currentLessonCompleted) {
      if (nextLessonId) {
        router.push(`/courses/${courseId}/lessons/${nextLessonId}`);
      } else if (certificateReady) {
        router.push(`/courses/${courseId}/certificate`);
      }
      return;
    }
    if (canComplete) {
      const {
        saved,
        approved,
        reviewState: latestReview,
      } = await markAsCompleted({
        suppressAutoPrompt: true,
      });
      if (!saved) return;
      if (nextLessonId) {
        router.push(`/courses/${courseId}/lessons/${nextLessonId}`);
      } else if (maybeAutoOpenReview(latestReview)) {
        return;
      } else if (approved && certificationEnabled) {
        router.push(`/courses/${courseId}/certificate`);
      }
      return;
    }
    if (nextLessonId) {
      setPendingTargetLessonId(nextLessonId);
    } else {
      toast.error(incompleteReason);
    }
  };

  return {
    pendingTargetLessonId,
    setPendingTargetLessonId,
    handleNavigateToLesson,
    handleProceedNext,
  };
}
