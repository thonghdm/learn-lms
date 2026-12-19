"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { ArrowLeft, Award, BookOpen, ClipboardList, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StickyBottomBar } from "@/components/ui/sticky-bottom-bar";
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
import {
  CourseCurriculumSection,
  type CourseDetailLesson,
} from "@/components/courses/CourseCurriculumSection";
import { CourseDetailHeader } from "@/components/courses/CourseDetailHeader";
import { CourseEnrollmentActions } from "@/components/courses/CourseEnrollmentActions";
import { CourseHomeworkPanel } from "@/components/courses/CourseHomeworkPanel";
import { CourseReviewDialog } from "@/components/courses/CourseReviewDialog";
import { CourseSurveyDialog } from "@/components/courses/CourseSurveyDialog";
import type {
  LearnerCourseReviewState,
  LearnerCourseSurveyState,
} from "@/types/course-review";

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
  lessons: CourseDetailLesson[];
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
    lessons: CourseDetailLesson[];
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
          <CourseDetailHeader
            title={course.title}
            imageUrl={course.imageUrl}
            authorUsername={course.author.username}
            enrollmentCount={course._count.enrollments}
            lessonsCount={lessons.length}
            totalMinutes={totalMinutes}
            isEnrolled={effectiveIsEnrolled}
          />

          <CourseCurriculumSection
            courseId={course.id}
            description={course.description}
            lessons={lessons}
            totalMinutes={totalMinutes}
            minutesPerLesson={MINUTES_PER_LESSON}
            isEnrolled={effectiveIsEnrolled}
          />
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
