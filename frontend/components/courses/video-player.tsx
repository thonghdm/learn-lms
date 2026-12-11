"use client";

import { ButtonLoading } from "@/components/ui/loading";
import { useState, useEffect, useCallback, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FilePenLine,
  FileQuestion,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  PlayCircle,
  ShieldCheck,
  Star,
  Timer,
  VideoOff,
} from "lucide-react";
import {
  fetchCourseById,
  fetchCourseHomework,
  fetchLearnerCourseReview,
  fetchLearnerCourseSurvey,
  getCourseVideosProgress,
  updateVideoProgress,
  checkEnrollmentStatus,
} from "@/lib/api";
import {
  Course,
  Lesson,
  LessonGlossaryItem,
  LessonWithProgress,
} from "@/types";
import type { CourseHomeworkResponse } from "@/types/course-homework";
import type {
  LearnerCourseReviewState,
  LearnerCourseSurveyState,
} from "@/types/course-review";
import { CourseReviewDialog } from "@/components/courses/CourseReviewDialog";
import { CourseSurveyDialog } from "@/components/courses/CourseSurveyDialog";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSiteSettings } from "@/lib/site-settings-context";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useStudyClock } from "@/hooks/useStudyClock";
import { cn } from "@/lib/utils";
import { LessonMedia } from "@/components/learning/LessonMedia";
import {
  ContentWatermarkOverlay,
  type WatermarkIdentity,
} from "@/components/learning/ContentWatermarkOverlay";
import {
  ChapterAssessmentsSection,
  ChapterHomeworkSection,
  LessonAttachmentsSection,
  LessonGlossarySection,
  PrimaryAssetViewer,
} from "@/components/courses/LessonLearningSections";
import {
  LessonConditionsCard,
  formatClock,
  isLessonRuleMet,
  type LessonRuleState,
} from "@/components/courses/LessonConditionsCard";

interface VideoPlayerProps {
  courseId: string;
  lessonId: string;
}

type StudioTab = "content" | "attachments" | "glossary" | "work" | "conditions";

const HEARTBEAT_MS = 15_000;

function parseGlossary(raw: unknown): LessonGlossaryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is { term: string; definition: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as { term?: unknown }).term === "string" &&
        typeof (item as { definition?: unknown }).definition === "string",
    )
    .map((item) => ({
      term: item.term.trim(),
      definition: item.definition.trim(),
    }))
    .filter((item) => item.term.length > 0 && item.definition.length > 0);
}

export default function VideoPlayer({ courseId, lessonId }: VideoPlayerProps) {
  const { data: session, status } = useSession();
  const token = session?.accessToken;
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

  // Study time: video/audio lessons count while playing; reading/PDF lessons while the tab is visible.
  const studySeconds = useStudyClock(
    Boolean(currentLesson) &&
      (hasVideoLesson
        ? videoPlaying
        : hasPrimaryAudioAsset
          ? audioPlaying
          : true),
  );
  const serverWatchSeconds = currentLesson?.watchTime ?? 0;
  const totalSeconds = serverWatchSeconds + studySeconds;
  const lessonAlreadyCompleted = Boolean(currentLesson?.completed);
  const activeLessonId = currentLesson?.id;

  const totalRef = useRef(0);
  const savedRef = useRef(0);

  useEffect(() => {
    totalRef.current = totalSeconds;
  }, [totalSeconds]);

  useEffect(() => {
    if (!token || !activeLessonId || lessonAlreadyCompleted) return;
    savedRef.current = serverWatchSeconds;

    const flush = () => {
      const value = totalRef.current;
      if (value <= savedRef.current) return;
      const previous = savedRef.current;
      savedRef.current = value;
      void updateVideoProgress(
        { lessonId: activeLessonId, courseId, watchTime: value },
        token,
      ).catch(() => {
        savedRef.current = Math.min(savedRef.current, previous);
      });
    };
    const onVisibility = () => {
      if (document.hidden) flush();
    };

    const timer = window.setInterval(flush, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [
    token,
    activeLessonId,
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

      const enrollmentStatus = await checkEnrollmentStatus(courseId, token, signal);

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
      setCurrentLesson(current || null);
      autoCompleteRetryAtRef.current = 0;
    } catch (error) {
      if (signal.aborted) return;
      console.error("Error loading course data:", error);
      setLoadError(true);
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  }, [courseId, lessonId, token, router, d.enrollmentRequired]);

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
    const updated: CourseHomeworkResponse | null = await fetchCourseHomework(
      courseId,
      token,
    ).catch(() => null);
    if (updated) setHomework(updated);
  };

  const maybeAutoOpenReview = useCallback(
    (state: LearnerCourseReviewState | null) => {
      if (!state?.eligible || state.review) return false;
      try {
        const key = `course-review-prompted:${courseId}`;
        if (window.sessionStorage.getItem(key)) return false;
        window.sessionStorage.setItem(key, "1");
      } catch {
        // Ignore sessionStorage errors in restricted browsing contexts.
      }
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
      reviewState: LearnerCourseReviewState | null;
    }> => {
      if (!currentLesson || !token || completionLock.current) {
        return { saved: false, reviewState: null };
      }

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

        setCurrentLesson((lesson) =>
          lesson ? { ...lesson, completed: true } : lesson,
        );
        const [refreshed, refreshedReview] = await Promise.all([
          getCourseVideosProgress(courseId, token).catch(() => null),
          fetchLearnerCourseReview(courseId, token).catch(() => null),
        ]);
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
        return { saved: true, reviewState: refreshedReview };
      } catch (error) {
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

  // Track scrolling to the end of reading content (required for text-only lessons)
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

  // Auto-complete video lessons only when watched time reaches videoCompletionPercent% AND required chapter assessments are passed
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
      currentLesson.completed ||
      currentHasUnmetRequiredQuiz ||
      currentHasUnmetRequiredHw ||
      !effectiveVideoDuration ||
      effectiveVideoDuration <= 0 ||
      autoCompletedRef.current ||
      completionLock.current ||
      Date.now() < autoCompleteRetryAtRef.current
    ) {
      return;
    }
    const pct = currentLesson.videoCompletionPercent ?? 100;
    const videoReq = Math.ceil((effectiveVideoDuration * pct) / 100);
    const required = dbVideoDuration
      ? videoReq
      : Math.max(videoReq, (currentLesson.minReadMinutes ?? 0) * 60);
    if (totalSeconds >= required) {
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

  if (isLoading || redirecting) {
    return (
      <LoadingRegion label={d.loadingLesson} className="space-y-6">
        <Skeleton className="h-16 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="space-y-4">
            <Skeleton className="aspect-video w-full rounded-2xl" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-[28rem] w-full rounded-2xl" />
        </div>
      </LoadingRegion>
    );
  }

  if (loadError) {
    return (
      <ErrorState
        title={d.lessonLoadFailed}
        message={d.lessonLoadHint}
        onRetry={loadCourseData}
        action={
          <Button variant="ghost" asChild>
            <Link href={`/courses/${courseId}`}>{d.backToCourse}</Link>
          </Button>
        }
      />
    );
  }

  if (!course || !currentLesson) {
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

  const completedLessons = course.lessons.filter((l) => l.completed).length;
  const totalLessons = course.lessons.length;
  const currentIndex = course.lessons.findIndex(
    (l) => l.id === currentLesson.id,
  );
  const prevLesson =
    currentIndex > 0 ? course.lessons[currentIndex - 1] : undefined;
  const nextLesson =
    currentIndex >= 0 ? course.lessons[currentIndex + 1] : undefined;

  const hasNonVideoPrimaryAsset = Boolean(
    primaryMedia && !hasPrimaryVideoAsset,
  );
  const hasRichContent = Boolean(currentLesson.content?.trim());
  const attachments = currentLesson.attachments ?? [];
  const glossaryItems = parseGlossary(currentLesson.glossaryJson);

  const assessmentLinks = course.assessmentLinks ?? [];
  const chapterAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "CHAPTER" && link.chapterId === currentLesson.id,
  );
  const chapterRequiredAssessments = chapterAssessments.filter(
    (link) => link.requiredForCompletion,
  );
  const chapterOptionalAssessments = chapterAssessments.filter(
    (link) => !link.requiredForCompletion,
  );
  const courseLevelAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "PRE_COURSE" || link.placement === "POST_COURSE",
  );
  const allRequiredCourseAssessments = assessmentLinks.filter(
    (link) => link.requiredForCompletion,
  );
  const unmetPreCourseAssessments = assessmentLinks.filter(
    (link) =>
      link.placement === "PRE_COURSE" &&
      link.requiredForCompletion &&
      !passedAssessmentIds.has(link.assessmentId),
  );
  const chapterHomework = (course.homeworkAssignments ?? []).filter(
    (hw) => hw.lessonId === currentLesson.id,
  );
  const workCount = chapterAssessments.length + chapterHomework.length;

  // Determine the first lesson index that blocks subsequent chapters due to an unpassed required quiz OR unsubmitted required homework
  const enabledHomeworkItems = homework?.homeworkEnabled ? homework.items : [];
  const firstBlockingChapterIndex = course.lessons.findIndex((lesson) => {
    const hasUnmetQuiz = assessmentLinks.some(
      (link) =>
        link.placement === "CHAPTER" &&
        link.chapterId === lesson.id &&
        link.requiredForCompletion &&
        !passedAssessmentIds.has(link.assessmentId),
    );
    const hasUnmetHw = enabledHomeworkItems.some(
      (item) =>
        item.lessonId === lesson.id &&
        item.requiredForCompletion &&
        item.submission?.currentStatus !== "SUBMITTED" &&
        item.submission?.currentStatus !== "APPROVED",
    );
    return hasUnmetQuiz || hasUnmetHw;
  });
  const isBlockedByPreviousChapter =
    firstBlockingChapterIndex >= 0 && currentIndex > firstBlockingChapterIndex;
  const blockingLesson = isBlockedByPreviousChapter
    ? course.lessons[firstBlockingChapterIndex]
    : null;
  const blockingLessonQuizzes = blockingLesson
    ? assessmentLinks.filter(
        (link) =>
          link.placement === "CHAPTER" &&
          link.chapterId === blockingLesson.id &&
          link.requiredForCompletion &&
          !passedAssessmentIds.has(link.assessmentId),
      )
    : [];
  const blockingLessonHomework = blockingLesson
    ? enabledHomeworkItems.filter(
        (item) =>
          item.lessonId === blockingLesson.id &&
          item.requiredForCompletion &&
          item.submission?.currentStatus !== "SUBMITTED" &&
          item.submission?.currentStatus !== "APPROVED",
      )
    : [];
  const blockingReturnedHomework = blockingLessonHomework.filter(
    (item) => item.submission?.currentStatus === "RETURNED",
  );
  const currentChapterReturnedHomework = enabledHomeworkItems.filter(
    (item) =>
      item.lessonId === currentLesson.id &&
      item.requiredForCompletion &&
      item.submission?.currentStatus === "RETURNED",
  );
  const nextChapterLocked =
    firstBlockingChapterIndex >= 0 && currentIndex >= firstBlockingChapterIndex;

  // Completion rule (mirrors backend)
  const percentRequired = currentLesson.videoCompletionPercent ?? 100;
  const minutesRequired = currentLesson.minReadMinutes ?? 0;
  const rule: LessonRuleState = hasVideoLesson
    ? effectiveVideoDuration && effectiveVideoDuration > 0
      ? {
          kind: "video",
          requiredSeconds: dbVideoDuration
            ? Math.ceil((dbVideoDuration * percentRequired) / 100)
            : Math.max(
                Math.ceil((effectiveVideoDuration * percentRequired) / 100),
                minutesRequired * 60,
              ),
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
      : {
          kind: "videoPending",
          requiredSeconds: 0,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
    : minutesRequired > 0
      ? {
          kind: "read",
          requiredSeconds: minutesRequired * 60,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: minutesRequired,
        }
      : {
          kind: "none",
          requiredSeconds: 0,
          watchedSeconds: totalSeconds,
          percent: percentRequired,
          minutes: 0,
        };

  const homeworkItems = homework?.homeworkEnabled ? homework.items : [];
  const requiredHomeworkItems = homeworkItems.filter(
    (item) => item.requiredForCompletion,
  );
  const chapterRequiredHomework = requiredHomeworkItems.filter(
    (item) => item.lessonId === currentLesson.id,
  );
  const chapterHomeworkMet = chapterRequiredHomework.every(
    (item) =>
      item.submission?.currentStatus === "SUBMITTED" ||
      item.submission?.currentStatus === "APPROVED",
  );

  const requireScrollEnd =
    !hasVideoLesson && !hasNonVideoPrimaryAsset && hasRichContent;
  const ruleMet = currentLesson.completed || isLessonRuleMet(rule);
  const scrollMet =
    currentLesson.completed || !requireScrollEnd || scrolledToEnd;
  const chapterQuizMet = chapterRequiredAssessments.every((link) =>
    passedAssessmentIds.has(link.assessmentId),
  );
  const canComplete =
    !currentLesson.completed &&
    unmetPreCourseAssessments.length === 0 &&
    !isBlockedByPreviousChapter &&
    ruleMet &&
    scrollMet &&
    chapterQuizMet &&
    chapterHomeworkMet;
  const remainingSeconds = Math.max(
    0,
    rule.requiredSeconds - rule.watchedSeconds,
  );
  const certificationEnabled = course.certificationEnabled !== false;

  const approvedOf = (items: typeof homeworkItems) =>
    items.filter((item) => item.submission?.currentStatus === "APPROVED")
      .length;
  const requiredHomeworkState = requiredHomeworkItems.length
    ? {
        current: approvedOf(requiredHomeworkItems),
        total: requiredHomeworkItems.length,
      }
    : null;
  const chapterHomeworkState = chapterRequiredHomework.length
    ? {
        current: approvedOf(chapterRequiredHomework),
        total: chapterRequiredHomework.length,
      }
    : null;
  const chapterRequiredAssessmentState = chapterRequiredAssessments.length
    ? {
        current: chapterRequiredAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: chapterRequiredAssessments.length,
      }
    : null;
  const chapterAssessmentState = chapterOptionalAssessments.length
    ? {
        current: chapterOptionalAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: chapterOptionalAssessments.length,
      }
    : null;
  const courseRequiredAssessmentState = allRequiredCourseAssessments.length
    ? {
        current: allRequiredCourseAssessments.filter((link) =>
          passedAssessmentIds.has(link.assessmentId),
        ).length,
        total: allRequiredCourseAssessments.length,
      }
    : null;

  const certificateReady =
    certificationEnabled &&
    totalLessons > 0 &&
    completedLessons >= totalLessons &&
    (!requiredHomeworkState ||
      requiredHomeworkState.current >= requiredHomeworkState.total) &&
    (!courseRequiredAssessmentState ||
      courseRequiredAssessmentState.current >=
        courseRequiredAssessmentState.total);

  // Build clean, dynamic tabs — only show tabs that have real content
  const tabs: Array<{
    id: StudioTab;
    label: string;
    count?: number;
    icon: typeof BookOpen;
    highlight?: boolean;
  }> = [
    { id: "content", label: d.tabContent, icon: BookOpen },
    ...(attachments.length > 0
      ? [
          {
            id: "attachments" as const,
            label: d.attachmentsTitle,
            count: attachments.length,
            icon: Paperclip,
          },
        ]
      : []),
    ...(glossaryItems.length > 0
      ? [
          {
            id: "glossary" as const,
            label: d.glossaryTitle,
            count: glossaryItems.length,
            icon: BookMarked,
          },
        ]
      : []),
    ...(workCount > 0
      ? [
          {
            id: "work" as const,
            label: d.tabWork,
            count: workCount,
            icon: FilePenLine,
            highlight: true,
          },
        ]
      : []),
    {
      id: "conditions",
      label: d.conditionsTitle,
      icon: ShieldCheck,
    },
  ];

  const effectiveTab = tabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : "content";

  const incompleteReason = !chapterQuizMet
    ? d.assessmentRequiredLocked
    : !chapterHomeworkMet
      ? d.homeworkRequiredLocked
      : !ruleMet
        ? rule.kind === "videoPending"
          ? d.condVideoPending
          : d.completeBlocked(formatClock(remainingSeconds))
        : !scrollMet
          ? d.scrollRequiredHint
          : d.conditionsNotMetToast;

  const handleNavigateToLesson = async (targetLessonId: string) => {
    if (isMarkingComplete || targetLessonId === currentLesson.id) return;
    const targetIndex = course.lessons.findIndex((l) => l.id === targetLessonId);
    const targetLocked =
      unmetPreCourseAssessments.length > 0 ||
      (firstBlockingChapterIndex >= 0 &&
        targetIndex > firstBlockingChapterIndex);
    if (targetLocked) {
      setActiveTab("work");
      toast.error(
        !chapterQuizMet
          ? d.assessmentRequiredToast
          : d.homeworkRequiredToast,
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
        !chapterQuizMet
          ? d.assessmentRequiredToast
          : d.homeworkRequiredToast,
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
      const { saved, reviewState: latestReview } = await markAsCompleted({
        suppressAutoPrompt: true,
      });
      if (!saved) return;
      if (nextLesson) {
        router.push(`/courses/${courseId}/lessons/${nextLesson.id}`);
      } else if (maybeAutoOpenReview(latestReview)) {
        return;
      } else if (certificationEnabled) {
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

  return (
    <div className="space-y-5">
      {/* Top Studio Control Bar */}
      <header className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-xs sm:px-5 lg:flex-row lg:items-center lg:justify-between">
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
          <h1 className="truncate text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {currentLesson.title}
          </h1>
        </div>

        {/* Right Live Controls: Study Timer Pill + Complete CTA + Focus Toggle */}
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
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold tabular-nums transition-colors",
                ruleMet
                  ? "border-success/35 bg-success-soft text-success"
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

          {surveyState?.eligible ? (
            <button
              type="button"
              onClick={() => setSurveyDialogOpen(true)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                surveyState.response
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-indigo-500/35 bg-indigo-500/10 text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300",
              )}
            >
              <ClipboardList aria-hidden="true" className="size-3.5" />
              <span>
                {surveyState.response
                  ? t.courseSurvey.editSurveyBtn
                  : t.courseSurvey.takeSurveyBtn}
              </span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold",
                  surveyState.response
                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-200"
                    : "bg-indigo-500/20 text-indigo-700 dark:text-indigo-200",
                )}
              >
                {surveyState.response
                  ? t.courseSurvey.submittedBadge
                  : t.courseSurvey.pendingBadge}
              </span>
            </button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setFocusMode((v) => !v)}
            className="hidden h-9 w-9 rounded-xl lg:inline-flex"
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

      {/* Clear Banner when current chapter has an unpassed required assessment */}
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

      {/* Main Workspace */}
      <div
        className={cn(
          "grid grid-cols-1 gap-6",
          focusMode
            ? "w-full"
            : "lg:grid-cols-[minmax(0,1fr)_21rem]",
        )}
      >
        {/* Left: Primary Stage + Unified Tabbed Content (or Gate if locked by required quiz) */}
        <article className="min-w-0 space-y-5">
          {unmetPreCourseAssessments.length > 0 ? (
            <section className="space-y-4 rounded-2xl border border-warning/35 bg-card p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
                  <Lock aria-hidden="true" className="size-5" />
                </span>
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-foreground">
                    {d.preCourseLockedTitle}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {d.preCourseLockedHint}
                  </p>
                </div>
              </div>
              <div className="space-y-2.5">
                {unmetPreCourseAssessments.map((link) => (
                  <div
                    key={link.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-4"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <Badge variant="info" className="mb-1 h-5 px-2 text-[10px]">
                        {d.condRequired}
                      </Badge>
                      <p className="font-semibold text-foreground">
                        {link.assessment.title}
                      </p>
                    </div>
                    <Button asChild size="sm" className="rounded-lg font-semibold">
                      <Link href={`/dashboard/assessments/${link.assessmentId}`}>
                        {d.takeAssessment}
                        <ArrowUpRight aria-hidden="true" className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ) : isBlockedByPreviousChapter && blockingLesson ? (
            <section className="space-y-4 rounded-2xl border border-warning/35 bg-card p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft text-warning">
                  <Lock aria-hidden="true" className="size-5" />
                </span>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-bold text-foreground">
                    {d.chapterLockedTitle}
                  </h2>
                  {blockingReturnedHomework.length > 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {d.chapterLockedReturnedHomeworkHint(
                        blockingLesson.title,
                        blockingReturnedHomework.map((hw) => hw.title).join(", "),
                      )}
                    </p>
                  ) : blockingLessonHomework.length > 0 &&
                    blockingLessonQuizzes.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {d.chapterLockedMissingHomeworkHint(
                        blockingLesson.title,
                        blockingLessonHomework.map((hw) => hw.title).join(", "),
                      )}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {d.chapterLockedHint(blockingLesson.title)}
                    </p>
                  )}
                </div>
              </div>
              {blockingReturnedHomework.some(
                (hw) => hw.submission?.attempts?.[0]?.reviewNote?.trim(),
              ) ? (
                <div className="space-y-1.5 rounded-xl border border-warning/30 bg-warning-soft/30 px-4 py-3 text-xs">
                  <p className="font-semibold text-foreground">
                    {d.reviewerFeedbackLabel}
                  </p>
                  {blockingReturnedHomework.map((hw) => {
                    const note = hw.submission?.attempts?.[0]?.reviewNote?.trim();
                    if (!note) return null;
                    return (
                      <p key={hw.id} className="text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {hw.title}:
                        </span>{" "}
                        {note}
                      </p>
                    );
                  })}
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2.5">
                <Button asChild size="sm" variant="outline" className="rounded-lg">
                  <Link href={`/courses/${courseId}/lessons/${blockingLesson.id}`}>
                    <ChevronLeft aria-hidden="true" className="size-4" />
                    {blockingReturnedHomework.length > 0
                      ? d.goToBlockingChapterHomework
                      : blockingLesson.title}
                  </Link>
                </Button>
                {blockingLessonQuizzes.map((link) => (
                  <Button
                    key={link.id}
                    asChild
                    size="sm"
                    className="rounded-lg font-semibold"
                  >
                    <Link href={`/dashboard/assessments/${link.assessmentId}`}>
                      {d.takeAssessment}: {link.assessment.title}
                      <ArrowUpRight aria-hidden="true" className="size-3.5" />
                    </Link>
                  </Button>
                ))}
              </div>
            </section>
          ) : (
            <>
              {currentChapterReturnedHomework.length > 0 ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning-soft/35 px-4 py-3.5"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Lock
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0 text-warning"
                    />
                    <div className="min-w-0 space-y-0.5 text-xs">
                      <p className="font-semibold text-foreground">
                        {d.returnedHomeworkRelockBannerTitle}
                      </p>
                      <p className="text-muted-foreground">
                        {d.returnedHomeworkRelockBannerHint(
                          currentChapterReturnedHomework
                            .map((hw) => hw.title)
                            .join(", "),
                        )}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTab("work")}
                    className="shrink-0 rounded-lg bg-card"
                  >
                    {d.resubmitHomeworkAction}
                  </Button>
                </div>
              ) : null}
              {/* Primary Media Stage */}
              {effectiveVideoUrl ? (
                <LessonMedia
                  key={currentLesson.id}
                  url={effectiveVideoUrl}
                  title={currentLesson.title}
                  identity={identity.data}
                  onPlayingChange={setVideoPlaying}
                  onDuration={setVideoDuration}
                />
              ) : hasNonVideoPrimaryAsset && primaryMedia ? (
                <PrimaryAssetViewer
                  asset={primaryMedia}
                  title={currentLesson.title}
                  identity={identity.data}
                  onPlayingChange={
                    hasPrimaryAudioAsset ? setAudioPlaying : undefined
                  }
                />
              ) : null}

          {/* Clean Tab Navigation */}
          <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
            <div
              role="tablist"
              aria-label={currentLesson.title}
              className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b bg-muted/25 px-3 pt-2.5"
            >
              {tabs.map((tab) => {
                const Icon = tab.icon;
                const active = effectiveTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 pb-2.5 pt-1 text-sm font-medium whitespace-nowrap transition-colors",
                      active
                        ? "border-primary font-semibold text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4" />
                    <span>{tab.label}</span>
                    {typeof tab.count === "number" ? (
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none tabular-nums",
                          active
                            ? "bg-primary/15 text-primary"
                            : tab.highlight
                              ? "bg-warning-soft text-warning"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {tab.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Tab Panels */}
            <div className="p-5 sm:p-6">
              {effectiveTab === "content" ? (
                <div className="relative space-y-5 overflow-hidden">
                  <ContentWatermarkOverlay identity={identity.data} />

                  {currentLesson.description ? (
                    <p className="rounded-xl border border-primary/15 bg-accent/35 px-4 py-3 text-sm leading-relaxed text-foreground/90">
                      {currentLesson.description}
                    </p>
                  ) : null}

                  {hasRichContent ? (
                    <>
                      <SafeRichText
                        html={currentLesson.content}
                        className="prose-sm sm:prose-base max-w-none leading-7 text-foreground/90"
                      />
                      <div
                        ref={contentEndRef}
                        aria-hidden="true"
                        className="h-1 w-full"
                      />
                    </>
                  ) : !effectiveVideoUrl && !hasNonVideoPrimaryAsset ? (
                    <EmptyState
                      icon={VideoOff}
                      title={d.noVideo}
                      description={d.emptyLessonHint}
                      className="border-0 bg-transparent py-8"
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {d.noVideoHint}
                    </p>
                  )}

                  {/* Quick jump banner if chapter has homework or quiz */}
                  {workCount > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-accent/40 px-4 py-3">
                      <div className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                        <FilePenLine
                          aria-hidden="true"
                          className="size-4 text-primary"
                        />
                        <span>
                          {d.tabWork} ({workCount})
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="default"
                        onClick={() => setActiveTab("work")}
                        className="h-8 rounded-lg text-xs font-semibold"
                      >
                        <span>{t.learningCenter.focus.open}</span>
                        <ChevronRight aria-hidden="true" className="size-3.5" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : effectiveTab === "attachments" ? (
                <LessonAttachmentsSection attachments={attachments} />
              ) : effectiveTab === "glossary" ? (
                <LessonGlossarySection items={glossaryItems} />
              ) : effectiveTab === "work" ? (
                <div className="space-y-5">
                  <ChapterAssessmentsSection
                    links={chapterAssessments}
                    passedAssessmentIds={passedAssessmentIds}
                  />
                  <ChapterHomeworkSection
                    courseId={courseId}
                    token={token ?? ""}
                    assignments={chapterHomework}
                    initialData={homework}
                    onRefresh={refreshHomework}
                  />
                </div>
              ) : (
                <LessonConditionsCard
                  rule={rule}
                  lessonCompleted={currentLesson.completed}
                  requireScrollEnd={requireScrollEnd}
                  scrolledToEnd={scrolledToEnd}
                  certificationEnabled={certificationEnabled}
                  lessons={{ current: completedLessons, total: totalLessons }}
                  requiredHomework={requiredHomeworkState}
                  chapterHomework={chapterHomeworkState}
                  chapterRequiredAssessments={chapterRequiredAssessmentState}
                  chapterAssessments={chapterAssessmentState}
                  courseRequiredAssessments={courseRequiredAssessmentState}
                />
              )}
            </div>
          </div>
            </>
          )}

          {/* Minimal Bottom Previous / Next Bar */}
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
                loading={isMarkingComplete} preserveWidth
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
                loading={isMarkingComplete} preserveWidth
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
              (reviewState?.eligible ||
                surveyState?.eligible ||
                certificateReady) ? (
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
        </article>

        {/* Right Sticky Curriculum Sidebar — 100% focused on lessons & course progress */}
        {!focusMode ? (
          <aside
            aria-labelledby="lesson-list-heading"
            className="space-y-4 lg:sticky lg:top-24 lg:self-start"
          >
            <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
              <div className="space-y-3 border-b bg-muted/20 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="lesson-list-heading"
                    className="text-sm font-bold text-foreground"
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
                        className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 font-semibold text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
                      >
                        <Star
                          aria-hidden="true"
                          className="size-3"
                          fill={reviewState.review ? "currentColor" : "none"}
                        />
                        <span>
                          {reviewState.review
                            ? t.courseReview.ratedBadge(
                                reviewState.review.rating,
                              )
                            : t.courseReview.rateCourseBtn}
                        </span>
                      </button>
                    ) : null}
                    {surveyState?.eligible ? (
                      <button
                        type="button"
                        onClick={() => setSurveyDialogOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full bg-indigo-500/12 px-2 py-0.5 font-semibold text-indigo-700 hover:bg-indigo-500/20 dark:text-indigo-300"
                      >
                        <ClipboardList aria-hidden="true" className="size-3" />
                        <span>
                          {surveyState.response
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

              <ol className="max-h-[calc(100vh-19rem)] divide-y divide-border/50 overflow-y-auto p-1.5">
                {course.lessons.map((lesson, index) => {
                  const isCurrent = lesson.id === currentLesson.id;
                  const isLockedByPrevQuiz =
                    unmetPreCourseAssessments.length > 0 ||
                    (firstBlockingChapterIndex >= 0 &&
                      index > firstBlockingChapterIndex);
                  const quizCount = assessmentLinks.filter(
                    (l) =>
                      l.placement === "CHAPTER" && l.chapterId === lesson.id,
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
                            <span className="inline-flex items-center gap-0.5 font-medium text-primary">
                              <ClipboardCheck
                                aria-hidden="true"
                                className="size-3"
                              />
                              {quizCount}
                            </span>
                          ) : null}
                          {hwCount > 0 ? (
                            <span className="inline-flex items-center gap-0.5 font-medium text-warning">
                              <FilePenLine
                                aria-hidden="true"
                                className="size-3"
                              />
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
                            "flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left transition-colors",
                            isCurrent
                              ? "border-l-[3px] border-l-primary bg-accent/70 text-foreground"
                              : "hover:bg-muted/60",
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
              <div className="overflow-hidden rounded-2xl border bg-card p-4 shadow-xs">
                <h3 className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  <ClipboardCheck
                    aria-hidden="true"
                    className="size-3.5 text-primary"
                  />
                  {d.courseAssessmentsTitle}
                </h3>
                <div className="space-y-2">
                  {courseLevelAssessments.map((link) => (
                    <Link
                      key={link.id}
                      href={`/dashboard/assessments/${link.assessmentId}`}
                      className="flex items-center justify-between gap-2 rounded-xl border bg-muted/20 px-3 py-2.5 text-xs transition-colors hover:border-primary/40 hover:bg-accent/40"
                    >
                      <div className="min-w-0">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">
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
                          className="size-4 shrink-0 text-primary"
                        />
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
          </aside>
        ) : null}
      </div>

      {/* Confirmation dialog when moving to another lesson before meeting completion requirements */}
      <AlertDialog
        open={Boolean(pendingTargetLessonId)}
        onOpenChange={(open) => {
          if (!open) setPendingTargetLessonId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{d.leaveIncompleteTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {d.leaveIncompleteDescription(incompleteReason)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{d.stayAndFinish}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const targetId = pendingTargetLessonId;
                setPendingTargetLessonId(null);
                if (targetId) {
                  router.push(`/courses/${courseId}/lessons/${targetId}`);
                }
              }}
            >
              {d.continueWithoutComplete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <CourseReviewDialog
        open={reviewDialogOpen}
        onOpenChange={setReviewDialogOpen}
        courseId={courseId}
        courseTitle={course.title}
        token={token}
        reviewState={reviewState}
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
        onSubmitted={(saved) =>
          setSurveyState((prev) =>
            prev ? { ...prev, response: saved } : prev,
          )
        }
      />
    </div>
  );
}
