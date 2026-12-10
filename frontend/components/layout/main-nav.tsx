"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import { Bell, ChevronDown, Globe, LogOut, Menu, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { SUPPORTED_LOCALES } from "@/lib/i18n";
import { useSiteSettings } from "@/lib/site-settings-context";
import { cn } from "@/lib/utils";
import { fetchTeamNavScope } from "@/lib/team-center";

import { SiteBrand } from "./site-brand";
import { useLocale } from "@/lib/i18n/use-locale";
import { useNotificationRealtime } from "@/components/learner/NotificationRealtimeProvider";

export function MainNav() {
  const { locale, setLocale, t } = useLocale();
  const { unreadCount } = useNotificationRealtime();
  const d = t.learningUi;
  const { settings } = useSiteSettings();
  const currentLocaleMeta =
    SUPPORTED_LOCALES.find((item) => item.value === locale) ??
    SUPPORTED_LOCALES[0];
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [teamAccess, setTeamAccess] = useState<{
    userId: string;
    hasAccess: boolean;
    canAccessConsole: boolean;
    attendanceOnly: boolean;
  } | null>(null);
  const userId = session?.user?.id;
  const token = session?.accessToken;
  useEffect(() => {
    if (status !== "authenticated" || !userId || !token) return;
    let active = true;
    fetchTeamNavScope(userId, token)
      .then((scope) => {
        if (active)
          setTeamAccess({
            userId,
            hasAccess: scope.hasAccess,
            canAccessConsole: scope.canAccessConsole,
            attendanceOnly:
              scope.hasAttendanceAccess &&
              !scope.hasDashboardAccess &&
              !scope.hasCertificatesAccess,
          });
      })
      .catch(() => {
        if (active) setTeamAccess(null);
      });
    return () => {
      active = false;
    };
  }, [status, userId, token]);
  const [openPath, setOpenPath] = useState<string | null>(null);
  const mobileMenuOpen = openPath === pathname;
  const menuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Escape closes the mobile menu and returns focus to its toggle.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPath(null);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

  const isActive = (path: string) =>
    path === "/"
      ? pathname === "/"
      : pathname === path || pathname.startsWith(`${path}/`);

  const navItems = session
    ? [
        { name: t.attendance.learningCenter, path: "/dashboard" },
        ...(settings.showLegacyOrganizationsNav
          ? [{ name: d.organizations, path: "/organizations" }]
          : []),
        ...(status === "authenticated" &&
        teamAccess?.userId === userId &&
        teamAccess?.hasAccess
          ? [
              {
                name: teamAccess.attendanceOnly
                  ? t.attendance.navTitle
                  : d.teamCenter,
                path: "/team-center",
              },
            ]
          : []),
      ]
    : [];

  const linkClass = (active: boolean) =>
    cn(
      "rounded-md px-3 py-2 text-sm font-medium transition-colors",
      active
        ? "bg-accent text-accent-foreground"
        : "text-muted-foreground hover:bg-muted hover:text-foreground",
    );

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="flex items-center gap-2 rounded-md">
            <SiteBrand />
          </Link>
          <nav
            aria-label={d.navMain}
            className="hidden items-center gap-1 md:flex"
          >
            {navItems.map((item) => {
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  aria-current={active ? "page" : undefined}
                  className={linkClass(active)}
                >
                  {item.name}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t.shell.header.language}
                className="h-8 gap-1.5 rounded-full px-3 text-xs font-medium"
              >
                <Globe
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                <span>{currentLocaleMeta.label}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-3 text-muted-foreground"
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {SUPPORTED_LOCALES.map((item) => (
                <DropdownMenuItem
                  key={item.value}
                  onSelect={() => setLocale(item.value)}
                  className={cn(
                    "justify-between text-xs",
                    locale === item.value &&
                      "bg-accent font-medium text-accent-foreground",
                  )}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {item.shortLabel}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ThemeToggle />
          {teamAccess?.userId === userId && teamAccess?.canAccessConsole ? (
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin">{t.attendance.admin}</Link>
            </Button>
          ) : null}
          {status === "loading" ? (
            <Skeleton className="h-9 w-40" />
          ) : status === "authenticated" ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                asChild
                className="relative text-muted-foreground hover:text-foreground"
              >
                <Link
                  href="/dashboard/notifications"
                  aria-current={
                    isActive("/dashboard/notifications") ? "page" : undefined
                  }
                  aria-label={t.learningCenter.notifications.title}
                >
                  <Bell aria-hidden="true" className="size-4" />
                  {unreadCount > 0 ? (
                    <span className="absolute -top-0.5 -right-0.5 flex min-w-[1.125rem] items-center justify-center rounded-full bg-destructive px-1 py-0.5 text-[10px] font-bold leading-none text-destructive-foreground shadow-xs tabular-nums">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  ) : null}
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                asChild
                className="text-muted-foreground hover:text-foreground"
              >
                <Link
                  href="/profile"
                  aria-current={isActive("/profile") ? "page" : undefined}
                >
                  <User aria-hidden="true" className="size-4" />
                  <span className="sr-only">{d.profile}</span>
                </Link>
              </Button>
              <Button
                variant="ghost"
                onClick={() => signOut()}
                className="text-muted-foreground hover:text-foreground"
              >
                <LogOut aria-hidden="true" />
                {d.signOut}
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                asChild
                className="text-muted-foreground hover:text-foreground"
              >
                <Link href="/auth/signin">{d.signIn}</Link>
              </Button>
              <Button asChild>
                <Link href="/auth/signup">{d.getStarted}</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 md:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={t.shell.header.language}
                className="h-8 gap-1 rounded-full px-2.5 text-xs font-medium"
              >
                <Globe
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                <span>{currentLocaleMeta.shortLabel}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {SUPPORTED_LOCALES.map((item) => (
                <DropdownMenuItem
                  key={item.value}
                  onSelect={() => setLocale(item.value)}
                  className={cn(
                    "justify-between text-xs",
                    locale === item.value &&
                      "bg-accent font-medium text-accent-foreground",
                  )}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {item.shortLabel}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ThemeToggle />
          {teamAccess?.userId === userId && teamAccess?.canAccessConsole ? (
            <Button variant="ghost" size="sm" asChild>
              <Link href="/admin">{t.attendance.admin}</Link>
            </Button>
          ) : null}
          {status === "authenticated" ? (
            <Button
              variant="ghost"
              size="icon"
              asChild
              className="relative text-muted-foreground hover:text-foreground"
            >
              <Link
                href="/dashboard/notifications"
                aria-label={t.learningCenter.notifications.title}
              >
                <Bell aria-hidden="true" className="size-4" />
                {unreadCount > 0 ? (
                  <span className="absolute top-0.5 right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 py-0.5 text-[9px] font-bold leading-none text-destructive-foreground tabular-nums">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </Link>
            </Button>
          ) : null}
          <Button
            ref={toggleRef}
            variant="ghost"
            size="icon"
            onClick={() => setOpenPath(mobileMenuOpen ? null : pathname)}
            aria-expanded={mobileMenuOpen}
            aria-controls={menuId}
            aria-label={mobileMenuOpen ? d.closeMenu : d.openMenu}
            className="text-muted-foreground"
          >
            {mobileMenuOpen ? (
              <X aria-hidden="true" className="size-5" />
            ) : (
              <Menu aria-hidden="true" className="size-5" />
            )}
          </Button>
        </div>
      </div>

      <div
        id={menuId}
        hidden={!mobileMenuOpen}
        className="absolute inset-x-0 top-16 border-b bg-background shadow-md md:hidden"
      >
        <div className="container-page flex flex-col gap-5 py-5">
          <nav aria-label={d.navMain} className="flex flex-col gap-1">
            {navItems.map((item) => {
              const active = isActive(item.path);
              return (
                <Link
                  key={item.path}
                  href={item.path}
                  aria-current={active ? "page" : undefined}
                  className={cn(linkClass(active), "text-base")}
                >
                  {item.name}
                </Link>
              );
            })}
          </nav>
          <div className="flex flex-col gap-2 border-t pt-4">
            {status === "authenticated" ? (
              <>
                <Button
                  variant="ghost"
                  asChild
                  className="justify-start text-muted-foreground"
                >
                  <Link href="/profile">
                    <User aria-hidden="true" />
                    {d.profile}
                  </Link>
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => signOut()}
                  className="justify-start text-muted-foreground"
                >
                  <LogOut aria-hidden="true" />
                  {d.signOut}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" asChild>
                  <Link href="/auth/signin">{d.signIn}</Link>
                </Button>
                <Button asChild>
                  <Link href="/auth/signup">{d.getStarted}</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
