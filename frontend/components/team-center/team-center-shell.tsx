"use client";

import { useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TeamTabsList } from "./team-shared";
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
  const params = useSearchParams();
  const [selectedTab, setSelectedTab] = useState<string>();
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
      label: (
        <>
          {d.certificates}
          {pendingCount > 0 && (
            <Badge variant="secondary">{pendingCount}</Badge>
          )}
        </>
      ),
      content: certificates,
      allowed: scope.hasCertificatesAccess,
    },
  ].filter((tab) => tab.allowed);
  if (tabs.length === 1 && tabs[0].id === "attendance") {
    return <main className="container-page py-5 sm:py-6">{attendance}</main>;
  }

  const value =
    scope.hasAttendanceAccess &&
    (params.has("attendanceCourse") || params.get("tab") === "attendance")
      ? "attendance"
      : (selectedTab ?? tabs[0]?.id ?? "");
  return (
    <main className="container-page space-y-6 py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{d.title}</h1>
        <p className="text-sm text-muted-foreground">
          {d.scopeSummary(scope.totalEmployees, scope.totalUnits)}
        </p>
      </header>
      <Tabs
        value={value}
        onValueChange={(tab) => {
          setSelectedTab(tab);
          if (
            tab !== "attendance" &&
            (params.has("attendanceCourse") ||
              params.get("tab") === "attendance")
          ) {
            const url = new URL(window.location.href);
            url.searchParams.delete("attendanceCourse");
            url.searchParams.delete("tab");
            window.history.replaceState(null, "", url);
          }
        }}
        className="gap-6"
      >
        <TeamTabsList label={d.title} tabs={tabs} value={value} />
        {tabs.map((tab) => (
          <TabsContent key={tab.id} value={tab.id}>
            {tab.content}
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}
