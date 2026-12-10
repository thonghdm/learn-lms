"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useAdminResource } from "@/hooks/useAdminResource";
import { changeAttendanceState, formatSessionDateTime } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";
import { TeamState } from "./team-shared";
import { AttendanceQrModal } from "./attendance-qr-modal";
import { AttendanceSignatureModal } from "./attendance-signature-modal";
import { AttendanceRosterModal } from "./attendance-roster-modal";

export function TeamAttendancePanel() {
  const { t, intlTag } = useLocale();
  const d = t.attendance;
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
  const date = (value: string, timezone = "UTC") =>
    formatSessionDateTime(value, intlTag, timezone);
  return (
    <section className="space-y-5">
      <header className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{d.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{d.subtitle}</p>
        </div>
        <Button
          variant="outline"
          disabled={resource.loading}
          onClick={resource.reload}
        >
          {t.teamCenter.refresh}
        </Button>
      </header>
      <TeamState
        {...resource}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        <div className="grid gap-4">
          {resource.data?.map((s) => (
            <article
              key={s.id}
              className="space-y-4 rounded-xl border bg-card p-5"
            >
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">
                  {t.courseBuilder.delivery.OFFLINE}
                </Badge>
                <Badge
                  variant={
                    ["CHECK_IN_OPEN", "CHECK_OUT_OPEN"].includes(s.status)
                      ? "success"
                      : "secondary"
                  }
                >
                  {d.status[s.status]}
                </Badge>
                {s.expired && ["CHECK_IN_OPEN", "CHECK_OUT_OPEN"].includes(s.status) ? (
                  <Badge variant="warning">{d.expired}</Badge>
                ) : null}
                {s.requireLearnerSignature ? (
                  <Badge variant="outline">{d.requireSignature}</Badge>
                ) : null}
              </div>
              <div>
                <p className="text-sm text-muted-foreground">
                  {s.course?.title}
                </p>
                <h3 className="text-lg font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm">
                  {date(s.startsAt, s.course?.timezone)} – {date(s.endsAt, s.course?.timezone)}
                </p>
                {s.location ? (
                  <p className="text-sm text-muted-foreground">{s.location}</p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>{s.proctor?.username}</span>
                <Badge variant={s.proctorSigned ? "success" : "warning"}>
                  {s.proctorSigned ? d.signed : d.notSigned}
                </Badge>
                <span>
                  {d.checkedIn}: {s.checkedInCount} · {d.checkedOut}:{" "}
                  {s.checkedOutCount}
                </span>
                <span>
                  {d.registered}: {s.registeredCount}/
                  {s.capacity ?? d.unlimited}
                </span>
                <span>
                  {d.remaining}: {s.remainingSeats ?? d.unlimited}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {s.status === "SCHEDULED" ? (
                  <Button
                    disabled={busy || !s.canStartCheckIn}
                    onClick={() =>
                      void act(s.id, "start-checkin").catch(() => {})
                    }
                  >
                    {d.start}
                  </Button>
                ) : null}
                {["CHECK_IN_OPEN", "CHECK_OUT_OPEN"].includes(s.status) && !s.expired ? (
                  <Button
                    variant="outline"
                    onClick={() => setModal({ id: s.id, kind: "qr" })}
                  >
                    {d.showQr}
                  </Button>
                ) : null}
                {s.status === "CHECK_IN_OPEN" && s.requireCheckOut ? (
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void act(s.id, "start-checkout").catch(() => {})
                    }
                  >
                    {d.checkout}
                  </Button>
                ) : null}
                {s.status === "CHECK_OUT_OPEN" ||
                (s.status === "CHECK_IN_OPEN" && !s.requireCheckOut) ? (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setClosing(s.id)}
                  >
                    {d.close}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  onClick={() => setModal({ id: s.id, kind: "roster" })}
                >
                  {d.roster}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setModal({ id: s.id, kind: "signature" })}
                >
                  {d.signature}
                </Button>
              </div>
              {s.expired && ["CHECK_IN_OPEN", "CHECK_OUT_OPEN"].includes(s.status) ? (
                <p className="text-sm text-muted-foreground">{d.expired}</p>
              ) : null}
              {s.status === "SCHEDULED" && !s.canStartCheckIn ? (
                <p className="text-sm text-muted-foreground">
                  {d.outsideHours}
                </p>
              ) : null}
            </article>
          ))}
        </div>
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
