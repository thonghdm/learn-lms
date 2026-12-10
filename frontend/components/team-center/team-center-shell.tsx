"use client";

import type { ReactNode } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useLocale } from "@/lib/i18n/use-locale";
import type { TeamScopeSummary } from "@/types/team-center";

export function TeamCenterShell({
  scope,
  dashboard,
  attendance,
  certificates,
  pendingCount = 0,
}: {
  scope: TeamScopeSummary;
  dashboard: ReactNode;
  attendance: ReactNode;
  certificates: ReactNode;
  pendingCount?: number;
}) {
  const { t } = useLocale();
  const d = t.teamCenter;
  const tabs = [
    {
      id: "dashboard",
      label: d.dashboard,
      content: dashboard,
      allowed: scope.hasDashboardAccess,
    },
    {
      id: "attendance",
      label: t.attendance.title,
      content: attendance,
      allowed: scope.hasAttendanceAccess,
    },
    {
      id: "certificates",
      label: d.certificates,
      content: certificates,
      allowed: scope.hasCertificatesAccess,
    },
  ].filter((tab) => tab.allowed);
  return (
    <main className="container-page space-y-6 py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{d.title}</h1>
        <p className="text-sm text-muted-foreground">
          {d.scopeSummary(scope.totalEmployees, scope.totalUnits)}
        </p>
      </header>
      <Tabs defaultValue={tabs[0]?.id} className="gap-6">
        <TabsList
          className="h-auto w-full flex-wrap justify-start sm:w-fit"
          aria-label={d.title}
        >
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id} className="min-h-10">
              {tab.label}
              {tab.id === "certificates" && pendingCount > 0 ? (
                <Badge variant="secondary">{pendingCount}</Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((tab) => (
          <TabsContent key={tab.id} value={tab.id}>
            {tab.content}
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}
