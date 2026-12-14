"use client";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  Bell,
  Brain,
  Building2,
  BookOpen,
  ChartNoAxesColumn,
  ChevronRight,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { MainNav } from "@/components/layout/main-nav";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import { useSiteSettings } from "@/lib/site-settings-context";
import {
  ProfileAccount,
  ProfileSecurity,
  type Profile,
} from "./mobile-profile-account";
import { ProfilePersonality } from "./profile-personality";
import { cn } from "@/lib/utils";
import { NotificationSettings } from "./notification-settings";
import { LearningOverview } from "./learning-overview";

type Panel = "profile" | "personality" | "notifications" | "learning";
const rowClass =
  "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

export default function ProfilePage() {
  const { data: session, status, update } = useSession();
  const { t, intlTag, locale } = useLocale();
  const s = t.profilePage;
  const { settings, loaded: settingsLoaded } = useSiteSettings();
  const p = t.profileSettings;
  const token = session?.accessToken ?? null;
  const userId = session?.user?.id ?? null;
  const [panel, setPanel] = useState<Panel | null>(null);
  const detail = useRef<HTMLDivElement>(null);
  const lastTrigger = useRef<HTMLButtonElement | null>(null);
  const active = panel ?? "profile";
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

  if (status === "loading" || !session)
    return (
      <>
        <MainNav />
        <LoadingRegion label={s.loading} className="container-page py-4">
          <Skeleton className="h-24" />
          <Skeleton className="mt-4 h-64" />
        </LoadingRegion>
      </>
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
  const initials = (displayName || session.user.email || "U")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const unit = profile?.orgUnit?.nameI18n;
  const unitName = unit && (unit[locale] || unit.vi || Object.values(unit)[0]);

  function option(id: Panel, Icon: LucideIcon, title: string) {
    return (
      <button
        type="button"
        className={rowClass}
        aria-controls="profile-detail"
        onClick={(event) => {
          lastTrigger.current = event.currentTarget;
          setPanel(id);
          requestAnimationFrame(() => detail.current?.focus());
        }}
      >
        <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <span className="flex-1">{title}</span>
        <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
      </button>
    );
  }
  return (
    <div className="flex flex-1 flex-col bg-background">
      <MainNav />
      <main
        id="main-content"
        className="container-page w-full max-w-6xl py-4 sm:py-8"
      >
        <h1 className="mb-4 text-2xl font-semibold tracking-tight sm:text-3xl">
          {s.settings}
        </h1>
        <div className="grid items-start gap-6">
          <div className={cn("space-y-5", panel && "hidden")}>
            <header className="flex items-center gap-3 rounded-xl bg-card p-4">
              <span
                aria-hidden
                className="grid size-14 shrink-0 place-items-center rounded-full bg-muted text-lg font-semibold"
              >
                {initials}
              </span>
              <div className="min-w-0">
                <p className="break-words text-lg font-semibold">
                  {displayName || p.title}
                </p>
                <p className="text-[13px] text-muted-foreground">
                  {role}
                  {memberSince && (
                    <>
                      {" "}
                      · {s.memberSince} {memberSince}
                    </>
                  )}
                </p>
              </div>
            </header>
            <section>
              <h2 className="mb-2 text-base font-semibold">
                {s.personalDetails}
              </h2>
              <div className="divide-y overflow-hidden rounded-xl bg-card">
                {option("profile", UserRound, s.editProfile)}
                {unitName && (
                  <div className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm">
                    <Building2
                      aria-hidden
                      className="size-5 shrink-0 text-muted-foreground"
                    />
                    <span className="font-semibold">{s.orgUnit}</span>
                    <span className="ml-auto min-w-0 break-words text-right text-muted-foreground">
                      {unitName}
                    </span>
                  </div>
                )}
                {option("personality", Brain, t.personality.title)}
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-base font-semibold">{s.preferences}</h2>
              <div className="divide-y overflow-hidden rounded-xl bg-card">
                <ProfileSecurity />
                {option(
                  "notifications",
                  Bell,
                  t.learningCenter.notifications.prefsTitle,
                )}
              </div>
            </section>
            <section>
              <h2 className="mb-2 text-base font-semibold">{s.learning}</h2>
              <div className="divide-y overflow-hidden rounded-xl bg-card">
                {option("learning", ChartNoAxesColumn, s.overview)}
                <Link href="/dashboard/courses" className={rowClass}>
                  <BookOpen
                    aria-hidden
                    className="size-5 text-muted-foreground"
                  />
                  <span className="flex-1">{s.courses}</span>
                  <ChevronRight
                    aria-hidden
                    className="size-4 text-muted-foreground"
                  />
                </Link>
              </div>
            </section>
          </div>
          <div
            id="profile-detail"
            ref={detail}
            tabIndex={-1}
            className={cn("min-w-0 scroll-mt-20", !panel && "hidden")}
          >
            <button
              type="button"
              className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold"
              onClick={() => {
                setPanel(null);
                requestAnimationFrame(() => lastTrigger.current?.focus());
              }}
            >
              <ArrowLeft aria-hidden className="size-4" />
              {s.backToAccount}
            </button>
            <div hidden={active !== "profile" && active !== "personality"}>
              {profile ? (
                <>
                  <div hidden={active !== "profile"}>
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
                  </div>
                  {active === "personality" && (
                    <ProfilePersonality
                      key={profile.id}
                      legacy={
                        settingsLoaded && settings.mbtiEnabled
                          ? profile.mbtiType
                          : null
                      }
                    />
                  )}
                </>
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
            </div>
            {active === "notifications" && <NotificationSettings />}
            {active === "learning" && token && userId && (
              <LearningOverview userId={userId} token={token} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
