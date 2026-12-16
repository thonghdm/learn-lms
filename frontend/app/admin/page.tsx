"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import {
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { Button } from "@/components/ui/button";
import { LearningReportsPanel } from "@/components/admin/overview/LearningReportsPanel";
import { OrgAndActivitySection } from "@/components/admin/overview/OrgAndActivitySection";
import { ResourceTelemetryCards } from "@/components/admin/overview/ResourceTelemetryCards";
import { TrainingKpiCards } from "@/components/admin/overview/TrainingKpiCards";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OverviewSummary } from "@/types/admin-overview-logs";

export default function AdminDashboard() {
  const { t } = useLocale();
  const d = t.overviewLogs;
  const [days, setDays] = useState(7);
  const resource = useAdminResource<OverviewSummary>(
    `/admin/overview/summary?days=${days}`,
    { keepPreviousData: true },
  );
  const data = resource.data;

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={d.title}
        description={
          data
            ? d.headline(
                data.orgHeadline.totalUsers,
                data.orgHeadline.totalOrgUnits,
                data.orgHeadline.totalRoles,
              )
            : undefined
        }
        action={
          <div className="flex items-center gap-2">
            <EnterpriseSelect
              aria-label={d.period}
              value={String(days)}
              onValueChange={(value) => setDays(Number(value))}
              options={[7, 30, 90].map((value) => ({
                value: String(value),
                label: d.days(value),
              }))}
            />
            <Button
              aria-label={resource.loading ? d.refreshing : d.refresh}
              aria-busy={resource.loading}
              disabled={resource.loading}
              onClick={resource.reloadFresh}
              size="sm"
              variant="outline"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-4 ${resource.loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">
                {resource.loading ? d.refreshing : d.refresh}
              </span>
            </Button>
          </div>
        }
      />
      <EnterpriseState
        skeletonVariant="cards"
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        error={resource.error}
        retry={resource.reload}
      >
        {data ? (
          <div className="space-y-6">
            <TrainingKpiCards data={data} />
            <OrgAndActivitySection data={data} />
            <LearningReportsPanel data={data} />
            {data.capabilities?.viewOperationalTelemetry ? (
              <ResourceTelemetryCards data={data} />
            ) : null}
          </div>
        ) : null}
      </EnterpriseState>
    </div>
  );
}
