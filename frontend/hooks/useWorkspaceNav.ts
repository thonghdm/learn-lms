"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useLocale } from "@/lib/i18n/use-locale";
import { useSiteSettings } from "@/lib/site-settings-context";
import { fetchTeamNavScope } from "@/lib/team-center";
import type { TeamScopeSummary } from "@/types/team-center";

export type WorkspaceNavItem = { name: string; path: string };

export function useWorkspaceNav(inAdminConsole = false) {
  const { t } = useLocale();
  const { settings } = useSiteSettings();
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const token = session?.accessToken;
  const [result, setResult] = useState<{
    userId: string;
    token: string;
    scope: TeamScopeSummary | null;
  } | null>(null);

  useEffect(() => {
    if (status !== "authenticated" || !userId || !token) return;
    let active = true;
    fetchTeamNavScope(userId, token).then(
      (scope) => {
        if (active) setResult({ userId, token, scope });
      },
      () => {
        if (active) setResult({ userId, token, scope: null });
      },
    );
    return () => {
      active = false;
    };
  }, [status, userId, token]);

  const navItems: WorkspaceNavItem[] = [];
  if (status !== "authenticated") return { navItems, status, scope: null };

  const scope = result && result.userId === userId && result.token === token
    ? result.scope
    : null;
  navItems.push({ name: t.attendance.learningCenter, path: "/dashboard" });
  if (settings.showLegacyOrganizationsNav) {
    navItems.push({ name: t.learningUi.organizations, path: "/organizations" });
  }
  if (scope?.hasAccess) {
    const attendanceOnly =
      scope.hasAttendanceAccess &&
      !scope.hasDashboardAccess &&
      !scope.hasCertificatesAccess;
    navItems.push({
      name: attendanceOnly ? t.attendance.navTitle : t.learningUi.teamCenter,
      path: "/team-center",
    });
  }
  if (inAdminConsole || scope?.canAccessConsole) {
    navItems.push({ name: t.attendance.admin, path: "/admin" });
  }
  return { navItems, status, scope };
}
