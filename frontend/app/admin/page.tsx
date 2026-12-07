"use client";
import { useState } from "react";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { ResourceTelemetryCards } from "@/components/admin/overview/ResourceTelemetryCards";
import { LearningReportsPanel } from "@/components/admin/overview/LearningReportsPanel";
import { OrgAndActivitySection } from "@/components/admin/overview/OrgAndActivitySection";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OverviewSummary } from "@/types/admin-overview-logs";
export default function AdminDashboard() {
  const { t } = useLocale();
  const [days, setDays] = useState(7);
  const resource = useAdminResource<OverviewSummary>(
    "/admin/overview/summary?days=" + days,
  );
  return (
    <div className="space-y-6">
      <AdminPageHeader title={t.overviewLogs.title} />
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        retry={resource.reload}
      >
        {resource.data && (
          <>
            <ResourceTelemetryCards
              data={resource.data}
              days={days}
              onDays={setDays}
            />
            <LearningReportsPanel data={resource.data} />
            <OrgAndActivitySection data={resource.data} />
          </>
        )}
      </EnterpriseState>
    </div>
  );
}
