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
import { useStudyClock } from "@/hooks/useStudyClock";
import { type WatermarkIdentity } from "@/components/learning/ContentWatermarkOverlay";
import {
  getLessonPlayerRules,
  videoThreshold,
  type StudioTab,
} from "@/components/courses/player/lesson-player-rules";

const HEARTBEAT_MS = 15_000;
function pendingWatch(key: string) {
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isInteger(value) && value > 0 && value <= 86400 ? value : 0;
  } catch {
    return 0;
  }
}

function recordWatch(key: string, value: number, confirmed = false) {
  try {
    if (confirmed) {
      if (pendingWatch(key) <= value) sessionStorage.removeItem(key);
    } else if (value > pendingWatch(key))
      sessionStorage.setItem(key, String(value));
  } catch {}
}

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
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>("content");
  const [focusMode, setFocusMode] = useState(false);
  const [pendingTargetLessonId, setPendingTargetLessonId] = useState<
    string | null
  >(null);
  const [reviewState, setReviewState] =
    useState<LearnerCourseReviewState | null>(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [surveyState, setSurveyState] =
    useState<LearnerCourseSurveyState | null>(null);
  const [surveyDialogOpen, setSurveyDialogOpen] = useState(false);
  const contentEndRef = useRef<HTMLDivElement | null>(null);
  const autoCompletedRef = useRef(false);
  const autoCompleteRetryAtRef = useRef(0);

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
  const effectiveVideoDuration = dbVideoDuration ?? videoDuration;

  const studySeconds = useStudyClock(
    Boolean(currentLesson && !currentLesson.locked) &&
      (hasVideoLesson
        ? videoPlaying
        : hasPrimaryAudioAsset
          ? audioPlaying
          : true),
  );
  const serverWatchSeconds = currentLesson?.watchTime ?? 0;
  const totalSeconds = Math.min(
    86400,
    Math.max(serverWatchSeconds, (initialWatch ?? 0) + studySeconds),
  );
  const lessonAlreadyCompleted = Boolean(currentLesson?.completed);
  const activeLessonId = currentLesson?.id;

  const totalRef = useRef(0);

  useEffect(() => {
    totalRef.current = totalSeconds;
  }, [totalSeconds]);

  useEffect(() => {
    if (
      !token ||
      !activeLessonId ||
      currentLesson?.locked ||
      lessonAlreadyCompleted
    )
      return;
    let confirmed = serverWatchSeconds;
    const pending = new Set<number>();

    const flush = () => {
      const value = totalRef.current;
      if (value <= confirmed || pending.has(value)) return;
      recordWatch(watchKey, value);
      pending.add(value);
      void updateVideoProgress(
        { lessonId: activeLessonId, courseId, watchTime: value },
        token,
      )
        .then((row) => {
          if (!Number.isFinite(row?.watchTime)) return;
          confirmed = Math.max(confirmed, row.watchTime);
          recordWatch(watchKey, confirmed, true);
        })
        .catch(() => undefined)
        .finally(() => pending.delete(value));
    };
    const onVisibility = () => {
      if (document.hidden) flush();
    };

    const timer = window.setInterval(flush, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [
    watchKey,
    token,
    activeLessonId,
    currentLesson?.locked,
    courseId,
    serverWatchSeconds,
    lessonAlreadyCompleted,
  ]);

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

        await updateVideoProgress(
          {
            lessonId: currentLesson.id,
            courseId: courseId,
            completed: true,
            watchTime: totalRef.current,
            ...(hasVideoLesson && effectiveVideoDuration
              ? { videoDurationSeconds: Math.floor(effectiveVideoDuration) }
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
      effectiveVideoDuration,
    ],
  );

  const contentExists = Boolean(currentLesson?.content?.trim());
  useEffect(() => {
    const el = contentEndRef.current;
    if (!el || !contentExists || scrolledToEnd) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setScrolledToEnd(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [contentExists, scrolledToEnd, activeTab]);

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
  useEffect(() => {
    if (
      !hasVideoLesson ||
      !currentLesson ||
      currentLesson.locked ||
      currentLesson.completed ||
      currentHasUnmetRequiredQuiz ||
      currentHasUnmetRequiredHw ||
      autoCompletedRef.current ||
      completionLock.current ||
      Date.now() < autoCompleteRetryAtRef.current
    ) {
      return;
    }
    const required = videoThreshold(
      dbVideoDuration,
      effectiveVideoDuration,
      currentLesson.videoCompletionPercent ?? 100,
      currentLesson.minReadMinutes ?? 0,
    );
    if (required > 0 && totalSeconds >= required) {
      const timer = window.setTimeout(() => {
        if (completionLock.current) return;
        autoCompletedRef.current = true;
        void markAsCompleted();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    currentHasUnmetRequiredHw,
    currentHasUnmetRequiredQuiz,
    currentLesson,
    dbVideoDuration,
    effectiveVideoDuration,
    hasVideoLesson,
    markAsCompleted,
    totalSeconds,
  ]);

  if (isLoading || redirecting) return { status: "loading", d } as const;
  if (loadError) return { status: "error", d, loadCourseData } as const;
  if (!course || !currentLesson) return { status: "missing", d } as const;

  const {
    completedLessons,
    totalLessons,
    currentIndex,
    prevLesson,
    nextLesson,
    hasNonVideoPrimaryAsset,
    hasRichContent,
    attachments,
    glossaryItems,
    assessmentLinks,
    chapterAssessments,
    chapterRequiredAssessments,
    courseLevelAssessments,
    unmetPreCourseAssessments,
    chapterHomework,
    workCount,
    firstBlockingChapterIndex,
    isBlockedByPreviousChapter,
    blockingLesson,
    blockingLessonQuizzes,
    blockingLessonHomework,
    blockingReturnedHomework,
    currentChapterReturnedHomework,
    nextChapterLocked,
    rule,
    chapterHomeworkMet,
    requireScrollEnd,
    ruleMet,
    chapterQuizMet,
    canComplete,
    certificationEnabled,
    requiredHomeworkState,
    chapterHomeworkState,
    chapterRequiredAssessmentState,
    chapterAssessmentState,
    courseRequiredAssessmentState,
    certificateReady: meetsRequirements,
    tabs,
    effectiveTab,
    incompleteReason,
  } = getLessonPlayerRules({
    d,
    course,
    currentLesson,
    homework,
    passedAssessmentIds,
    scrolledToEnd,
    activeTab,
    primaryMedia,
    hasPrimaryVideoAsset,
    hasVideoLesson,
    dbVideoDuration,
    effectiveVideoDuration,
    totalSeconds,
  });

  const certificateReady = hasCertificate && meetsRequirements;
  const handleNavigateToLesson = async (targetLessonId: string) => {
    if (isMarkingComplete || targetLessonId === currentLesson.id) return;
    const targetIndex = course.lessons.findIndex(
      (l) => l.id === targetLessonId,
    );
    const targetLocked =
      targetIndex < 0 ||
      course.lessons[targetIndex].locked ||
      unmetPreCourseAssessments.length > 0 ||
      (firstBlockingChapterIndex >= 0 &&
        targetIndex > firstBlockingChapterIndex);
    if (targetLocked) {
      setActiveTab("work");
      toast.error(
        !chapterQuizMet ? d.assessmentRequiredToast : d.homeworkRequiredToast,
      );
      return;
    }
    if (currentLesson.completed) {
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
    if (currentLesson.completed) {
      if (nextLesson) {
        router.push(`/courses/${courseId}/lessons/${nextLesson.id}`);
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
      if (nextLesson) {
        router.push(`/courses/${courseId}/lessons/${nextLesson.id}`);
      } else if (maybeAutoOpenReview(latestReview)) {
        return;
      } else if (approved && certificationEnabled) {
        router.push(`/courses/${courseId}/certificate`);
      }
      return;
    }
    if (nextLesson) {
      setPendingTargetLessonId(nextLesson.id);
    } else {
      toast.error(incompleteReason);
    }
  };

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
    setVideoDuration,
    setVideoPlaying,
    setAudioPlaying,
    scrolledToEnd,
    setActiveTab,
    focusMode,
    setFocusMode,
    pendingTargetLessonId,
    setPendingTargetLessonId,
    reviewState,
    setReviewState,
    reviewDialogOpen,
    setReviewDialogOpen,
    surveyState,
    setSurveyState,
    surveyDialogOpen,
    setSurveyDialogOpen,
    contentEndRef,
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
    completedLessons,
    totalLessons,
    currentIndex,
    prevLesson,
    nextLesson,
    hasNonVideoPrimaryAsset,
    hasRichContent,
    attachments,
    glossaryItems,
    assessmentLinks,
    chapterAssessments,
    chapterRequiredAssessments,
    courseLevelAssessments,
    unmetPreCourseAssessments,
    chapterHomework,
    workCount,
    firstBlockingChapterIndex,
    isBlockedByPreviousChapter,
    blockingLesson,
    blockingLessonQuizzes,
    blockingLessonHomework,
    blockingReturnedHomework,
    currentChapterReturnedHomework,
    nextChapterLocked,
    rule,
    requireScrollEnd,
    ruleMet,
    chapterQuizMet,
    canComplete,
    certificationEnabled,
    requiredHomeworkState,
    chapterHomeworkState,
    chapterRequiredAssessmentState,
    chapterAssessmentState,
    courseRequiredAssessmentState,
    certificateReady,
    tabs,
    effectiveTab,
    incompleteReason,
    handleNavigateToLesson,
    handleProceedNext,
  } as const;
}

export type CourseLessonPlayer = Extract<
  ReturnType<typeof useCourseLessonPlayer>,
  { status: "ready" }
>;
