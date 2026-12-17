"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useTheme } from "next-themes";
import { performSignOut } from "@/lib/auth-client";
import {
  Award,
  Bell,
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  Globe,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Sun,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError } from "@/lib/api-error";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { SUPPORTED_LOCALES } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useWorkspaceNav } from "@/hooks/useWorkspaceNav";
import { useAuth } from "@/hooks/useAuth";

import { SiteBrand } from "./site-brand";
import { UserAccountMenu } from "./user-account-menu";
import { WorkspaceTabs } from "./WorkspaceTabs";
import { useLocale } from "@/lib/i18n/use-locale";
import { useNotificationRealtime } from "@/components/learner/NotificationRealtimeProvider";

export function MainNav({
  mobileMenuOpen: controlledOpen,
  onMobileMenuOpenChange,
  unreadCountOverride,
}: {
  mobileMenuOpen?: boolean;
  onMobileMenuOpenChange?: (open: boolean) => void;
  unreadCountOverride?: number;
} = {}) {
  const { locale, setLocale, t } = useLocale();
  const { theme, setTheme } = useTheme();
  const { unreadCount } = useNotificationRealtime();
  const d = t.learningUi;
  const lc = t.learningCenter;
  const currentLocaleMeta =
    SUPPORTED_LOCALES.find((item) => item.value === locale) ??
    SUPPORTED_LOCALES[0];
  const pathname = usePathname();
  const { navItems, status, scope } = useWorkspaceNav();
  const { user } = useAuth();
  const displayName = user?.name || user?.username || d.profile;
  const roleLabel =
    scope?.canAccessConsole || user?.role?.toUpperCase() === "ADMIN"
      ? d.roleAdmin
      : scope?.hasAccess
        ? d.roleManager
        : d.roleLearner;
  const [openPath, setOpenPath] = useState<string | null>(null);
  const mobileMenuOpen =
    controlledOpen !== undefined ? controlledOpen : openPath === pathname;
  const setMobileMenuOpen = (open: boolean) => {
    if (onMobileMenuOpenChange) {
      onMobileMenuOpenChange(open);
      return;
    }
    setOpenPath(open ? pathname : null);
  };
  const effectiveUnread =
    unreadCountOverride !== undefined
      ? Math.max(unreadCountOverride, unreadCount)
      : unreadCount;

  const signOutMutation = useSafeMutation(() => performSignOut(), {
    keepPendingOnSuccess: true,
  });

  async function handleSignOut() {
    try {
      await signOutMutation.run();
    } catch (error) {
      toast.error(getLocalizedApiError(error, t));
    }
  }

  const isActive = (path: string) =>
    path === "/"
      ? pathname === "/"
      : pathname === path || pathname.startsWith(`${path}/`);

  const isLearningItemActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : isActive(href);

  const learningItems = [
    { href: "/dashboard", label: lc.nav.dashboard, icon: LayoutDashboard },
    { href: "/dashboard/courses", label: lc.nav.courses, icon: BookOpen },
    {
      href: "/dashboard/assessments",
      label: lc.nav.assessments,
      icon: ClipboardCheck,
    },
    { href: "/dashboard/certificates", label: lc.nav.certificates, icon: Award },
    { href: "/courses", label: lc.nav.registration, icon: GraduationCap },
    {
      href: "/dashboard/notifications",
      label: lc.nav.notifications,
      icon: Bell,
      badge: effectiveUnread,
    },
    { href: "/profile", label: d.profile, icon: User },
  ];

  const themeOptions = [
    { value: "system", label: d.themeSystem, icon: Monitor },
    { value: "light", label: d.themeLight, icon: Sun },
    { value: "dark", label: d.themeDark, icon: Moon },
  ] as const;

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="container-page flex h-14 items-center justify-between gap-4 md:h-16">
        <div className="flex items-center gap-4">
          <Link href="/" className="flex items-center gap-2 rounded-md">
            <SiteBrand />
          </Link>
          <WorkspaceTabs items={navItems} label={d.navMain} />
        </div>

        <div className="hidden items-center gap-1.5 md:flex lg:gap-2">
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
          <ThemeToggle className="size-8 rounded-full" />
          {status === "loading" ? (
            <LoadingRegion label={t.common.loading.default}>
              <Skeleton className="h-8 w-36 rounded-full" />
            </LoadingRegion>
          ) : status === "authenticated" ? (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                asChild
                className="relative rounded-full text-muted-foreground hover:text-foreground"
              >
                <Link
                  href="/dashboard/notifications"
                  aria-current={
                    isActive("/dashboard/notifications") ? "page" : undefined
                  }
                  aria-label={lc.notifications.title}
                >
                  <Bell aria-hidden="true" className="size-4" />
                  {effectiveUnread > 0 ? (
                    <span className="absolute -top-0.5 -right-0.5 flex min-w-[1.125rem] items-center justify-center rounded-full bg-destructive px-1 py-0.5 text-[11px] font-bold leading-none text-destructive-foreground shadow-xs tabular-nums">
                      {effectiveUnread > 99 ? "99+" : effectiveUnread}
                    </span>
                  ) : null}
                </Link>
              </Button>
              <UserAccountMenu
                displayName={displayName}
                roleLabel={roleLabel}
                email={user?.email}
                profileLabel={d.profile}
                signOutLabel={d.signOut}
                signingOutLabel={t.common.loading.signingOut}
                isSigningOut={signOutMutation.pending}
                onSignOut={() => void handleSignOut()}
                compactOnMd
              />
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="h-8 rounded-full px-3 text-muted-foreground hover:text-foreground"
              >
                <Link href="/auth/signin">{d.signIn}</Link>
              </Button>
              <Button size="sm" asChild className="h-8 rounded-full px-3.5">
                <Link href="/auth/signup">{d.getStarted}</Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 md:hidden">
          {status === "authenticated" ? (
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
                aria-label={lc.notifications.title}
              >
                <Bell aria-hidden="true" className="size-4" />
                {effectiveUnread > 0 ? (
                  <span className="absolute top-0.5 right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 py-0.5 text-[11px] font-bold leading-none text-destructive-foreground tabular-nums">
                    {effectiveUnread > 99 ? "99+" : effectiveUnread}
                  </span>
                ) : null}
              </Link>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? d.closeMenu : d.openMenu}
            className="text-muted-foreground hover:text-foreground"
          >
            <Menu aria-hidden="true" className="size-5" />
          </Button>
        </div>
      </div>

      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="right"
          closeLabel={d.closeMenu}
          className="w-[min(88vw,22rem)] p-0"
        >
          <SheetHeader className="px-5 py-4 pr-14">
            <SheetTitle className="text-base">{d.menuDrawerTitle}</SheetTitle>
          </SheetHeader>

          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            <nav aria-label={d.navMain} className="space-y-1">
              {navItems.map((item) => {
                const active = isActive(item.path);
                return (
                  <Link
                    key={item.path}
                    href={item.path}
                    onClick={() => setMobileMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                      active
                        ? "bg-accent font-semibold text-accent-foreground"
                        : "text-foreground hover:bg-surface-hover",
                    )}
                  >
                    {item.name}
                  </Link>
                );
              })}
            </nav>

            {status === "authenticated" ? (
              <nav
                aria-label={lc.nav.aria}
                className="space-y-1 border-t pt-4"
              >
                {learningItems.map(({ href, label, icon: Icon, badge }) => {
                  const active = isLearningItemActive(href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-11 items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                        active
                          ? "bg-accent font-semibold text-accent-foreground"
                          : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          aria-hidden="true"
                          className={cn("size-4 shrink-0", active && "text-primary")}
                        />
                        <span className="truncate">{label}</span>
                      </span>
                      {badge ? (
                        <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[11px] font-semibold leading-none text-destructive-foreground tabular-nums">
                          {badge > 99 ? "99+" : badge}
                        </span>
                      ) : null}
                    </Link>
                  );
                })}
              </nav>
            ) : null}

            <div className="space-y-3 border-t pt-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t.shell.header.language}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {SUPPORTED_LOCALES.map((item) => {
                    const active = locale === item.value;
                    return (
                      <button
                        key={item.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setLocale(item.value)}
                        className={cn(
                          "flex min-h-11 items-center justify-center rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                          active
                            ? "border-accent-foreground/60 bg-accent font-semibold text-accent-foreground"
                            : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                        )}
                      >
                        {item.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {d.themeLabel}
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {themeOptions.map(({ value, label, icon: Icon }) => {
                    const active = (theme ?? "system") === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTheme(value)}
                        className={cn(
                          "flex min-h-11 items-center justify-center gap-1 rounded-lg border px-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                          active
                            ? "border-accent-foreground/60 bg-accent font-semibold text-accent-foreground"
                            : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground",
                        )}
                      >
                        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t pt-4">
              {status === "loading" ? (
                <LoadingRegion
                  label={t.common.loading.default}
                  className="space-y-2"
                >
                  <Skeleton className="h-11 w-full" />
                  <Skeleton className="h-11 w-full" />
                </LoadingRegion>
              ) : status === "authenticated" ? (
                <ButtonLoading
                  variant="outline"
                  loading={signOutMutation.pending}
                  loadingText={t.common.loading.signingOut}
                  onClick={() => void handleSignOut()}
                  className="min-h-11 w-full justify-start text-muted-foreground hover:text-foreground"
                >
                  <LogOut aria-hidden="true" />
                  {d.signOut}
                </ButtonLoading>
              ) : (
                <>
                  <Button
                    variant="outline"
                    asChild
                    className="min-h-11 w-full"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Link href="/auth/signin">{d.signIn}</Link>
                  </Button>
                  <Button
                    asChild
                    className="min-h-11 w-full"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Link href="/auth/signup">{d.getStarted}</Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
