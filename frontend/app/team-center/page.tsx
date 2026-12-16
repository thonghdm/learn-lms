"use client";
import { PageLoading } from "@/components/ui/loading";
import type { TeamQuery } from "@/types/team-center";
import { usePolling } from "@/hooks/usePolling";
import { Suspense } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { MainNav } from "@/components/layout/main-nav";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { TeamCenterShell } from "@/components/team-center/team-center-shell";
import { TeamAttendancePanel } from "@/components/team-center/team-attendance-panel";
import { TeamDashboardPanel } from "@/components/team-center/team-dashboard-panel";
import { TeamCertificatesPanel } from "@/components/team-center/team-certificates-panel";
import { TeamState } from "@/components/team-center/team-shared";
import { useTeamResource } from "@/components/team-center/use-team-resource";
import { fetchTeamScope } from "@/lib/team-center";
import { useLocale } from "@/lib/i18n/use-locale";

const loadTeamScope = (token: string, _query: TeamQuery, signal: AbortSignal) =>
  fetchTeamScope(token, signal);

export default function TeamCenterPage() {
  const { data: session, status } = useSession();
  const token = status === "authenticated" ? session?.accessToken : undefined;
  return (
    <TeamCenterContent
      key={session?.user?.id ?? "guest"}
      token={token}
      status={status}
    />
  );
}

function TeamCenterContent({
  token,
  status,
}: {
  token?: string;
  status: ReturnType<typeof useSession>["status"];
}) {
  const { t } = useLocale();
  const d = t.teamCenter;
  const resource = useTeamResource(token, {}, loadTeamScope);
  usePolling(() => {
    if (!resource.loading) resource.reload();
  }, 30_000, { enabled: Boolean(token), refetchOnFocus: true });
  return (
    <div className="flex flex-1 flex-col bg-background text-foreground">
      <MainNav />
      <div id="main-content" className="flex-1">
        {status === "unauthenticated" ? (
          <main className="container-page py-10">
            <EmptyState
              title={d.signIn}
              description={d.signInHint}
              action={
                <Button asChild>
                  <Link href="/auth/signin?callbackUrl=%2Fteam-center">
                    {d.signIn}
                  </Link>
                </Button>
              }
            />
          </main>
        ) : resource.data?.hasAccess && token ? (
          <Suspense fallback={<PageLoading variant="dashboard" />}>
            <TeamCenterShell
              key={JSON.stringify([
                [...(resource.data.managedUnitIds ?? [])].sort(),
                resource.data.hasDashboardAccess,
                resource.data.hasCertificatesAccess,
                resource.data.hasAttendanceAccess,
              ])}
              scope={resource.data}
              dashboard={
                <TeamDashboardPanel
                  token={token}
                  scopeTotalEmployees={resource.data.totalEmployees}
                />
              }
              attendance={
                <TeamAttendancePanel
                  standalone={
                    !resource.data.hasDashboardAccess &&
                    !resource.data.hasCertificatesAccess
                  }
                />
              }
              certificates={
                <TeamCertificatesPanel
                  token={token}
                  scopeTotalEmployees={resource.data.totalEmployees}
                />
              }
            />
          </Suspense>
        ) : (
          <main className="container-page py-10">
            <TeamState
              loading={status === "loading" || resource.loading}
              error={
                resource.error ??
                (status === "authenticated" && !token
                  ? new Error(t.common.admin.unauthorized)
                  : null)
              }
              errorMessage={
                status === "authenticated" && !token
                  ? t.common.admin.unauthorized
                  : undefined
              }
              retry={token ? resource.reload : undefined}
            >
              {resource.data && !resource.data.hasAccess ? (
                <EmptyState
                  title={d.forbidden}
                  description={d.forbiddenHint}
                  action={
                    <Button asChild>
                      <Link href="/dashboard">{d.back}</Link>
                    </Button>
                  }
                />
              ) : null}
            </TeamState>
          </main>
        )}
      </div>
    </div>
  );
}
