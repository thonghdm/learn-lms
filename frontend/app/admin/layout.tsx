"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { AdminTopHeader } from "@/components/admin/AdminTopHeader";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useLocale } from "@/lib/i18n/use-locale";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useWorkspaceNav } from "@/hooks/useWorkspaceNav";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const enterpriseModule = pathname.match(
    /^\/admin\/(users|org-units|roles|tags|media|courses|programs|assessments|settings|notification-settings|certificates|announcements|audit-logs|email-logs)(?:\/|$)/,
  )?.[1];
  const probeUrl =
    user && user.role !== "admin" && (enterpriseModule || pathname === "/admin")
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
    user?.role === "admin" ||
    Boolean(probeUrl && access.data && !access.error && !access.loading);
  const { navItems } = useWorkspaceNav(allowed);
  const checkingAccess = isLoading || Boolean(probeUrl && access.loading);

  useEffect(() => {
    if (!checkingAccess && !allowed) {
      router.push("/auth/signin");
    }
  }, [allowed, checkingAccess, router]);

  useEffect(() => {
    document.body.classList.add("admin-console-theme");
    return () => {
      document.body.classList.remove("admin-console-theme");
    };
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  if (checkingAccess) {
    return (
      <LoadingRegion
        label={t.common.loadingAdmin}
        className="admin-console-theme min-h-screen bg-background"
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

  if (!user || !allowed) {
    return null;
  }

  return (
    <div className="admin-console-theme min-h-screen w-full bg-background text-foreground">
      <AdminTopHeader
        navItems={navItems}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((open) => !open)}
      />
      <AdminSubNav
        navItems={navItems}
        mobileMenuOpen={mobileMenuOpen}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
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
