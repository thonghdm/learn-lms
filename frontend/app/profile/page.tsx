"use client";

import { useSession } from "next-auth/react";
import { useCallback, useEffect, useState } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { stripHtmlToText } from "@/lib/html-text";
import {
  Bell,
  BookOpen,
  Volume2,
  Trophy,
  Calendar,
  CheckCircle,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { MainNav } from "@/components/layout/main-nav";
import { Footer } from "@/components/layout/footer";
import { useNotificationRealtime } from "@/components/learner/NotificationRealtimeProvider";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import api, { fetchEnrollments } from "@/lib/api";
import { useSiteSettings } from "@/lib/site-settings-context";
import {
  ProfileAccount,
  ProfileSecurity,
  type Profile,
} from "./profile-account";
import { ProfilePersonality } from "./profile-personality";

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
  completedLessonCount: number;
  course: Course;
  createdAt: string;
}

export default function ProfilePage() {
  const { data: session, status, update } = useSession();
  const { t, intlTag } = useLocale();
  const s = t.profilePage;
  const { settings, loaded: settingsLoaded } = useSiteSettings();
  const { prefs, updatePrefs, playTestSound } = useNotificationRealtime();
  const n = t.learningCenter.notifications;
  const p = t.profileSettings;
  const token = session?.accessToken;
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileFailed, setProfileFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (status === "unauthenticated") {
      redirect("/auth/signin");
    }
  }, [status]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    api
      .get<Profile>("/users/profile", { signal: controller.signal })
      .then(({ data }) => setProfile(data))
      .catch(() => {
        if (!controller.signal.aborted) setProfileFailed(true);
      });
    return () => controller.abort();
  }, [token, attempt]);

  const loadEnrollments = useCallback(async () => {
    if (!session?.accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      setEnrollments(await fetchEnrollments(session.accessToken));
    } catch {
      setLoadError(p.coursesLoadFailed);
    } finally {
      setLoading(false);
    }
  }, [session?.accessToken, p.coursesLoadFailed]);

  useEffect(() => {
    if (status === "authenticated") loadEnrollments();
  }, [status, loadEnrollments]);

  if (status === "loading" || !session) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <MainNav />
        <main id="main-content" className="flex-1">
          <LoadingRegion
            label={s.loading}
            className="container-page max-w-6xl space-y-8 py-10 sm:py-12"
          >
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-full sm:size-20" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-64 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-10 w-full" />
            <div className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
          </LoadingRegion>
        </main>
        <Footer />
      </div>
    );
  }

  const completedCourses = (enrollments || []).filter(
    (e) => e.progress >= 100,
  ).length;
  const totalLessons = (enrollments || []).reduce(
    (acc, e) => acc + (e.course.lessons?.length || 0),
    0,
  );
  const completedLessons = enrollments.reduce(
    (sum, enrollment) => sum + enrollment.completedLessonCount,
    0,
  );
  const displayName = profile
    ? [profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
      profile.username
    : session.user.name;
  const memberSince =
    profile?.createdAt &&
    new Intl.DateTimeFormat(intlTag, {
      year: "numeric",
      month: "long",
    }).format(new Date(profile.createdAt));
  const role =
    session.user.role === "admin"
      ? s.admin
      : session.user.role === "instructor"
        ? s.instructor
        : s.student;
  const authorName = (author: Course["author"]) =>
    [author.firstName, author.lastName].filter(Boolean).join(" ") ||
    author.username;

  const initials = (displayName || session.user.email || "U")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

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

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex-1">
        <div className="container-page max-w-6xl py-10 sm:py-12">
          <header className="mb-7 overflow-hidden rounded-2xl border bg-card">
            <div className="h-1.5 bg-primary" aria-hidden="true" />
            <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-8">
              <span
                aria-hidden="true"
                className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary/10 text-2xl font-semibold text-primary sm:size-20"
              >
                {initials}
              </span>
              <div className="min-w-0 space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {p.title}
                </p>
                <h1 className="break-words text-2xl font-bold tracking-tight sm:text-3xl">
                  {displayName || p.title}
                </h1>
                <p className="text-sm text-muted-foreground">{s.subtitle}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Badge variant="secondary">
                    <ShieldCheck aria-hidden="true" />
                    {role}
                  </Badge>
                  {memberSince && (
                    <Badge variant="outline">
                      <Calendar aria-hidden="true" />
                      {s.memberSince} {memberSince}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </header>

          <Tabs defaultValue="settings" className="space-y-6">
            <TabsList className="grid h-auto w-full grid-cols-3 sm:w-fit">
              <TabsTrigger
                className="min-h-9 whitespace-normal"
                value="settings"
              >
                {s.settings}
              </TabsTrigger>
              <TabsTrigger
                className="min-h-9 whitespace-normal"
                value="overview"
              >
                {s.overview}
              </TabsTrigger>
              <TabsTrigger
                className="min-h-9 whitespace-normal"
                value="courses"
              >
                {s.courses}
              </TabsTrigger>
            </TabsList>

            <TabsContent value="settings">
              <h2 className="sr-only">{s.settings}</h2>
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <div className="space-y-6">
                  {profile ? (
                    <ProfileAccount
                      key={profile.id}
                      profile={profile}
                      onSaved={(data) => {
                        setProfile(data);
                        void update({}).catch(() => null);
                      }}
                    />
                  ) : profileFailed || !token ? (
                    <ErrorState
                      title={p.loadFailed}
                      message={t.learningCenter.common.loadError}
                      onRetry={() => {
                        setProfileFailed(false);
                        setAttempt((value) => value + 1);
                      }}
                      retryLabel={t.learningCenter.common.retry}
                    />
                  ) : (
                    <LoadingRegion label={s.loading}>
                      <Skeleton className="h-80 w-full" />
                    </LoadingRegion>
                  )}
                  <ProfileSecurity />
                </div>
                <div className="space-y-6">
                  {profile && <ProfilePersonality legacy={settingsLoaded && settings.mbtiEnabled ? profile.mbtiType : null} />}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Bell
                          aria-hidden="true"
                          className="size-5 text-primary"
                        />
                        {n.prefsTitle}
                      </CardTitle>
                      <p className="text-sm text-muted-foreground">
                        {n.prefsDescription}
                      </p>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <NotificationToggleRow
                        title={n.prefRealtime}
                        description={n.prefRealtimeHint}
                        checked={prefs.realtimeEnabled}
                        onChange={(checked) =>
                          updatePrefs({ realtimeEnabled: checked })
                        }
                      />
                      <Separator />
                      <NotificationToggleRow
                        title={n.prefSound}
                        description={n.prefSoundHint}
                        checked={prefs.soundEnabled}
                        onChange={(checked) =>
                          updatePrefs({ soundEnabled: checked })
                        }
                        extra={
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={playTestSound}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <Volume2 aria-hidden="true" className="size-3.5" />
                            {n.testSound}
                          </Button>
                        }
                      />
                      <Separator />
                      <NotificationToggleRow
                        title={n.prefToast}
                        description={n.prefToastHint}
                        checked={prefs.toastEnabled}
                        onChange={(checked) =>
                          updatePrefs({ toastEnabled: checked })
                        }
                      />
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>
            <TabsContent value="overview" className="space-y-6">
              <h2 className="sr-only">{s.overview}</h2>
              {loading ? (
                <LoadingRegion
                  label={s.loadingStats}
                  className="grid gap-4 sm:grid-cols-3"
                >
                  {Array.from({ length: 3 }).map((_, i) => (
                    <Skeleton key={i} className="h-28" />
                  ))}
                </LoadingRegion>
              ) : loadErrorState ? (
                loadErrorState
              ) : (
                <>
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
                      <CardTitle>{s.recent}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {(enrollments || []).length > 0 ? (
                        <ul className="divide-y">
                          {(enrollments || []).slice(0, 3).map((enrollment) => (
                            <li
                              key={enrollment.id}
                              className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                                  <BookOpen
                                    aria-hidden="true"
                                    className="size-5"
                                  />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate font-medium">
                                    {enrollment.course.title}
                                  </p>
                                  <p className="truncate text-sm text-muted-foreground">
                                    {authorName(enrollment.course.author)}
                                  </p>
                                </div>
                              </div>
                              <div className="shrink-0 text-right">
                                <p className="text-sm font-medium tabular-nums">
                                  {enrollment.progress}%
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {p.totalLessons(
                                    enrollment.course.lessons?.length || 0,
                                  )}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        coursesEmpty
                      )}
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>

            <TabsContent value="courses" className="space-y-6">
              <h2 className="sr-only">{s.courses}</h2>
              <Card>
                <CardHeader>
                  <CardTitle>{s.enrolled}</CardTitle>
                </CardHeader>
                <CardContent>
                  {loading ? (
                    listSkeleton
                  ) : loadErrorState ? (
                    loadErrorState
                  ) : (enrollments || []).length > 0 ? (
                    <ul className="space-y-4">
                      {(enrollments || []).map((enrollment) => {
                        const done = enrollment.progress >= 100;
                        return (
                          <li
                            key={enrollment.id}
                            className="rounded-lg border p-4"
                          >
                            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <h4 className="text-base font-semibold">
                                  {enrollment.course.title}
                                </h4>
                                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                                  {stripHtmlToText(
                                    enrollment.course.description,
                                  )}
                                </p>
                                <p className="mt-1 text-sm text-muted-foreground">
                                  {authorName(enrollment.course.author)}
                                </p>
                              </div>
                              <Badge variant={done ? "success" : "secondary"}>
                                {done ? (
                                  <CheckCircle aria-hidden="true" />
                                ) : null}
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
                              <div className="mt-3 flex items-center justify-between">
                                <span className="text-sm text-muted-foreground">
                                  {p.totalLessons(
                                    enrollment.course.lessons?.length || 0,
                                  )}
                                </span>
                                <Button
                                  asChild
                                  size="sm"
                                  variant={done ? "outline" : "default"}
                                >
                                  <Link
                                    href={`/courses/${enrollment.course.id}`}
                                  >
                                    {done ? s.review : s.continue}
                                    <span className="sr-only">
                                      {" "}
                                      {enrollment.course.title}
                                    </span>
                                  </Link>
                                </Button>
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
            </TabsContent>
          </Tabs>
        </div>
      </main>
      <Footer />
    </div>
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
      <dt className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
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

function NotificationToggleRow({
  title,
  description,
  checked,
  onChange,
  extra,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        {extra}
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-label={title}
          onClick={() => onChange(!checked)}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            checked ? "bg-primary" : "bg-muted-foreground/30",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "pointer-events-none block size-5 rounded-full bg-white shadow-xs transition-transform",
              checked ? "translate-x-5" : "translate-x-0",
            )}
          />
        </button>
      </div>
    </div>
  );
}
