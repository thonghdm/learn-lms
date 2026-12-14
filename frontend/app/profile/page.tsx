"use client";
import { MobileLayout } from "@/components/layout/mobile-layout";
import MobileProfile from "./mobile-profile";

import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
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
import { useNotificationRealtime } from "@/components/learner/NotificationRealtimeProvider";
import { useLocale } from "@/lib/i18n/use-locale";
import { Switch } from "@/components/ui/switch";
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
  completed?: boolean;
  completedLessonCount: number;
  course: Course;
  createdAt: string;
}

export default function ProfilePage() {
  return (
    <MobileLayout mobile={<MobileProfile />}>
      <DesktopProfile />
    </MobileLayout>
  );
}

function DesktopProfile() {
  const { data: session, status, update } = useSession();
  const { t, intlTag } = useLocale();
  const s = t.profilePage;
  const { settings, loaded: settingsLoaded } = useSiteSettings();
  const { prefs, updatePrefs, playTestSound } = useNotificationRealtime();
  const n = t.learningCenter.notifications;
  const p = t.profileSettings;
  const token = session?.accessToken ?? null;
  const userId = session?.user?.id ?? null;
  const [activeTab, setActiveTab] = useState("settings");
  const { data, loading, error, reload: loadEnrollments } = useAsyncResource<Enrollment[]>(
    (signal) => fetchEnrollments(token!, signal),
    [userId],
    {
      enabled: status === "authenticated" && Boolean(token) && activeTab !== "settings",
    },
  );
  const enrollments = data ?? [];
  const loadError = error ? p.coursesLoadFailed : null;
  const {
    data: fetchedProfile,
    error: profileError,
    reload: reloadProfile,
  } = useAsyncResource<Profile>(
    (signal) => api.get<Profile>("/users/profile", { signal }).then((res) => res.data),
    [userId],
    { enabled: status === "authenticated" && Boolean(token) },
  );
  const activeUserIdRef = useRef<string | null>(userId);
  useEffect(() => {
    activeUserIdRef.current = userId;
  }, [userId]);
  const [savedOverride, setSavedOverride] = useState<{
    userId: string;
    baseProfile: Profile | null;
    profile: Profile;
  } | null>(null);
  const profile =
    savedOverride &&
    savedOverride.userId === userId &&
    savedOverride.baseProfile === fetchedProfile
      ? savedOverride.profile
      : fetchedProfile;
  const profileFailed = Boolean(profileError);

  useEffect(() => {
    if (status === "unauthenticated") {
      redirect("/auth/signin");
    }
  }, [status]);

  if (status === "loading" || !session) {
    return (
      <div className="flex flex-1 flex-col bg-background">
        <MainNav />
        <main id="main-content" className="flex-1">
          <LoadingRegion
            label={s.loading}
            className="container-page max-w-6xl space-y-8 py-4 sm:py-8"
          >
            <div className="flex items-center gap-4">
              <Skeleton className="size-16 rounded-full sm:size-20" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-8 w-48 max-w-full" />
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
      </div>
    );
  }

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
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main id="main-content" className="flex-1">
        <div className="container-page max-w-6xl py-4 sm:py-8">
          <header className="mb-7 overflow-hidden rounded-xl border bg-card">
            <div className="flex gap-3 p-4 sm:flex-row sm:items-center sm:p-8">
              <span
                aria-hidden="true"
                className="grid size-12 shrink-0 place-items-center rounded-xl bg-muted text-xl font-semibold text-foreground sm:size-20"
              >
                {initials}
              </span>
              <div className="min-w-0 space-y-2">
                <p className="text-sm font-medium text-muted-foreground">
                  {p.title}
                </p>
                <h1 className="break-words text-xl font-semibold tracking-tight sm:text-3xl">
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

          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
            <TabsList className="grid h-auto min-h-11 w-full grid-cols-3 gap-2 sm:w-fit">
              <TabsTrigger
                className="h-auto min-h-11 min-w-0 whitespace-normal px-1 text-xs font-semibold sm:px-3 sm:text-sm"
                value="settings"
              >
                {s.settings}
              </TabsTrigger>
              <TabsTrigger
                className="h-auto min-h-11 min-w-0 whitespace-normal px-1 text-xs font-semibold sm:px-3 sm:text-sm"
                value="overview"
              >
                {s.overview}
              </TabsTrigger>
              <TabsTrigger
                className="h-auto min-h-11 min-w-0 whitespace-normal px-1 text-xs font-semibold sm:px-3 sm:text-sm"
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
                        if (!activeUserIdRef.current || data.id !== activeUserIdRef.current) {
                          return;
                        }
                        setSavedOverride({
                          userId: data.id,
                          baseProfile: fetchedProfile,
                          profile: data,
                        });
                        void update({}).catch(() => null);
                      }}
                    />
                  ) : profileFailed || !token ? (
                    <ErrorState
                      title={p.loadFailed}
                      message={t.learningCenter.common.loadError}
                      onRetry={reloadProfile}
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
                  {profile ? (
                    <ProfilePersonality
                      key={profile.id}
                      legacy={settingsLoaded && settings.mbtiEnabled ? profile.mbtiType : null}
                    />
                  ) : !profileFailed ? (
                    <LoadingRegion label={s.loading}>
                      <Skeleton className="h-80 w-full" />
                    </LoadingRegion>
                  ) : null}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Bell
                          aria-hidden="true"
                          className="size-5 text-muted-foreground"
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
                            className="gap-1.5 text-xs"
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
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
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
                    <ul className="divide-y">
                      {(enrollments || []).map((enrollment) => {
                        const done = enrollment.completed === true;
                        return (
                          <li
                            key={enrollment.id}
                            className="py-4 first:pt-0 last:pb-0"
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
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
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
        <Switch aria-label={title} checked={checked} onCheckedChange={onChange} />
      </div>
    </div>
  );
}
