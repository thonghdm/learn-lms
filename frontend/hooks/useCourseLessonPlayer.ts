"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  fetchCourseById,
  fetchCourseHomework,
  fetchLearnerCourseReview,
  fetchLearnerCourseSurvey,
  getCourseVideosProgress,
  updateVideoProgress,
  checkEnrollmentStatus,
} from "@/lib/api";
import { Course, Lesson, LessonWithProgress } from "@/types";
import type { CourseHomeworkResponse } from "@/types/course-homework";
import type {
  LearnerCourseReviewState,
  LearnerCourseSurveyState,
} from "@/types/course-review";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSiteSettings } from "@/lib/site-settings-context";
import { useAdminResource } from "@/hooks/useAdminResource";
import { type WatermarkIdentity } from "@/components/learning/ContentWatermarkOverlay";
import {
  getLessonPlayerRules,
  type StudioTab,
} from "@/components/courses/player/lesson-player-rules";
import { useLessonNavigation } from "@/hooks/useLessonNavigation";
import {
  pendingWatch,
  recordWatch,
  useLessonPlaybackSync,
} from "@/hooks/useLessonPlaybackSync";

export function useCourseLessonPlayer(courseId: string, lessonId: string) {
  const { data: session, status } = useSession();
  const token = session?.accessToken;
  const watchKey = JSON.stringify([
    "lesson-watch",
    session?.user?.id,
    courseId,
    lessonId,
  ]);
  const router = useRouter();
  const { t } = useLocale();
  const d = t.learningUi;
  const { settings } = useSiteSettings();
  const identity = useAdminResource<WatermarkIdentity>(
    settings.watermarkEnabled && session ? "/users/profile" : null,
  );

  const [course, setCourse] = useState<Course | null>(null);
  const [currentLesson, setCurrentLesson] = useState<LessonWithProgress | null>(
    null,
  );
  const [homework, setHomework] = useState<CourseHomeworkResponse | null>(null);
  const [passedAssessmentIds, setPassedAssessmentIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [redirecting, setRedirecting] = useState(false);
  const dataRequest = useRef<AbortController | null>(null);
  const completionLock = useRef(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasCertificate, setHasCertificate] = useState(false);
  const [initialWatch, setInitialWatch] = useState<number | null>(null);
  const [overallProgress, setOverallProgress] = useState(0);
  const [isMarkingComplete, setIsMarkingComplete] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("content");
  const [focusMode, setFocusMode] = useState(false);
  const [reviewState, setReviewState] =
    useState<LearnerCourseReviewState | null>(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [surveyState, setSurveyState] =
    useState<LearnerCourseSurveyState | null>(null);
  const [surveyDialogOpen, setSurveyDialogOpen] = useState(false);
  const autoCompletedRef = useRef(false);
  const autoCompleteRetryAtRef = useRef(0);
  const totalWatchRef = useRef(0);
  const effectiveDurationRef = useRef<number | null>(null);

  const primaryMedia = currentLesson?.primaryMedia ?? null;
  const hasPrimaryVideoAsset = Boolean(
    primaryMedia && primaryMedia.mimeType.startsWith("video/"),
  );
  const hasPrimaryAudioAsset = Boolean(
    primaryMedia && primaryMedia.mimeType.startsWith("audio/"),
  );
  const effectiveVideoUrl = currentLesson
    ? currentLesson.videoUrl ||
      (hasPrimaryVideoAsset && primaryMedia ? primaryMedia.url : null)
    : null;
  const hasVideoLesson = Boolean(effectiveVideoUrl);
  const dbVideoDuration =
    currentLesson?.videoDurationSeconds &&
    currentLesson.videoDurationSeconds > 0
      ? currentLesson.videoDurationSeconds
      : null;

  const maybeAutoOpenReview = useCallback(
    (state: LearnerCourseReviewState | null) => {
      if (!state?.eligible || state.review) return false;
      try {
        const key = `course-review-prompted:${courseId}`;
        if (window.sessionStorage.getItem(key)) return false;
        window.sessionStorage.setItem(key, "1");
      } catch {}
      setReviewDialogOpen(true);
      return true;
    },
    [courseId],
  );

  const markAsCompleted = useCallback(
    async (options?: {
      suppressAutoPrompt?: boolean;
    }): Promise<{
      saved: boolean;
      approved?: boolean;
      reviewState: LearnerCourseReviewState | null;
    }> => {
      if (!currentLesson || !token || completionLock.current) {
        return { saved: false, reviewState: null };
      }

      const request = dataRequest.current;
      completionLock.current = true;
      try {
        setIsMarkingComplete(true);
        const videoDurationSeconds = effectiveDurationRef.current;

        await updateVideoProgress(
          {
            lessonId: currentLesson.id,
            courseId: courseId,
            completed: true,
            watchTime: totalWatchRef.current,
            ...(hasVideoLesson && videoDurationSeconds
              ? { videoDurationSeconds: Math.floor(videoDurationSeconds) }
              : {}),
          },
          token,
        );

        if (request?.signal.aborted) return { saved: false, reviewState: null };
        recordWatch(watchKey, 86400, true);
        setCurrentLesson((lesson) =>
          lesson ? { ...lesson, completed: true } : lesson,
        );
        const [refreshed, refreshedReview] = await Promise.all([
          getCourseVideosProgress(courseId, token).catch(() => null),
          fetchLearnerCourseReview(courseId, token).catch(() => null),
        ]);
        if (request?.signal.aborted) return { saved: false, reviewState: null };
        setHasCertificate(refreshed?.hasCertificate === true);
        setCourse((prev) =>
          prev
            ? {
                ...prev,
                lessons: prev.lessons.map((l) =>
                  l.id === currentLesson.id ? { ...l, completed: true } : l,
                ),
              }
            : prev,
        );
        if (refreshed) setOverallProgress(refreshed.overallProgress);
        if (refreshedReview) {
          setReviewState(refreshedReview);
          if (!options?.suppressAutoPrompt) {
            maybeAutoOpenReview(refreshedReview);
          }
        }
        autoCompleteRetryAtRef.current = 0;
        toast.success(d.lessonSaved);
        return {
          saved: true,
          approved: refreshed?.hasCertificate === true,
          reviewState: refreshedReview,
        };
      } catch (error) {
        if (request?.signal.aborted) return { saved: false, reviewState: null };
        autoCompletedRef.current = false;
        autoCompleteRetryAtRef.current = Date.now() + 15_000;
        console.error("Error marking lesson as completed:", error);
        const code = (
          error as { response?: { data?: { code?: string } } } | undefined
        )?.response?.data?.code;
        toast.error(
          code === "ASSESSMENT_REQUIRED_NOT_PASSED"
            ? d.assessmentRequiredToast
            : code === "HOMEWORK_REQUIRED_NOT_SUBMITTED"
              ? d.homeworkRequiredToast
              : code === "LESSON_CONDITIONS_NOT_MET"
                ? d.conditionsNotMetToast
                : d.progressFailed,
        );
        return { saved: false, reviewState: null };
      } finally {
        completionLock.current = false;
        setIsMarkingComplete(false);
      }
    },
    [
      courseId,
      currentLesson,
      watchKey,
      d.assessmentRequiredToast,
      d.conditionsNotMetToast,
      d.homeworkRequiredToast,
      d.lessonSaved,
      d.progressFailed,
      hasVideoLesson,
      maybeAutoOpenReview,
      token,
    ],
  );

  const currentHasUnmetRequiredQuiz = Boolean(
    currentLesson &&
    (course?.assessmentLinks ?? []).some(
      (link) =>
        link.placement === "CHAPTER" &&
        link.chapterId === currentLesson.id &&
        link.requiredForCompletion &&
        !passedAssessmentIds.has(link.assessmentId),
    ),
  );
  const currentHasUnmetRequiredHw = Boolean(
    currentLesson &&
    homework?.homeworkEnabled &&
    homework.items.some(
      (item) =>
        item.lessonId === currentLesson.id &&
        item.requiredForCompletion &&
        item.submission?.currentStatus !== "SUBMITTED" &&
        item.submission?.currentStatus !== "APPROVED",
    ),
  );

  const playback = useLessonPlaybackSync({
    token,
    courseId,
    watchKey,
    currentLesson,
    initialWatch,
    hasPrimaryAudioAsset,
    hasVideoLesson,
    dbVideoDuration,
    currentHasUnmetRequiredQuiz,
    currentHasUnmetRequiredHw,
    activeTab,
    completionLock,
    autoCompletedRef,
    autoCompleteRetryAtRef,
    markAsCompleted,
  });

  useEffect(() => {
    totalWatchRef.current = playback.totalSeconds;
    effectiveDurationRef.current = playback.effectiveVideoDuration;
  }, [playback.effectiveVideoDuration, playback.totalSeconds]);

  const loadCourseData = useCallback(async () => {
    if (!token) return;
    dataRequest.current?.abort();
    const controller = new AbortController();
    dataRequest.current = controller;
    const { signal } = controller;
    try {
      setIsLoading(true);
      setLoadError(false);

      const enrollmentStatus = await checkEnrollmentStatus(
        courseId,
        token,
        signal,
      );

      if (signal.aborted) return;
      if (!enrollmentStatus.isEnrolled) {
        setRedirecting(true);
        toast.error(d.enrollmentRequired);
        router.push(`/courses/${courseId}`);
        return;
      }

      const [courseData, progressData, homeworkData, reviewData, surveyData] =
        await Promise.all([
          fetchCourseById(courseId, token, signal),
          getCourseVideosProgress(courseId, token, signal),
          fetchCourseHomework(courseId, token, signal).catch(() => null),
          fetchLearnerCourseReview(courseId, token, signal).catch(() => null),
          fetchLearnerCourseSurvey(courseId, token, signal).catch(() => null),
        ]);

      if (signal.aborted) return;
      const lessonsWithProgress = courseData.lessons.map((lesson: Lesson) => {
        const progressLesson = progressData.lessons.find(
          (p: { id: string; completed: boolean; watchTime: number }) =>
            p.id === lesson.id,
        );
        return {
          ...lesson,
          completed: progressLesson?.completed || false,
          watchTime: progressLesson?.watchTime || 0,
        };
      });

      const sortedLessons = lessonsWithProgress.sort(
        (a: LessonWithProgress, b: LessonWithProgress) => a.order - b.order,
      );

      setCourse({
        ...courseData,
        lessons: sortedLessons,
      });
      setHasCertificate(progressData.hasCertificate === true);
      setOverallProgress(progressData.overallProgress);
      setHomework(homeworkData as CourseHomeworkResponse | null);
      setReviewState(reviewData);
      setSurveyState(surveyData);
      setPassedAssessmentIds(
        new Set<string>(
          Array.isArray(progressData.passedAssessmentIds)
            ? progressData.passedAssessmentIds
            : [],
        ),
      );

      const current = sortedLessons.find(
        (l: LessonWithProgress) => l.id === lessonId,
      );
      setInitialWatch(
        (previous) =>
          previous ??
          Math.max(
            current?.watchTime ?? 0,
            current && !current.locked && !current.completed
              ? pendingWatch(watchKey)
              : 0,
          ),
      );
      setCurrentLesson(current || null);
      autoCompleteRetryAtRef.current = 0;
    } catch (error) {
      if (signal.aborted) return;
      console.error("Error loading course data:", error);
      setLoadError(true);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [courseId, lessonId, token, router, d.enrollmentRequired, watchKey]);

  useEffect(() => {
    if (status === "loading") return;
    if (!token) {
      router.push("/auth/signin");
      return;
    }

    let disposed = false;
    void Promise.resolve().then(() => {
      if (!disposed) return loadCourseData();
    });
    return () => {
      disposed = true;
      dataRequest.current?.abort();
    };
  }, [status, token, loadCourseData, router]);

  const refreshHomework = async () => {
    if (!token) return;
    const signal = dataRequest.current?.signal;
    const [updated, latest] = await Promise.all([
      fetchCourseHomework(courseId, token, signal).catch(() => null),
      fetchCourseById(courseId, token, signal).catch(() => null),
    ]);
    if (signal?.aborted) return;
    if (updated) setHomework(updated);
    if (latest) {
      const locks = new Map<string, boolean>(
        latest.lessons.map((l: Lesson) => [l.id, Boolean(l.locked)]),
      );
      setCourse((prev) =>
        prev
          ? {
              ...prev,
              lessons: prev.lessons.map((l) => ({
                ...l,
                locked: locks.get(l.id) ?? true,
              })),
            }
          : prev,
      );
    }
  };

  const rules =
    course && currentLesson
      ? getLessonPlayerRules({
          d,
          course,
          currentLesson,
          homework,
          passedAssessmentIds,
          scrolledToEnd: playback.scrolledToEnd,
          activeTab,
          primaryMedia,
          hasPrimaryVideoAsset,
          hasVideoLesson,
          dbVideoDuration,
          effectiveVideoDuration: playback.effectiveVideoDuration,
          totalSeconds: playback.totalSeconds,
        })
      : null;

  const certificateReady = Boolean(
    rules && hasCertificate && rules.certificateReady,
  );

  const navigation = useLessonNavigation({
    courseId,
    lessons: course?.lessons ?? [],
    currentLessonId: currentLesson?.id,
    currentLessonCompleted: Boolean(currentLesson?.completed),
    nextLessonId: rules?.nextLesson?.id,
    isMarkingComplete,
    unmetPreCourseCount: rules?.unmetPreCourseAssessments.length ?? 0,
    firstBlockingChapterIndex: rules?.firstBlockingChapterIndex ?? -1,
    nextChapterLocked: rules?.nextChapterLocked ?? false,
    chapterQuizMet: rules?.chapterQuizMet ?? false,
    chapterHomeworkMet: rules?.chapterHomeworkMet ?? false,
    canComplete: rules?.canComplete ?? false,
    certificateReady,
    certificationEnabled: rules?.certificationEnabled ?? false,
    incompleteReason: rules?.incompleteReason ?? "",
    d,
    router,
    setActiveTab,
    markAsCompleted,
    maybeAutoOpenReview,
  });

  if (isLoading || redirecting) return { status: "loading", d } as const;
  if (loadError) return { status: "error", d, loadCourseData } as const;
  if (!course || !currentLesson || !rules) {
    return { status: "missing", d } as const;
  }

  return {
    status: "ready",
    courseId,
    token,
    router,
    t,
    d,
    identity,
    course,
    currentLesson,
    homework,
    passedAssessmentIds,
    overallProgress,
    isMarkingComplete,
    setVideoDuration: playback.setVideoDuration,
    setVideoPlaying: playback.setVideoPlaying,
    setAudioPlaying: playback.setAudioPlaying,
    scrolledToEnd: playback.scrolledToEnd,
    setActiveTab,
    focusMode,
    setFocusMode,
    pendingTargetLessonId: navigation.pendingTargetLessonId,
    setPendingTargetLessonId: navigation.setPendingTargetLessonId,
    reviewState,
    setReviewState,
    reviewDialogOpen,
    setReviewDialogOpen,
    surveyState,
    setSurveyState,
    surveyDialogOpen,
    setSurveyDialogOpen,
    contentEndRef: playback.contentEndRef,
    primaryMedia,
    hasPrimaryAudioAsset,
    effectiveVideoUrl,
    refreshHomework,
    refreshReviewState: async () => {
      if (!token) return;
      const latest = await fetchLearnerCourseReview(courseId, token).catch(
        () => null,
      );
      if (latest) setReviewState(latest);
    },
    refreshSurveyState: async () => {
      if (!token) return;
      const latest = await fetchLearnerCourseSurvey(courseId, token).catch(
        () => null,
      );
      if (latest) setSurveyState(latest);
    },
    completedLessons: rules.completedLessons,
    totalLessons: rules.totalLessons,
    currentIndex: rules.currentIndex,
    prevLesson: rules.prevLesson,
    nextLesson: rules.nextLesson,
    hasNonVideoPrimaryAsset: rules.hasNonVideoPrimaryAsset,
    hasRichContent: rules.hasRichContent,
    attachments: rules.attachments,
    glossaryItems: rules.glossaryItems,
    assessmentLinks: rules.assessmentLinks,
    chapterAssessments: rules.chapterAssessments,
    chapterRequiredAssessments: rules.chapterRequiredAssessments,
    courseLevelAssessments: rules.courseLevelAssessments,
    unmetPreCourseAssessments: rules.unmetPreCourseAssessments,
    chapterHomework: rules.chapterHomework,
    workCount: rules.workCount,
    firstBlockingChapterIndex: rules.firstBlockingChapterIndex,
    isBlockedByPreviousChapter: rules.isBlockedByPreviousChapter,
    blockingLesson: rules.blockingLesson,
    blockingLessonQuizzes: rules.blockingLessonQuizzes,
    blockingLessonHomework: rules.blockingLessonHomework,
    blockingReturnedHomework: rules.blockingReturnedHomework,
    currentChapterReturnedHomework: rules.currentChapterReturnedHomework,
    nextChapterLocked: rules.nextChapterLocked,
    rule: rules.rule,
    requireScrollEnd: rules.requireScrollEnd,
    ruleMet: rules.ruleMet,
    chapterQuizMet: rules.chapterQuizMet,
    canComplete: rules.canComplete,
    certificationEnabled: rules.certificationEnabled,
    requiredHomeworkState: rules.requiredHomeworkState,
    chapterHomeworkState: rules.chapterHomeworkState,
    chapterRequiredAssessmentState: rules.chapterRequiredAssessmentState,
    chapterAssessmentState: rules.chapterAssessmentState,
    courseRequiredAssessmentState: rules.courseRequiredAssessmentState,
    certificateReady,
    tabs: rules.tabs,
    effectiveTab: rules.effectiveTab,
    incompleteReason: rules.incompleteReason,
    handleNavigateToLesson: navigation.handleNavigateToLesson,
    handleProceedNext: navigation.handleProceedNext,
  } as const;
}

export type CourseLessonPlayer = Extract<
  ReturnType<typeof useCourseLessonPlayer>,
  { status: "ready" }
>;
