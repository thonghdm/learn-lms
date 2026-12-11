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
  CheckCircle2,
  ClipboardList,
  Clock,
  ListVideo,
  Lock,
  MonitorSmartphone,
  PlayCircle,
  Sparkles,
  Star,
  User,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { getLocalizedApiError } from "@/lib/api-error";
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
import { useLocale } from "@/lib/i18n/use-locale";
import { CourseCover } from "@/components/courses/course-cover";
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
  const [lessonsData, setLessonsData] = useState<Lesson[]>(course.lessons);
  const [reviewState, setReviewState] =
    useState<LearnerCourseReviewState | null>(null);
  const [reviewDialogOpen, setReviewDialogOpen] = useState(false);
  const [surveyState, setSurveyState] =
    useState<LearnerCourseSurveyState | null>(null);
  const [surveyDialogOpen, setSurveyDialogOpen] = useState(false);
  const { data: session, status } = useSession();
  const router = useRouter();

  const lessons = useMemo(
    () => [...lessonsData].sort((a, b) => a.order - b.order),
    [lessonsData],
  );

  const accessToken = session?.user.accessToken;
  const checkKey = accessToken
    ? `${course.id}:${accessToken}:${enrollmentRevision}`
    : null;
  const currentCheck =
    checkKey && enrollmentCheck?.key === checkKey ? enrollmentCheck : null;
  const checkingEnrollment =
    status === "loading" || Boolean(checkKey && !currentCheck);

  useEffect(() => {
    if (!accessToken || !checkKey) return;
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
                setLessonsData(fresh.lessons);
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
        }
      })
      .catch((error) => {
        if (!signal.aborted) setEnrollmentCheck({ key: checkKey, error });
      });
    return () => controller.abort();
  }, [accessToken, checkKey, course.id]);

  const handleEnroll = async () => {
    if (!session) {
      router.push(`/auth/signin?callbackUrl=/courses/${course.id}`);
      return;
    }

    if (enrollmentLock.current) return;
    enrollmentLock.current = true;
    try {
      setIsEnrolling(true);
      const result = await enrollInCourse(course.id, session.user.accessToken);
      if (result?.pendingApproval) {
        toast.success(c.requestSent);
        setRequestStatus("PENDING");
      } else {
        toast.success(cd.enrollSuccess);
        setIsEnrolled(true);
        const fresh = await fetchCourseById(
          course.id,
          session.user.accessToken,
        ).catch(() => null);
        if (Array.isArray(fresh?.lessons)) {
          setLessonsData(fresh.lessons);
        }
      }
    } catch (error) {
      console.error("Error enrolling in course:", error);
      const statusCode =
        error && typeof error === "object" && "response" in error
          ? (error as { response?: { status: number } }).response?.status
          : undefined;
      if (statusCode === 409) {
        toast.info(cd.alreadyEnrolled);
        setIsEnrolled(true);
      } else if (statusCode === 403) {
        toast.error(c.assignedOnlyNotice);
      } else {
        toast.error(cd.enrollError);
      }
    } finally {
      enrollmentLock.current = false;
      setIsEnrolling(false);
    }
  };

  const firstLesson = lessons[0];
  const continueLesson = lessons.find((lesson) => !lesson.locked) ?? firstLesson;
  const configuredMinutes = lessons.reduce(
    (sum, lesson) => sum + (lesson.minReadMinutes ?? 0),
    0,
  );
  const totalMinutes =
    configuredMinutes > 0
      ? configuredMinutes
      : lessons.length * MINUTES_PER_LESSON;

  return (
    <div className="container-page py-7 md:py-10">
      <Button
        variant="ghost"
        size="sm"
        asChild
        className="-ml-2 mb-5 text-muted-foreground hover:text-foreground"
      >
        <Link href={session ? "/dashboard/courses" : "/courses"}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          {session ? t.learningCenter.nav.courses : c.title}
        </Link>
      </Button>

      <div className="grid gap-7 lg:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)] lg:gap-10">
        {/* Left column: Hero + Tabs */}
        <div className="min-w-0 space-y-6">
          <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
            <div className="relative">
              <CourseCover
                src={course.imageUrl}
                title={course.title}
                className="aspect-[16/7] w-full rounded-none border-0"
              />
              {isEnrolled ? (
                <div className="absolute top-3.5 left-3.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-success px-3 py-1 text-xs font-semibold text-white shadow-sm">
                    <CheckCircle2 aria-hidden="true" className="size-3.5" />
                    {cd.enrolledBadge}
                  </span>
                </div>
              ) : null}
            </div>

            <div className="space-y-4 p-5 sm:p-6">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {course.title}
              </h1>

              {/* Metadata chips */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <User aria-hidden="true" className="size-3.5 text-primary" />
                  <span className="text-muted-foreground">
                    {cd.byInstructor}:
                  </span>
                  <span>{course.author.username}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <Users aria-hidden="true" className="size-3.5 text-primary" />
                  <span>{cd.learnersCount(course._count.enrollments)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <BookOpen
                    aria-hidden="true"
                    className="size-3.5 text-primary"
                  />
                  <span>{cd.lessonsCount(lessons.length)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border bg-muted/40 px-2.5 py-1.5 font-medium text-foreground">
                  <Clock aria-hidden="true" className="size-3.5 text-primary" />
                  <span>{cd.estimatedMinutes(totalMinutes)}</span>
                </span>
              </div>
            </div>
          </div>

          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="h-11 w-full rounded-xl border bg-card p-1 sm:w-fit">
              <TabsTrigger
                value="overview"
                className="rounded-lg px-5 text-sm font-medium"
              >
                {cd.tabOverview}
              </TabsTrigger>
              <TabsTrigger
                value="curriculum"
                className="gap-2 rounded-lg px-5 text-sm font-medium"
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
              <section className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  {cd.aboutTitle}
                </h2>
                <SafeRichText
                  html={course.description}
                  fallback={cd.noDescription}
                  className="mt-3 text-sm leading-relaxed text-muted-foreground"
                />
              </section>

              <section className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
                <div className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-accent text-primary">
                    <Sparkles aria-hidden="true" className="size-4" />
                  </span>
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    {cd.whatYouLearnTitle}
                  </h2>
                </div>
                <ul className="mt-4 grid gap-3 text-sm text-foreground/85 sm:grid-cols-2">
                  {cd.whatYouLearnItems.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/25 px-3.5 py-2.5"
                    >
                      <CheckCircle2
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-success"
                      />
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            </TabsContent>

            <TabsContent value="curriculum" className="mt-5">
              <div className="overflow-hidden rounded-2xl border bg-card shadow-xs">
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
                        isEnrolled && lesson.locked === true;
                      const body = (
                        <>
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold tabular-nums text-primary">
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
                                  className="h-5 shrink-0 px-1.5 text-[10px]"
                                >
                                  {cd.chapterLockedBadge}
                                </Badge>
                              ) : null}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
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
                                <span className="hidden truncate sm:inline">
                                  · {cd.chapterLockedNotice}
                                </span>
                              ) : null}
                            </span>
                          </span>
                          {isEnrolled ? (
                            chapterLocked ? (
                              <>
                                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                  <Lock
                                    aria-hidden="true"
                                    className="size-4"
                                  />
                                </span>
                                <span className="sr-only">
                                  {cd.chapterLockedBadge}
                                </span>
                              </>
                            ) : (
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent/80 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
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
                          {isEnrolled ? (
                            <Link
                              href={`/courses/${course.id}/lessons/${lesson.id}`}
                              className="group flex items-center gap-3.5 px-5 py-3.5 transition-colors hover:bg-muted/40 focus-visible:-outline-offset-2"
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

        {/* Right Sticky Action Card */}
        <aside
          aria-labelledby="enroll-heading"
          className="lg:sticky lg:top-24 lg:self-start"
        >
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="border-b bg-gradient-to-br from-accent/70 via-card to-card px-6 py-5">
              {isEnrolled ? (
                <Badge variant="success" className="mb-2.5 gap-1">
                  <CheckCircle2 aria-hidden="true" className="size-3" />
                  {cd.enrolledBadge}
                </Badge>
              ) : null}
              <h2
                id="enroll-heading"
                className="text-lg font-bold tracking-tight text-foreground"
              >
                {isEnrolled ? cd.enrolledTitle : cd.joinTitle}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {isEnrolled ? cd.enrolledSubtitle : cd.joinSubtitle}
              </p>
            </div>

            <div className="p-6">
              <ul className="space-y-3 text-sm text-foreground">
                <li className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <BookOpen aria-hidden="true" className="size-4" />
                  </span>
                  <span className="font-medium">
                    {cd.lessonsCount(lessons.length)}
                  </span>
                </li>
                {course.certificationEnabled !== false ? (
                  <li className="flex items-center gap-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                      <Award aria-hidden="true" className="size-4" />
                    </span>
                    <span>{cd.benefitCertificate}</span>
                  </li>
                ) : null}
                <li className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <Clock aria-hidden="true" className="size-4" />
                  </span>
                  <span>{cd.benefitLifetime}</span>
                </li>
                <li className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                    <MonitorSmartphone aria-hidden="true" className="size-4" />
                  </span>
                  <span>{cd.benefitDevices}</span>
                </li>
              </ul>

              <div className="mt-6 border-t pt-5">
                {checkingEnrollment ? (
                  <Skeleton className="h-11 w-full rounded-xl" />
                ) : Boolean(currentCheck?.error) ? (
                  <ErrorState
                    message={getLocalizedApiError(currentCheck?.error, t)}
                    onRetry={() => {
                      setEnrollmentRevision((value) => value + 1);
                    }}
                  />
                ) : isEnrolled ? (
                  <div className="space-y-2.5">
                    {continueLesson ? (
                      <Button
                        size="lg"
                        className="h-11 w-full rounded-xl font-semibold shadow-xs"
                        asChild
                      >
                        <Link
                          href={`/courses/${course.id}/lessons/${continueLesson.id}`}
                        >
                          <PlayCircle aria-hidden="true" className="size-4" />
                          {cd.continueLearning}
                        </Link>
                      </Button>
                    ) : (
                      <p className="text-center text-sm text-muted-foreground">
                        {cd.lessonsSoonHint}
                      </p>
                    )}
                    {reviewState?.eligible ? (
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        className="h-11 w-full justify-between rounded-xl border-amber-500/40 bg-amber-500/10 font-semibold text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                        onClick={() => setReviewDialogOpen(true)}
                      >
                        <span className="inline-flex items-center gap-2">
                          <Star
                            aria-hidden="true"
                            className="size-4 text-amber-500"
                            fill={reviewState.review ? "currentColor" : "none"}
                          />
                          <span>
                            {reviewState.review
                              ? t.courseReview.editReviewBtn
                              : t.courseReview.rateCourseBtn}
                          </span>
                        </span>
                        {reviewState.review ? (
                          <Badge
                            variant="outline"
                            className="border-amber-500/40 bg-amber-500/15 text-[11px] font-bold text-amber-700 dark:text-amber-200"
                          >
                            {t.courseReview.ratedBadge(
                              reviewState.review.rating,
                            )}
                          </Badge>
                        ) : null}
                      </Button>
                    ) : null}
                    {surveyState?.eligible ? (
                      <Button
                        type="button"
                        size="lg"
                        variant="outline"
                        className="h-11 w-full justify-between rounded-xl border-indigo-500/40 bg-indigo-500/10 font-semibold text-indigo-700 hover:bg-indigo-500/15 dark:text-indigo-300"
                        onClick={() => setSurveyDialogOpen(true)}
                      >
                        <span className="inline-flex items-center gap-2">
                          <ClipboardList aria-hidden="true" className="size-4" />
                          <span>
                            {surveyState.response
                              ? t.courseSurvey.editSurveyBtn
                              : t.courseSurvey.takeSurveyBtn}
                          </span>
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            surveyState.response
                              ? "border-emerald-500/40 bg-emerald-500/15 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                              : "border-indigo-500/40 bg-indigo-500/15 text-[11px] font-semibold text-indigo-700 dark:text-indigo-200"
                          }
                        >
                          {surveyState.response
                            ? t.courseSurvey.submittedBadge
                            : t.courseSurvey.pendingBadge}
                        </Badge>
                      </Button>
                    ) : null}
                  </div>
                ) : course.enrollmentMode === "ASSIGNED_ONLY" ? (
                  <div className="space-y-2 text-center">
                    <Button
                      size="lg"
                      variant="outline"
                      className="h-11 w-full rounded-xl"
                      disabled
                    >
                      <Lock aria-hidden="true" className="size-4" />
                      {c.assignedOnlyBadge}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {c.assignedOnlyNotice}
                    </p>
                  </div>
                ) : requestStatus === "PENDING" ? (
                  <Button
                    size="lg"
                    variant="outline"
                    className="h-11 w-full rounded-xl"
                    disabled
                  >
                    {c.pendingApprovalBadge}
                  </Button>
                ) : (
                  <ButtonLoading
                    size="lg"
                    className="h-11 w-full rounded-xl font-semibold shadow-xs"
                    onClick={handleEnroll}
                    loading={isEnrolling}
                    loadingText={c.enrolling}
                  >
                    {!session
                        ? c.signInToEnroll
                        : course.enrollmentMode === "APPROVAL_REQUIRED"
                          ? c.requestEnroll
                          : cd.enrollNow}
                  </ButtonLoading>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {isEnrolled && session ? (
        <>
          <CourseHomeworkPanel
            courseId={course.id}
            token={session.user.accessToken}
          />
          <CourseReviewDialog
            open={reviewDialogOpen}
            onOpenChange={setReviewDialogOpen}
            courseId={course.id}
            courseTitle={course.title}
            token={session.user.accessToken}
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
            courseId={course.id}
            courseTitle={course.title}
            token={session.user.accessToken}
            surveyState={surveyState}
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
