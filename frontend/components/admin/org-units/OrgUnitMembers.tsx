"use client";
import { useSiteSettings } from "@/lib/site-settings-context";
import { ArrowRight, CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { SectionLoading } from "@/components/ui/loading";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  OrgUnit,
  OrgUnitMember,
  OrgUnitMembersResponse,
} from "@/types/admin-org-rbac";

function mbtiBadgeClass(mbtiType: string | null) {
  const prefix = mbtiType?.trim().charAt(0).toUpperCase();
  if (prefix === "I")
    return "border-info/30 bg-info-soft text-info";
  if (prefix === "E")
    return "border-warning/30 bg-warning-soft text-warning";
  return "border-border bg-muted/70 text-muted-foreground";
}

function formatUtcDate(value: string, intlTag: string) {
  return new Date(value).toLocaleDateString(intlTag, { timeZone: "UTC" });
}

export function OrgUnitMembers({
  unit,
  revision,
  onTransfer,
}: {
  unit: OrgUnit;
  revision: number;
  onTransfer: (member: OrgUnitMember, unit: OrgUnit) => void;
}) {
  const { t, intlTag } = useLocale();
  const { settings } = useSiteSettings();
  const d = t.orgUnits;
  const resource = useAdminResource<OrgUnitMembersResponse>(
    `/admin/org-units/${unit.id}/members?revision=${revision}`,
    { keepPreviousData: true },
  );
  const data = resource.data;

  if (resource.loading && !data) return <SectionLoading variant="list" />;
  if (resource.error)
    return (
      <div role="alert" className="flex items-center gap-3 py-2 text-sm">
        <span className="text-destructive">
          {enterpriseError(resource.error, t)}
        </span>
        <Button variant="outline" size="sm" onClick={resource.reload}>
          {t.common.admin.retry}
        </Button>
      </div>
    );

  if (!data) return null;

  return (
    <div className="space-y-2.5 border-s-2 border-primary/30 ps-3 sm:ps-4">
      {settings.mbtiEnabled && data.mbtiEnabled ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card/80 px-3.5 py-2 text-xs">
          <span className="me-1 font-semibold text-foreground">
            {d.mbtiDistribution}
          </span>
          <Badge
            variant="info"
            className="gap-1.5"
          >
            <span>{d.introvert}</span>
            <strong className="tabular-nums">
              {data.mbtiSummary.introvert}
            </strong>
          </Badge>
          <Badge
            variant="warning"
            className="gap-1.5"
          >
            <span>{d.extrovert}</span>
            <strong className="tabular-nums">
              {data.mbtiSummary.extrovert}
            </strong>
          </Badge>
          <Badge
            variant="outline"
            className="gap-1.5 border-border bg-muted/70 text-muted-foreground"
          >
            <span>{d.unassessed}</span>
            <strong className="tabular-nums">
              {data.mbtiSummary.unassessed}
            </strong>
          </Badge>
        </div>
      ) : null}

      {data.members.length ? (
        <div className="divide-y rounded-xl border bg-card">
          {data.members.map((member) => {
            const mbtiLabel = member.mbtiType?.trim() || d.unassessed;
            return (
              <div
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-surface-hover"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">
                      {userName(member)}
                    </span>
                    {settings.mbtiEnabled && data.mbtiEnabled ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          "font-medium",
                          mbtiBadgeClass(member.mbtiType),
                        )}
                      >
                        {mbtiLabel}
                      </Badge>
                    ) : null}
                    {member.activeTransfer?.endDate ? (
                      <Badge
                        variant="info"
                      >
                        <CalendarClock aria-hidden className="size-3" />
                        {d.temporaryUntil(
                          formatUtcDate(member.activeTransfer.endDate, intlTag),
                        )}
                      </Badge>
                    ) : null}
                    {member.scheduledTransfer ? (
                      <Badge
                        variant="outline"
                        className="border-accent-foreground/30 bg-accent text-accent-foreground"
                      >
                        <CalendarClock aria-hidden className="size-3" />
                        {d.scheduledFrom(
                          formatUtcDate(
                            member.scheduledTransfer.startDate,
                            intlTag,
                          ),
                        )}
                      </Badge>
                    ) : null}
                  </div>
                  {member.employeeCode || member.jobTitle ? (
                    <p className="text-xs text-muted-foreground">
                      {[member.employeeCode, member.jobTitle]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  ) : null}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="rounded-full bg-primary/10 px-3 text-primary hover:bg-primary/15"
                  onClick={() => onTransfer(member, unit)}
                >
                  <ArrowRight aria-hidden className="size-3.5" />
                  {d.transfer}
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed bg-card/50 px-4 py-3 text-sm text-muted-foreground">
          {d.noMembers}
        </p>
      )}
    </div>
  );
}
