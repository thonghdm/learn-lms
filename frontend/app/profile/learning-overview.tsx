import { useAsyncResource } from "@/hooks/useAsyncResource";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { stripHtmlToText } from "@/lib/html-text";
import { BookOpen, CheckCircle, Trophy, type LucideIcon } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { fetchEnrollments } from "@/lib/api";
interface Course {
  id: string;
  title: string;
  description: string;
  price: number;
  author: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
  };
  lessons: {
    id: string;
    title: string;
    order: number;
  }[];
}

interface Enrollment {
  id: string;
  status: string;
  progress: number;
  completed?: boolean;
  completedLessonCount: number;
  course: Course;
  createdAt: string;
}
export function LearningOverview({
  userId,
  token,
}: {
  userId: string;
  token: string;
}) {
  const { t } = useLocale();
  const s = t.profilePage;
  const p = t.profileSettings;
  const {
    data,
    loading,
    error,
    reload: loadEnrollments,
  } = useAsyncResource<Enrollment[]>(
    (signal) => fetchEnrollments(token, signal),
    [userId],
    { enabled: Boolean(userId && token) },
  );
  const enrollments = data ?? [];
  const loadError = error ? p.coursesLoadFailed : null;
  const completedCourses = (enrollments || []).filter(
    (e) => e.completed === true,
  ).length;
  const totalLessons = (enrollments || []).reduce(
    (acc, e) => acc + (e.course.lessons?.length || 0),
    0,
  );
  const completedLessons = enrollments.reduce(
    (sum, enrollment) => sum + enrollment.completedLessonCount,
    0,
  );
  const authorName = (author: Course["author"]) =>
    [author.firstName, author.lastName].filter(Boolean).join(" ") ||
    author.username;
  const coursesEmpty = (
    <EmptyState
      size="sm"
      icon={BookOpen}
      title={s.emptyCourses}
      description={s.emptyCoursesHint}
      action={
        <Button asChild size="sm">
          <Link href="/courses">{s.browseCourses}</Link>
        </Button>
      }
    />
  );

  const listSkeleton = (
    <LoadingRegion label={s.loadingCourses} className="space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <Skeleton key={i} className="h-20 w-full" />
      ))}
    </LoadingRegion>
  );

  const loadErrorState = loadError ? (
    <ErrorState
      title={p.coursesLoadFailed}
      message={t.learningCenter.common.loadError}
      onRetry={loadEnrollments}
      retryLabel={t.learningCenter.common.retry}
    />
  ) : null;
  if (loading) return listSkeleton;
  if (loadErrorState) return loadErrorState;
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-semibold">{s.overview}</h2>
      <dl className="grid gap-4 sm:grid-cols-3">
        <ProfileStat
          icon={BookOpen}
          label={s.enrolled}
          value={(enrollments || []).length}
        />
        <ProfileStat
          icon={Trophy}
          label={s.completed}
          value={completedCourses}
        />
        <ProfileStat
          icon={CheckCircle}
          label={p.completedLessons}
          value={completedLessons}
          hint={p.totalLessons(totalLessons)}
        />
      </dl>
      <Card>
        <CardHeader>
          <CardTitle>{s.enrolled}</CardTitle>
        </CardHeader>
        <CardContent>
          {enrollments.length > 0 ? (
            <ul className="divide-y">
              {(enrollments || []).map((enrollment) => {
                const done = enrollment.completed === true;
                return (
                  <li key={enrollment.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h4 className="text-base font-semibold">
                          {enrollment.course.title}
                        </h4>
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {stripHtmlToText(enrollment.course.description)}
                        </p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {authorName(enrollment.course.author)}
                        </p>
                      </div>
                      <Badge variant={done ? "success" : "secondary"}>
                        {done ? <CheckCircle aria-hidden="true" /> : null}
                        {done ? s.done : s.inProgress}
                      </Badge>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-sm">
                        <span id={`progress-${enrollment.id}`}>
                          {s.progress}
                        </span>
                        <span className="tabular-nums">
                          {enrollment.progress}%
                        </span>
                      </div>
                      <Progress
                        value={enrollment.progress}
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={enrollment.progress}
                        aria-labelledby={`progress-${enrollment.id}`}
                      />
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm text-muted-foreground">
                          {p.totalLessons(
                            enrollment.course.lessons?.length || 0,
                          )}
                        </span>
                        <Link
                          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary"
                          href={`/courses/${enrollment.course.id}`}
                        >
                          {done ? s.review : s.continue}
                          <span className="sr-only">
                            {" "}
                            {enrollment.course.title}
                          </span>
                        </Link>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            coursesEmpty
          )}
        </CardContent>
      </Card>
    </section>
  );
}
function ProfileStat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
}) {
  return (
    <div className="surface flex flex-col gap-3 p-5">
      <dt className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
        {label}
        <Icon aria-hidden="true" className="size-4" />
      </dt>
      <dd className="space-y-1">
        <span className="block text-2xl font-semibold tracking-tight tabular-nums">
          {value}
        </span>
        {hint && (
          <span className="block text-xs text-muted-foreground">{hint}</span>
        )}
      </dd>
    </div>
  );
}
