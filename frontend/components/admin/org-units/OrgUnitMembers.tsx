"use client";
import { useSiteSettings } from "@/lib/site-settings-context";
import { ArrowRight, CalendarClock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useAdminResource } from "@/hooks/useAdminResource";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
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
    return "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
  if (prefix === "E")
    return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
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
  );
  const data = resource.data;

  if (resource.loading && !data)
    return (
      <div
        role="status"
        className="flex min-h-16 items-center gap-2 text-sm text-muted-foreground"
      >
        <Spinner />
        {t.common.admin.loading}
      </div>
    );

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
            variant="outline"
            className="gap-1.5 border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
          >
            <span>{d.introvert}</span>
            <strong className="tabular-nums">
              {data.mbtiSummary.introvert}
            </strong>
          </Badge>
          <Badge
            variant="outline"
            className="gap-1.5 border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300"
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
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30"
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
                        variant="outline"
                        className="border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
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
                        className="border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300"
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
