"use client";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { ButtonLoading, InlineLoading } from "@/components/ui/loading";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { formatSessionDateTime } from "@/lib/attendance";
import { toast } from "sonner";
import { TeamState } from "@/components/team-center/team-shared";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { OfflineSession } from "@/types/attendance";
import type { CourseAssessmentLinkItem, CourseHomeworkSummaryItem } from "@/types";

function AssessmentLinks({ links }: { links: CourseAssessmentLinkItem[] }) {
  if (!links.length) return null;
  return (
    <ul className="space-y-2">
      {links.map((link) => (
        <li key={link.id}>
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/assessments/${link.assessmentId}`}>
              {link.assessment.title}
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}

export function LearnerOfflineSessions({
  courseId,
  assessmentLinks = [],
  homework = [],
}: {
  courseId: string;
  assessmentLinks?: CourseAssessmentLinkItem[];
  homework?: CourseHomeworkSummaryItem[];
}) {
  const { status } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const resource = useAdminResource<OfflineSession[]>(
    status === "authenticated"
      ? `/learner/courses/${encodeURIComponent(courseId)}/sessions`
      : null,
    { keepPreviousData: true },
  );
  const { isBusy, runKeyed } = useKeyedBusy();
  if (status !== "authenticated") return null;
  return (
    <section className="space-y-4" aria-busy={resource.loading}>
      <h2 className="text-xl font-semibold">{d.title}</h2>
      <InlineLoading active={resource.isRefreshing} />
      <TeamState
        {...resource}
        loading={resource.isInitialLoading}
        empty={!resource.loading && resource.data?.length === 0 && !assessmentLinks.some(
          (link) => link.placement === "PRE_COURSE" || link.placement === "POST_COURSE",
        )}
        retry={resource.reload}
      >
        {resource.data && assessmentLinks.some((link) => link.placement === "PRE_COURSE") ? (
          <section className="space-y-2">
            <h3 className="font-medium">{t.assessments.placements.PRE_COURSE}</h3>
            <AssessmentLinks links={assessmentLinks.filter((link) => link.placement === "PRE_COURSE")} />
          </section>
        ) : null}
        {resource.data?.map((s) => (
          <article
            key={s.id}
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <h3 className="font-medium">{s.title}</h3>
            <p className="text-sm">
              {s.location ? `${s.location} · ` : null}
              {formatSessionDateTime(s.startsAt, intlTag, s.course?.timezone)} –{" "}
              {formatSessionDateTime(s.endsAt, intlTag, s.course?.timezone)}
            </p>
            <p className="text-sm text-muted-foreground">
              {d.remaining}: {s.remainingSeats ?? d.unlimited} ·{" "}
              {d.status[s.status]}
              {s.myStatus ? ` · ${d.status[s.myStatus]}` : null}
            </p>
            {!s.expired &&
            ["SCHEDULED", "CHECK_IN_OPEN"].includes(s.status) &&
            (!s.myStatus ||
              s.myStatus === "CANCELLED" ||
              s.myStatus === "REGISTERED") ? (
              <ButtonLoading
                disabled={resource.isRefreshing || (s.myStatus !== "REGISTERED" && s.remainingSeats === 0)}
                loading={isBusy(s.id)}
                preserveWidth
                variant="outline"
                onClick={() => void runKeyed(s.id, async () => {
                  const url = `/learner/offline-sessions/${s.id}/register`;
                  try {
                    if (s.myStatus === "REGISTERED") await api.delete(url);
                    else await api.post(url);
                    resource.reload();
                  } catch (error) {
                    if (classifyApiError(error).isUncertainOutcome) {
                      toast.error(t.common.loading.ambiguousOutcome);
                      resource.reload();
                    } else {
                      toast.error(getLocalizedApiError(error, t));
                    }
                  }
                })}
              >
                {s.myStatus === "REGISTERED" ? d.cancelRegistration : d.register}
              </ButtonLoading>
            ) : null}
            <AssessmentLinks links={assessmentLinks.filter((link) => link.sessionId === s.id)} />
            {homework.filter((item) => item.sessionId === s.id).map((item) => (
              <Button asChild key={item.id} variant="outline" size="sm">
                <a href={`#homework-assignment-${item.id}`}>{item.title}</a>
              </Button>
            ))}
          </article>
        ))}
        {resource.data && assessmentLinks.some((link) => link.placement === "POST_COURSE") ? (
          <section className="space-y-2">
            <h3 className="font-medium">{t.assessments.placements.POST_COURSE}</h3>
            <AssessmentLinks links={assessmentLinks.filter((link) => link.placement === "POST_COURSE")} />
          </section>
        ) : null}
      </TeamState>
    </section>
  );
}
