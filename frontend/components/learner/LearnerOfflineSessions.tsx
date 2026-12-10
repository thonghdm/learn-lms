"use client";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { TeamState } from "@/components/team-center/team-shared";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { OfflineSession } from "@/types/attendance";

export function LearnerOfflineSessions({ courseId }: { courseId: string }) {
  const { status } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const resource = useAdminResource<OfflineSession[]>(
    status === "authenticated"
      ? `/learner/courses/${encodeURIComponent(courseId)}/sessions`
      : null,
  );
  const { busy, run } = useBuilderMutation();
  if (status !== "authenticated") return null;
  return (
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">{d.title}</h2>
      <TeamState
        {...resource}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        {resource.data?.map((s) => (
          <article
            key={s.id}
            className="space-y-3 rounded-xl border bg-card p-4"
          >
            <h3 className="font-medium">{s.title}</h3>
            <p className="text-sm">
              {s.location} ·{" "}
              {new Intl.DateTimeFormat(intlTag, {
                dateStyle: "short",
                timeStyle: "short",
              }).format(new Date(s.startsAt))}
            </p>
            <p className="text-sm text-muted-foreground">
              {d.remaining}: {s.remainingSeats ?? d.unlimited} ·{" "}
              {d.status[s.status]}
              {s.myStatus ? ` · ${d.status[s.myStatus]}` : null}
            </p>
            {["SCHEDULED", "CHECK_IN_OPEN"].includes(s.status) &&
            (!s.myStatus ||
              s.myStatus === "CANCELLED" ||
              s.myStatus === "REGISTERED") ? (
              <Button
                disabled={
                  busy ||
                  (s.myStatus !== "REGISTERED" && s.remainingSeats === 0)
                }
                variant="outline"
                onClick={async () => {
                  const url = `/learner/offline-sessions/${s.id}/register`;
                  if (
                    await run(() =>
                      s.myStatus === "REGISTERED"
                        ? api.delete(url)
                        : api.post(url),
                    )
                  )
                    resource.reload();
                }}
              >
                {s.myStatus === "REGISTERED"
                  ? d.cancelRegistration
                  : d.register}
              </Button>
            ) : null}
          </article>
        ))}
      </TeamState>
    </section>
  );
}
