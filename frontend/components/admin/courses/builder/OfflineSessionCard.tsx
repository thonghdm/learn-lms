"use client";
import {
  CalendarDays,
  MapPin,
  UserRound,
  Pencil,
  Trash2,
  Users,
  QrCode,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatSessionDateTime } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";
export function OfflineSessionCard({
  session: s,
  busy,
  permissions,
  onEdit,
  onAssign,
  onRemove,
  onModal,
  onAction,
}: {
  session: OfflineSession;
  busy: boolean;
  permissions: { update: boolean; delete: boolean };
  onEdit: () => void;
  onAssign: () => void;
  onRemove: () => void;
  onModal: (kind: "qr" | "signature" | "roster" | "sheet") => void;
  onAction: (action: "start-checkin" | "start-checkout" | "close") => void;
}) {
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const date = (value: string, timezone = "UTC") =>
    formatSessionDateTime(value, intlTag, timezone, "medium");
  const open = s.status === "CHECK_IN_OPEN" || s.status === "CHECK_OUT_OPEN";
  return (
    <article className="overflow-hidden rounded-xl border bg-card shadow-xs">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap gap-2">
              <Badge variant={open ? "success" : "secondary"}>
                {d.status[s.status]}
              </Badge>
              {s.expired && open ? (
                <Badge variant="warning">{d.expired}</Badge>
              ) : null}
              {s.requireLearnerSignature ? (
                <Badge variant="outline">{d.requireSignature}</Badge>
              ) : null}
              {s.requireCheckOut ? (
                <Badge variant="outline">{d.requireCheckout}</Badge>
              ) : null}
            </div>
            <h3 className="break-words text-lg font-semibold tracking-tight">
              {s.title}
            </h3>
          </div>
          <div className="flex shrink-0 gap-1">
            {permissions.update ? (
              <>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busy || s.status !== "SCHEDULED"}
                  aria-label={`${d.edit}: ${s.title}`}
                  onClick={onEdit}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                </Button>
              </>
            ) : null}
            {permissions.delete ? (
              <>
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={busy || s.status === "CANCELLED"}
                  aria-label={`${d.remove}: ${s.title}`}
                  onClick={onRemove}
                >
                  <Trash2
                    aria-hidden="true"
                    className="size-4 text-destructive"
                  />
                </Button>
              </>
            ) : null}
          </div>
        </div>
        <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <p className="flex items-start gap-2 sm:col-span-2">
            <CalendarDays
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0"
            />
            <span>
              {date(s.startsAt, s.course?.timezone)} – {date(s.endsAt, s.course?.timezone)}
            </span>
          </p>
          {s.location ? (
            <p className="flex items-start gap-2">
              <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="break-words">{s.location}</span>
            </p>
          ) : null}
          <p className="flex items-start gap-2">
            <UserRound aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {d.proctor}:{" "}
              {[s.proctor?.firstName, s.proctor?.lastName]
                .filter(Boolean)
                .join(" ") ||
                s.proctor?.username ||
                t.teamCenter.unknown}
            </span>
          </p>
        </div>
        {s.note ? (
          <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
            {s.note}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <span>
            {d.registered}:{" "}
            <strong className="tabular-nums">
              {s.registeredCount}/{s.capacity ?? d.unlimited}
            </strong>
          </span>
          <span>
            {d.remaining}:{" "}
            <strong className="tabular-nums">
              {s.remainingSeats ?? d.unlimited}
            </strong>
          </span>
          <span>
            {d.present}:{" "}
            <strong className="tabular-nums">{s.presentCount}</strong>
          </span>
          <span>
            {d.absent}:{" "}
            <strong className="tabular-nums">{s.absentCount}</strong>
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t bg-muted/10 p-4 sm:px-5">
        {permissions.update && s.status === "SCHEDULED" ? (
          <Button
            disabled={busy || !s.canStartCheckIn}
            onClick={() => onAction("start-checkin")}
          >
            {d.start}
          </Button>
        ) : null}
        {permissions.update && open && !s.expired ? (
          <Button onClick={() => onModal("qr")}>
            <QrCode aria-hidden="true" className="size-4" />
            {d.showQr}
          </Button>
        ) : null}
        {s.expired && open ? (
          <p className="w-full text-sm text-muted-foreground">{d.expired}</p>
        ) : null}
        {permissions.update &&
        s.status === "CHECK_IN_OPEN" &&
        s.requireCheckOut ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onAction("start-checkout")}
          >
            {d.checkout}
          </Button>
        ) : null}
        {permissions.update &&
        (s.status === "CHECK_OUT_OPEN" ||
          (s.status === "CHECK_IN_OPEN" && !s.requireCheckOut)) ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onAction("close")}
          >
            {d.close}
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => onModal("roster")}>
          <Users aria-hidden="true" className="size-4" />
          {d.roster}
        </Button>
        <Button variant="outline" onClick={() => onModal("sheet")}>
          <FileText aria-hidden="true" className="size-4" />
          {t.offlineCourseAdmin.previewSheet}
        </Button>
        <Button variant="outline" onClick={() => onModal("signature")}>
          {s.proctorSigned ? d.signed : d.signature}
        </Button>
        {permissions.update &&
        (s.status === "SCHEDULED" || s.status === "CHECK_IN_OPEN") ? (
          <Button variant="ghost" disabled={busy} onClick={onAssign}>
            {d.assign}
          </Button>
        ) : null}
        {s.status === "SCHEDULED" && !s.canStartCheckIn ? (
          <p className="w-full pt-1 text-xs text-muted-foreground">
            {d.outsideHours}
          </p>
        ) : null}
      </div>
    </article>
  );
}
