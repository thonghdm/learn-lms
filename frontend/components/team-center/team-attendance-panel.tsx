"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AttendanceSessionCard } from "@/components/attendance/attendance-session-card";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useAdminResource } from "@/hooks/useAdminResource";
import { changeAttendanceState } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";
import { TeamState } from "./team-shared";
import { AttendanceQrModal } from "./attendance-qr-modal";
import { AttendanceSignatureModal } from "./attendance-signature-modal";
import { AttendanceRosterModal } from "./attendance-roster-modal";
import { AttendanceCourseBrowser } from "./attendance-course-browser";

export function TeamAttendancePanel({
  standalone = false,
}: {
  standalone?: boolean;
}) {
  const { t } = useLocale();
  const d = t.attendance;
  const courseId = useSearchParams().get("attendanceCourse");
  const Title = standalone ? "h1" : "h2";
  const resource = useAdminResource<OfflineSession[]>(
    "/team-center/attendance/sessions",
  );
  const [modal, setModal] = useState<{
    id: string;
    kind: "qr" | "signature" | "roster";
  } | null>(null);
  const reload = resource.reload;
  useEffect(() => {
    const timer = setInterval(reload, 30000);
    return () => clearInterval(timer);
  }, [reload]);
  const [closing, setClosing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const selected = resource.data?.find((s) => s.id === modal?.id);

  const act = async (
    id: string,
    action: "start-checkin" | "start-checkout" | "close",
  ) => {
    setBusy(true);
    try {
      await changeAttendanceState(id, action);
      resource.reload();
    } catch (error) {
      toast.error(d.error);
      throw error;
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Title
            className={
              standalone
                ? "text-2xl font-semibold tracking-tight"
                : "text-lg font-semibold tracking-tight"
            }
          >
            {d.title}
          </Title>
          {!standalone ? (
            <p className="mt-1 text-sm text-muted-foreground">{d.subtitle}</p>
          ) : null}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={resource.loading}
          onClick={resource.reload}
        >
          <RefreshCw
            aria-hidden="true"
            className={`size-4 ${resource.loading ? "animate-spin" : ""}`}
          />
          {t.teamCenter.refresh}
        </Button>
      </header>
      <TeamState
        {...resource}
        loading={resource.loading && !resource.data}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        <AttendanceCourseBrowser
          sessions={resource.data ?? []}
          courseId={courseId}
          renderSession={(session, compact) => (
            <AttendanceSessionCard
              key={session.id}
              session={session}
              busy={busy}
              compact={compact}
              onOpen={(kind) => setModal({ id: session.id, kind })}
              onAction={(action) => {
                if (action === "close") {
                  setClosing(session.id);
                  return;
                }
                void act(session.id, action).catch(() => {});
              }}
            />
          )}
        />
      </TeamState>
      {selected && modal?.kind === "qr" ? (
        <AttendanceQrModal session={selected} onClose={() => setModal(null)} />
      ) : null}
      {selected && modal?.kind === "signature" ? (
        <AttendanceSignatureModal
          session={selected}
          onClose={() => setModal(null)}
          onSaved={() => {
            setModal(null);
            resource.reload();
          }}
        />
      ) : null}
      {selected && modal?.kind === "roster" ? (
        <AttendanceRosterModal
          session={selected}
          onClose={() => setModal(null)}
          onUpdated={resource.reload}
        />
      ) : null}
      <ConfirmActionDialog
        open={closing !== null}
        onOpenChange={(open) => {
          if (!open) setClosing(null);
        }}
        title={d.close}
        description={d.closeConfirm}
        confirmLabel={d.close}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (closing) await act(closing, "close");
        }}
      />
    </section>
  );
}
