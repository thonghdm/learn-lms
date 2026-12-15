"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  ArrowLeft,
  Award,
  BookOpen,
  ClipboardList,
  Clock,
  ListVideo,
  Lock,
  PlayCircle,
  Star,
  User,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StickyBottomBar } from "@/components/ui/sticky-bottom-bar";
import { EmptyState } from "@/components/ui/empty-state";
import { SafeRichText } from "@/components/ui/safe-rich-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  enrollInCourse,
  checkEnrollmentStatus,
  fetchCourseById,
  fetchLearnerCourseReview,
  fetchLearnerCourseSurvey,
} from "@/lib/api";
import { getLocalizedApiError } from "@/lib/api-error";
import { buildAuthHref } from "@/lib/callback-url";
import { useLocale } from "@/lib/i18n/use-locale";
import { CourseCover } from "@/components/courses/course-cover";
import { CourseEnrollmentActions } from "@/components/courses/CourseEnrollmentActions";
import { CourseHomeworkPanel } from "@/components/courses/CourseHomeworkPanel";
import { CourseReviewDialog } from "@/components/courses/CourseReviewDialog";
import { CourseSurveyDialog } from "@/components/courses/CourseSurveyDialog";
import type {
  LearnerCourseReviewState,
  LearnerCourseSurveyState,
} from "@/types/course-review";

interface Lesson {
  id: string;
  title: string;
  order: number;
  videoUrl?: string | null;
  hasVideo?: boolean;
  locked?: boolean;
  content?: string | null;
  minReadMinutes?: number;
}

interface Course {
  imageUrl?: string | null;
  id: string;
  title: string;
  description: string;
  enrollmentMode?: "PUBLIC" | "ASSIGNED_ONLY" | "APPROVAL_REQUIRED";
  certificationEnabled?: boolean;
  author: {
    id: string;
    username: string;
  };
  lessons: Lesson[];
  _count: {
    enrollments: number;
  };
}

const MINUTES_PER_LESSON = 15;

export default function CourseDetailContent({ course }: { course: Course }) {
  const auth = useSession();
  return (
    <CourseDetailSession
      key={JSON.stringify([
        course.id,
        auth.data?.user?.id,
        auth.data?.accessTokenExpires,
      ])}
      course={course}
      auth={auth}
    />
  );
}

function CourseDetailSession({
  course,
  auth,
}: {
  course: Course;
  auth: ReturnType<typeof useSession>;
}) {
  const { data: session, status } = auth;
  const { t } = useLocale();
  const c = t.learningCenter.catalog;
  const cd = t.courseDetail;
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [requestStatus, setRequestStatus] = useState<
    "PENDING" | "APPROVED" | "REJECTED" | null
  >(null);
  const [enrollmentCheck, setEnrollmentCheck] = useState<{
    key: string;
    error: unknown;
  } | null>(null);
  const [enrollmentRevision, setEnrollmentRevision] = useState(0);
  const enrollmentLock = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [lessonsOverride, setLessonsOverride] = useState<{
    courseId: string;
    lessons: Lesson[];
  } | null>(null);
  const [reviewState, setReviewState] =
    useState<LearnerCourseReviewState | null>(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [surveyState, setSurveyState] =
    useState<LearnerCourseSurveyState | null>(null);
  const [surveyDialogOpen, setSurveyDialogOpen] = useState(false);
  const router = useRouter();

  const accessToken = session?.accessToken;
  const lessonsData =
    accessToken && lessonsOverride?.courseId === course.id
      ? lessonsOverride.lessons
      : course.lessons;

  const lessons = useMemo(
    () => [...lessonsData].sort((a, b) => a.order - b.order),
    [lessonsData],
  );

  const checkKey = accessToken
    ? `${course.id}:${accessToken}:${enrollmentRevision}`
    : null;
  const currentCheck =
    checkKey && enrollmentCheck?.key === checkKey ? enrollmentCheck : null;
  const checkingEnrollment =
    status === "loading" || Boolean(checkKey && !currentCheck);
  const effectiveIsEnrolled = Boolean(accessToken && isEnrolled);
  const effectiveRequestStatus = accessToken ? requestStatus : null;
  const effectiveReviewState = accessToken ? reviewState : null;
  const effectiveSurveyState = accessToken ? surveyState : null;

  useEffect(() => {
    if (!accessToken || !checkKey) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    checkEnrollmentStatus(course.id, accessToken, signal)
      .then((result) => {
        if (signal.aborted) return;
        setEnrollmentCheck({ key: checkKey, error: null });
        setIsEnrolled(result.isEnrolled);
        setRequestStatus(result.requestStatus ?? null);
        if (result.isEnrolled) {
          void fetchCourseById(course.id, accessToken, signal)
            .then((fresh) => {
              if (!signal.aborted && Array.isArray(fresh?.lessons)) {
                setLessonsOverride({
                  courseId: course.id,
                  lessons: fresh.lessons,
                });
              }
            })
            .catch(() => {});
          void fetchLearnerCourseReview(course.id, accessToken, signal)
            .then((reviewData) => {
              if (!signal.aborted) setReviewState(reviewData);
            })
            .catch(() => {});
          void fetchLearnerCourseSurvey(course.id, accessToken, signal)
            .then((surveyData) => {
              if (!signal.aborted) setSurveyState(surveyData);
            })
            .catch(() => {});
        } else {
          setReviewState(null);
          setSurveyState(null);
        }
      })
      .catch((error) => {
        if (!signal.aborted) setEnrollmentCheck({ key: checkKey, error });
      });
    return () => controller.abort();
  }, [accessToken, checkKey, course.id]);

  const handleEnroll = async () => {
    if (!session || !accessToken) {
      router.push(
        buildAuthHref(
          "/auth/signin",
          `/courses/${encodeURIComponent(course.id)}`,
        ),
      );
      return;
    }

    if (!currentCheck || currentCheck.error || enrollmentLock.current) return;
    enrollmentLock.current = true;
    try {
      setIsEnrolling(true);
      const result = await enrollInCourse(course.id, accessToken);
      if (!active.current) return;
      if (result?.pendingApproval) {
        toast.success(c.requestSent);
        setRequestStatus("PENDING");
      } else {
        toast.success(cd.enrollSuccess);
        setEnrollmentRevision((value) => value + 1);
      }
    } catch (error) {
      if (!active.current) return;
      setEnrollmentRevision((value) => value + 1);
      const statusCode =
        error && typeof error === "object" && "response" in error
          ? (error as { response?: { status: number } }).response?.status
          : undefined;
      if (statusCode === 403) {
        toast.error(c.assignedOnlyNotice);
      } else {
        toast.error(
          getLocalizedApiError(error, t, { fallback: cd.enrollError }),
        );
      }
    } finally {
      enrollmentLock.current = false;
      setIsEnrolling(false);
    }
  };

  const firstLesson = lessons[0];
  const continueLesson =
    lessons.find((lesson) => !lesson.locked) ?? firstLesson;
  const configuredMinutes = lessons.reduce(
    (sum, lesson) => sum + (lesson.minReadMinutes ?? 0),
    0,
  );
  const totalMinutes =
    configuredMinutes > 0
      ? configuredMinutes
      : lessons.length * MINUTES_PER_LESSON;

  const showSecondaryActions =
    effectiveIsEnrolled &&
    Boolean(effectiveReviewState?.eligible || effectiveSurveyState?.eligible);

  return (
    <div className="container-page pt-3 pb-28 sm:pt-6 md:pt-10 lg:pb-10">
      <Button
        variant="ghost"
        asChild
        className="-ml-2 mb-3 text-muted-foreground hover:text-foreground sm:mb-5"
      >
        <Link href={session ? "/dashboard/courses" : "/courses"}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {session ? t.learningCenter.nav.courses : c.title}
        </Link>
      </Button>

      <div className="grid gap-4 sm:gap-7 lg:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)] lg:gap-10">
        <div className="min-w-0 space-y-4 sm:space-y-6">
          <div className="overflow-hidden rounded-xl border bg-card">
            <div className="relative">
              <CourseCover
                src={course.imageUrl}
                title={course.title}
                className="aspect-[16/7] w-full rounded-none border-0"
              />
              {effectiveIsEnrolled ? (
                <div className="absolute top-3.5 left-3.5">
                  <Badge
                    variant="success"
                    dot
                    className="bg-card px-3 py-1 text-xs font-semibold"
                  >
                    {cd.enrolledBadge}
                  </Badge>
                </div>
              ) : null}
            </div>

            <div className="space-y-3 p-4 sm:space-y-4 sm:p-6">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {course.title}
              </h1>

              <div className="grid grid-cols-2 gap-2 text-xs sm:flex sm:flex-wrap sm:items-center">
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <User
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="text-muted-foreground">
                      {cd.byInstructor}:{" "}
                    </span>
                    {course.author.username}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <Users
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground"
                  />
                  <span>{cd.learnersCount(course._count.enrollments)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <BookOpen
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground"
                  />
                  <span>{cd.lessonsCount(lessons.length)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <Clock
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground"
                  />
                  <span>{cd.estimatedMinutes(totalMinutes)}</span>
                </span>
              </div>
            </div>
          </div>

          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="min-h-11 h-auto w-full items-stretch rounded-xl border border-border p-1 sm:w-fit">
              <TabsTrigger
                value="overview"
                className="min-w-0 rounded-lg px-2 text-sm font-medium sm:px-5"
              >
                {cd.tabOverview}
              </TabsTrigger>
              <TabsTrigger
                value="curriculum"
                className="min-w-0 gap-1.5 rounded-lg px-2 text-sm font-medium sm:gap-2 sm:px-5"
              >
                <span>{cd.tabCurriculum}</span>
                <Badge
                  variant="secondary"
                  className="h-5 min-w-5 justify-center px-1.5 text-[11px] tabular-nums"
                >
                  {lessons.length}
                </Badge>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-5 space-y-5">
              <section className="rounded-xl border bg-card p-5 sm:p-6">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  {cd.aboutTitle}
                </h2>
                <SafeRichText
                  html={course.description}
                  fallback={cd.noDescription}
                  className="mt-3 text-sm leading-relaxed text-muted-foreground"
                />
              </section>
            </TabsContent>

            <TabsContent value="curriculum" className="mt-5">
              <div className="overflow-hidden rounded-xl border bg-card">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/25 px-5 py-4">
                  <h2 className="text-base font-semibold text-foreground">
                    {cd.courseContentTitle}
                  </h2>
                  <p className="text-xs font-medium text-muted-foreground">
                    {cd.courseContentSummary(lessons.length, totalMinutes)}
                  </p>
                </div>

                {lessons.length > 0 ? (
                  <ol className="divide-y">
                    {lessons.map((lesson, index) => {
                      const chapterLocked =
                        effectiveIsEnrolled && lesson.locked === true;
                      const body = (
                        <>
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                            {index + 1}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium text-foreground">
                                {lesson.title}
                              </span>
                              {chapterLocked ? (
                                <Badge
                                  variant="outline"
                                  className="h-5 shrink-0 px-1.5 text-[11px]"
                                >
                                  {cd.chapterLockedBadge}
                                </Badge>
                              ) : null}
                            </span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                              {lesson.hasVideo || lesson.videoUrl ? (
                                <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                                  <PlayCircle
                                    aria-hidden="true"
                                    className="size-3"
                                  />
                                  {cd.videoLabel}
                                </span>
                              ) : null}
                              <span>
                                {cd.minutesShort(
                                  lesson.minReadMinutes &&
                                    lesson.minReadMinutes > 0
                                    ? lesson.minReadMinutes
                                    : MINUTES_PER_LESSON,
                                )}
                              </span>
                              {chapterLocked ? (
                                <span>· {cd.chapterLockedNotice}</span>
                              ) : null}
                            </span>
                          </span>
                          {effectiveIsEnrolled ? (
                            chapterLocked ? (
                              <>
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                  <Lock aria-hidden="true" className="size-4" />
                                </span>
                                <span className="sr-only">
                                  {cd.chapterLockedBadge}
                                </span>
                              </>
                            ) : (
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/80 text-accent-foreground transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
                                <PlayCircle
                                  aria-hidden="true"
                                  className="size-4"
                                />
                              </span>
                            )
                          ) : (
                            <>
                              <Lock
                                aria-hidden="true"
                                className="size-4 shrink-0 text-muted-foreground"
                              />
                              <span className="sr-only">{cd.lockedSrOnly}</span>
                            </>
                          )}
                        </>
                      );
                      return (
                        <li key={lesson.id}>
                          {effectiveIsEnrolled ? (
                            <Link
                              href={`/courses/${course.id}/lessons/${lesson.id}`}
                              className="interactive-row group flex items-center gap-3.5 px-5 py-3.5 focus-visible:-outline-offset-2"
                            >
                              {body}
                            </Link>
                          ) : (
                            <div className="flex items-center gap-3.5 px-5 py-3.5">
                              {body}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <div className="p-6">
                    <EmptyState
                      size="sm"
                      icon={ListVideo}
                      title={cd.noLessonsTitle}
                      description={cd.noLessonsDescription}
                    />
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <aside
          aria-labelledby="enroll-heading"
          className="lg:sticky lg:top-24 lg:self-start"
        >
          <div className="interactive-card overflow-hidden rounded-xl border bg-card">
            <div className="border-b bg-card px-5 py-4 sm:px-6 sm:py-5">
              {effectiveIsEnrolled ? (
                <Badge variant="success" dot className="mb-2.5">
                  {cd.enrolledBadge}
                </Badge>
              ) : null}
              <h2
                id="enroll-heading"
                className="text-lg font-semibold tracking-tight text-foreground"
              >
                <span className="lg:hidden">
                  {effectiveIsEnrolled ? cd.enrolledTitle : cd.summaryCardTitle}
                </span>
                <span className="hidden lg:inline">
                  {effectiveIsEnrolled ? cd.enrolledTitle : cd.joinTitle}
                </span>
              </h2>
              <p className="mt-1 hidden text-xs leading-relaxed text-muted-foreground lg:block">
                {effectiveIsEnrolled ? cd.enrolledSubtitle : cd.joinSubtitle}
              </p>
            </div>

            <div className="p-5 sm:p-6">
              <ul className="space-y-3 text-sm text-foreground">
                <li className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <BookOpen aria-hidden="true" className="size-4" />
                  </span>
                  <span className="font-medium">
                    {cd.lessonsCount(lessons.length)}
                  </span>
                </li>
                {course.certificationEnabled !== false ? (
                  <li className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <Award aria-hidden="true" className="size-4" />
                    </span>
                    <span>{cd.benefitCertificate}</span>
                  </li>
                ) : null}
              </ul>

              <div
                className={
                  showSecondaryActions
                    ? "mt-6 space-y-2.5 border-t pt-5"
                    : "mt-6 hidden space-y-2.5 border-t pt-5 lg:block"
                }
              >
                <div className="hidden lg:block">
                  <CourseEnrollmentActions
                    variant="card"
                    courseId={course.id}
                    checking={checkingEnrollment}
                    error={currentCheck?.error ?? null}
                    onRetry={() => {
                      setEnrollmentRevision((value) => value + 1);
                    }}
                    isEnrolled={effectiveIsEnrolled}
                    continueLessonId={continueLesson?.id}
                    enrollmentMode={course.enrollmentMode}
                    requestStatus={effectiveRequestStatus}
                    isAuthenticated={Boolean(session)}
                    isEnrolling={isEnrolling}
                    onEnroll={handleEnroll}
                  />
                </div>
                {effectiveReviewState?.eligible ? (
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="h-11 w-full justify-between rounded-xl font-semibold"
                    onClick={() => setReviewDialogOpen(true)}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Star
                        aria-hidden="true"
                        className="size-4 text-warning"
                        fill={
                          effectiveReviewState.review ? "currentColor" : "none"
                        }
                      />
                      <span>
                        {effectiveReviewState.review
                          ? t.courseReview.editReviewBtn
                          : t.courseReview.rateCourseBtn}
                      </span>
                    </span>
                    {effectiveReviewState.review ? (
                      <Badge
                        variant="secondary"
                        className="text-[11px] font-semibold"
                      >
                        {t.courseReview.ratedBadge(
                          effectiveReviewState.review.rating,
                        )}
                      </Badge>
                    ) : null}
                  </Button>
                ) : null}
                {effectiveSurveyState?.eligible ||
                (effectiveSurveyState?.historicalResponseLocked &&
                  effectiveSurveyState.historicalResponse) ? (
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="h-11 w-full justify-between rounded-xl font-semibold"
                    onClick={() => setSurveyDialogOpen(true)}
                  >
                    <span className="inline-flex items-center gap-2">
                      <ClipboardList
                        aria-hidden="true"
                        className="size-4 text-muted-foreground"
                      />
                      <span>
                        {effectiveSurveyState.historicalResponseLocked
                          ? t.courseSurvey.viewHistoricalBtn
                          : effectiveSurveyState.response
                            ? t.courseSurvey.editSurveyBtn
                            : t.courseSurvey.takeSurveyBtn}
                      </span>
                    </span>
                    <Badge
                      variant={
                        effectiveSurveyState.response ||
                        effectiveSurveyState.historicalResponseLocked
                          ? "success"
                          : "secondary"
                      }
                      dot={Boolean(
                        effectiveSurveyState.response ||
                        effectiveSurveyState.historicalResponseLocked,
                      )}
                      className="text-[11px] font-semibold"
                    >
                      {effectiveSurveyState.response ||
                      effectiveSurveyState.historicalResponseLocked
                        ? t.courseSurvey.submittedBadge
                        : t.courseSurvey.pendingBadge}
                    </Badge>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </aside>
      </div>

      <StickyBottomBar hidden={reviewDialogOpen || surveyDialogOpen}>
        <CourseEnrollmentActions
          variant="sticky"
          courseId={course.id}
          checking={checkingEnrollment}
          error={currentCheck?.error ?? null}
          onRetry={() => {
            setEnrollmentRevision((value) => value + 1);
          }}
          isEnrolled={effectiveIsEnrolled}
          continueLessonId={continueLesson?.id}
          enrollmentMode={course.enrollmentMode}
          requestStatus={effectiveRequestStatus}
          isAuthenticated={Boolean(session)}
          isEnrolling={isEnrolling}
          onEnroll={handleEnroll}
        />
      </StickyBottomBar>

      {effectiveIsEnrolled && accessToken ? (
        <>
          <CourseHomeworkPanel courseId={course.id} token={accessToken} />
          <CourseReviewDialog
            open={reviewDialogOpen}
            onOpenChange={setReviewDialogOpen}
            courseId={course.id}
            courseTitle={course.title}
            token={accessToken}
            reviewState={effectiveReviewState}
            onRefreshState={async () => {
              const latest = await fetchLearnerCourseReview(
                course.id,
                accessToken,
              ).catch(() => null);
              if (latest && active.current) setReviewState(latest);
            }}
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
            courseId={course.id}
            courseTitle={course.title}
            token={accessToken}
            surveyState={effectiveSurveyState}
            onRefreshState={async () => {
              const latest = await fetchLearnerCourseSurvey(
                course.id,
                accessToken,
              ).catch(() => null);
              if (latest && active.current) setSurveyState(latest);
            }}
            onSubmitted={(saved) =>
              setSurveyState((prev) =>
                prev ? { ...prev, response: saved } : prev,
              )
            }
          />
        </>
      ) : null}
    </div>
  );
}
