"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { isAxiosError } from "axios";
import Link from "next/link";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { AdminTopHeader } from "@/components/admin/AdminTopHeader";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/lib/i18n/use-locale";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useWorkspaceNav } from "@/hooks/useWorkspaceNav";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const pathname = usePathname();
  if (pathname === "/admin/courses") {
    return <Suspense fallback={null}><CoursesAccess key={user?.id}>{children}</CoursesAccess></Suspense>;
  }
  return <AdminSession key={user?.id} probe={pathname === "/admin/tags" ? "/admin/tags?pageSize=1" : null}>{children}</AdminSession>;
}

function CoursesAccess({ children }: { children: React.ReactNode }) {
  const tab = useSearchParams().get("tab");
  const probe = tab === "course-assignments" || tab === "program-assignments"
    ? "/admin/course-assignments?pageSize=1"
    : tab === "enrollment-requests"
      ? "/admin/enrollment-requests?pageSize=1"
      : tab === "enrollments"
        ? "/admin/enrollments?pageSize=1"
        : tab === "programs" ? "/admin/programs?pageSize=1" : null;
  return <AdminSession probe={probe}>{children}</AdminSession>;
}

function AdminSession({ children, probe }: { children: React.ReactNode; probe: string | null }) {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const mobileMenuOpen = openPath === pathname;
  const enterpriseModule = pathname.match(
    /^\/admin\/(users|org-units|roles|tags|media|courses|programs|assessments|settings|notification-settings|certificates|announcements|audit-logs|email-logs)(?:\/|$)/,
  )?.[1];
  const probeUrl = user && probe ? probe :
    user && user.role !== "admin" && /^\/admin\/personality(?:\/|$)/.test(pathname)
      ? "/personality/admin-access"
      : user && user.role !== "admin" && (enterpriseModule || pathname === "/admin")
      ? pathname === "/admin"
        ? "/admin/overview/summary"
        : ["audit-logs", "email-logs"].includes(enterpriseModule ?? "")
          ? `/admin/${enterpriseModule}?pageSize=1`
          : enterpriseModule === "certificates"
            ? "/admin/certificates/settings"
            : `/admin/${enterpriseModule}${["users", "courses"].includes(enterpriseModule ?? "") ? "?paginated=true&pageSize=1" : ["org-units", "programs", "assessments", "announcements"].includes(enterpriseModule ?? "") ? "?pageSize=1" : ""}`
      : null;
  const access = useAdminResource<unknown>(probeUrl);
  const allowed =
    (!probe && user?.role === "admin") ||
    Boolean(probeUrl && access.data && !access.error && !access.loading);
  const { navItems } = useWorkspaceNav(allowed);
  const checkingAccess = isLoading || Boolean(probeUrl && access.loading);
  const probeStatus = isAxiosError(access.error) ? access.error.response?.status : undefined;
  const denied = !probeUrl || probeStatus === 403 || probeStatus === 404;

  useEffect(() => {
    if (!checkingAccess && (!user || probeStatus === 401)) {
      router.replace("/auth/signin");
    }
  }, [checkingAccess, probeStatus, router, user]);

  if (checkingAccess) {
    return (
      <LoadingRegion
        label={t.common.loadingAdmin}
        className="flex-1 bg-background"
      >
        <div className="border-b bg-background">
          <div className="container-page flex h-16 items-center justify-between">
            <Skeleton className="h-6 w-44" />
            <Skeleton className="h-8 w-36" />
          </div>
        </div>
        <div className="hidden border-b bg-card lg:block">
          <div className="container-page flex h-12 items-center gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-24" />
            ))}
          </div>
        </div>
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
          <Skeleton className="h-8 w-56" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        </div>
      </LoadingRegion>
    );
  }

  if (!user || probeStatus === 401) return null;
  if (!allowed) return (
    <main className="container-page py-10">
      <ErrorState
        title={denied ? t.common.admin.forbidden : t.common.admin.errorTitle}
        message={denied ? t.common.admin.forbidden : t.learningCenter.common.loadError}
        onRetry={denied ? undefined : access.reload}
        retryLabel={t.learningCenter.common.retry}
        action={<Button asChild variant="outline"><Link href="/dashboard">{t.attendance.learningCenter}</Link></Button>}
      />
    </main>
  );

  return (
    <div className="w-full flex-1 bg-background text-foreground">
      <AdminTopHeader
        navItems={navItems}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setOpenPath((path) => (path === pathname ? null : pathname))}
      />
      <AdminSubNav
        navItems={navItems}
        mobileMenuOpen={mobileMenuOpen}
        onCloseMobileMenu={() => setOpenPath(null)}
      />
      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8"
      >
        {children}
      </main>
    </div>
  );
}
