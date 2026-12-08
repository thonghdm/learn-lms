"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  Circle,
  Clock,
  FileQuestion,
  PlayCircle,
  VideoOff,
} from "lucide-react";
import {
  fetchCourseById,
  getCourseVideosProgress,
  updateVideoProgress,
  checkEnrollmentStatus,
} from "@/lib/api";
import { Course, Lesson, LessonWithProgress } from "@/types";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSiteSettings } from "@/lib/site-settings-context";
import { useAdminResource } from "@/hooks/useAdminResource";
import { LessonMedia } from "@/components/learning/LessonMedia";
import {
  ContentWatermarkOverlay,
  type WatermarkIdentity,
} from "@/components/learning/ContentWatermarkOverlay";

interface VideoPlayerProps {
  courseId: string;
  lessonId: string;
}

export default function VideoPlayer({ courseId, lessonId }: VideoPlayerProps) {
  const { data: session, status } = useSession();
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
  const [isLoading, setIsLoading] = useState(true);
  const [overallProgress, setOverallProgress] = useState(0);
  const [isMarkingComplete, setIsMarkingComplete] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const loadCourseData = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError(false);

      // Check enrollment status
      const enrollmentStatus = await checkEnrollmentStatus(
        courseId,
        session!.accessToken,
      );

      if (!enrollmentStatus.isEnrolled) {
        toast.error(d.enrollmentRequired);
        router.push(`/courses/${courseId}`);
        return;
      }

      // Get course data
      const courseData = await fetchCourseById(courseId);

      // Get video progress
      const progressData = await getCourseVideosProgress(
        courseId,
        session!.accessToken,
      );

      // Merge course data with progress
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

      setCourse({
        ...courseData,
        lessons: lessonsWithProgress.sort(
          (a: LessonWithProgress, b: LessonWithProgress) => a.order - b.order,
        ),
      });

      setOverallProgress(progressData.overallProgress);

      // Set current lesson
      const current = lessonsWithProgress.find(
        (l: LessonWithProgress) => l.id === lessonId,
      );
      setCurrentLesson(current || null);
    } catch (error) {
      console.error("Error loading course data:", error);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [courseId, lessonId, session, router, d.enrollmentRequired]);

  useEffect(() => {
    if (status === "loading") return;
    if (!session) {
      router.push("/auth/signin");
      return;
    }

    void Promise.resolve().then(loadCourseData);
  }, [status, session, loadCourseData, router]);

  const markAsCompleted = async () => {
    if (!currentLesson || !session) return;

    try {
      setIsMarkingComplete(true);

      await updateVideoProgress(
        {
          lessonId: currentLesson.id,
          courseId: courseId,
          completed: true,
        },
        session.accessToken,
      );

      // Update progress locally so the page doesn't flash back to a skeleton.
      setCurrentLesson((lesson) =>
        lesson ? { ...lesson, completed: true } : lesson,
      );
      const refreshed = await getCourseVideosProgress(
        courseId,
        session.accessToken,
      ).catch(() => null);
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
      toast.success(d.lessonSaved);
    } catch (error) {
      console.error("Error marking lesson as completed:", error);
      toast.error(d.progressFailed);
    } finally {
      setIsMarkingComplete(false);
    }
  };

  if (isLoading) {
    return (
      <LoadingRegion
        label={d.loadingLesson}
        className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]"
      >
        <div className="space-y-5">
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-9 w-2/3" />
          <Skeleton className="aspect-video w-full rounded-xl" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
        <div className="surface space-y-3 p-5">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-2 w-full" />
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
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
  const nextLesson =
    currentIndex >= 0 ? course.lessons[currentIndex + 1] : undefined;
  const allComplete = totalLessons > 0 && completedLessons === totalLessons;

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <article className="min-w-0">
        <Button
          variant="ghost"
          size="sm"
          asChild
          className="-ml-2 mb-4 text-muted-foreground"
        >
          <Link href={`/courses/${courseId}`}>
            <ArrowLeft aria-hidden="true" />
            {course.title}
          </Link>
        </Button>

        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">
              {d.lessonPosition(currentIndex + 1, totalLessons)}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
              {currentLesson.title}
            </h1>
          </div>
          {currentLesson.completed ? (
            <Badge variant="success" className="mt-1">
              <CheckCircle2 aria-hidden="true" />
              {d.completed}
            </Badge>
          ) : null}
        </div>

        {currentLesson.videoUrl ? (
          <LessonMedia
            key={currentLesson.id}
            url={currentLesson.videoUrl}
            title={currentLesson.title}
            identity={identity.data}
          />
        ) : (
          <EmptyState
            icon={VideoOff}
            title={d.noVideo}
            description={d.noVideoHint}
            className="mb-8 bg-muted/40"
          />
        )}

        {currentLesson.content ? (
          <section className="relative mb-8 overflow-hidden">
            <ContentWatermarkOverlay identity={identity.data} />
            <h2 className="text-lg font-semibold text-foreground">
              {d.aboutLesson}
            </h2>
            <p className="mt-3 max-w-prose whitespace-pre-line leading-7 text-muted-foreground">
              {currentLesson.content}
            </p>
          </section>
        ) : null}

        <div className="flex flex-col gap-3 border-t pt-6 sm:flex-row">
          {!currentLesson.completed ? (
            <Button
              onClick={markAsCompleted}
              disabled={isMarkingComplete}
              aria-busy={isMarkingComplete}
              size="lg"
            >
              {isMarkingComplete ? (
                <Spinner />
              ) : (
                <CheckCircle2 aria-hidden="true" />
              )}
              {isMarkingComplete ? t.common.admin.saving : d.markComplete}
            </Button>
          ) : null}
          {nextLesson ? (
            <Button
              variant={currentLesson.completed ? "default" : "outline"}
              size="lg"
              asChild
            >
              <Link href={`/courses/${courseId}/lessons/${nextLesson.id}`}>
                {d.nextLesson}
                <PlayCircle aria-hidden="true" />
              </Link>
            </Button>
          ) : null}
          {allComplete ? (
            <Button variant="outline" size="lg" asChild>
              <Link href={`/courses/${courseId}/certificate`}>
                <Award aria-hidden="true" />
                {d.certificate}
              </Link>
            </Button>
          ) : null}
        </div>
      </article>

      <aside
        aria-labelledby="lesson-list-heading"
        className="lg:sticky lg:top-24 lg:self-start"
      >
        <div className="surface overflow-hidden">
          <div className="space-y-3 border-b p-5">
            <h2
              id="lesson-list-heading"
              className="font-semibold text-foreground"
            >
              {d.courseProgress}
            </h2>
            <div className="flex justify-between text-sm text-muted-foreground">
              <span>{d.progressLabel(Math.round(overallProgress))}</span>
              <span className="tabular-nums">
                {d.lessonsCount(completedLessons, totalLessons)}
              </span>
            </div>
            <Progress value={overallProgress} aria-label={d.courseProgress} />
          </div>

          <ol className="max-h-[60vh] space-y-1 overflow-y-auto p-2">
            {course.lessons.map((lesson, index) => {
              const isCurrent = lesson.id === currentLesson.id;
              return (
                <li key={lesson.id}>
                  <Link
                    href={`/courses/${courseId}/lessons/${lesson.id}`}
                    aria-current={isCurrent ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                      isCurrent
                        ? "bg-accent text-accent-foreground"
                        : "hover:bg-muted"
                    }`}
                  >
                    {lesson.completed ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="size-5 shrink-0 text-success"
                      />
                    ) : isCurrent ? (
                      <PlayCircle
                        aria-hidden="true"
                        className="size-5 shrink-0 text-primary"
                      />
                    ) : (
                      <Circle
                        aria-hidden="true"
                        className="size-5 shrink-0 text-muted-foreground"
                      />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {lesson.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {d.lessonNumber(index + 1)}
                        {lesson.completed ? (
                          <span className="sr-only">, {d.completed}</span>
                        ) : null}
                      </span>
                    </span>
                    {lesson.watchTime ? (
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock aria-hidden="true" className="size-3" />
                        {d.watchedMinutes(Math.floor(lesson.watchTime / 60))}
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </aside>
    </div>
  );
}
