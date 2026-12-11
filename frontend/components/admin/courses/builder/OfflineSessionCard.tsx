"use client";

import { FileText, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { AttendanceSessionCard } from "@/components/attendance/attendance-session-card";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";

export function OfflineSessionCard({
  session: s,
  busy,
  busyAction,
  permissions,
  reorderHandle,
  isDropTarget,
  onEdit,
  onAssign,
  onRemove,
  onModal,
  onAction,
}: {
  session: OfflineSession;
  busy: boolean;
  busyAction: "start-checkin" | "start-checkout" | "close" | null;
  permissions: { update: boolean; delete: boolean };
  reorderHandle: ReactNode;
  isDropTarget: boolean;
  onEdit: () => void;
  onAssign: () => void;
  onRemove: () => void;
  onModal: (kind: "qr" | "signature" | "roster" | "sheet") => void;
  onAction: (action: "start-checkin" | "start-checkout" | "close") => void;
}) {
  const { t } = useLocale();
  const d = t.attendance;

  return (
    <div className={isDropTarget ? "rounded-xl ring-2 ring-primary" : undefined}>
    <AttendanceSessionCard
      session={s}
      busy={busy}
      busyAction={busyAction}
      canUpdate={permissions.update}
      onAction={onAction}
      onOpen={onModal}
      managementActions={
        <>
          {reorderHandle}
          {permissions.update ? (
            <>
              <Button
                size="icon-sm"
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
                size="icon-sm"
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
        </>
      }
      details={
        <>
          {s.note ? (
            <p className="whitespace-pre-wrap break-words rounded-lg bg-muted/40 p-3 text-sm text-muted-foreground">
              {s.note}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>
              {d.present}:{" "}
              <strong className="tabular-nums">{s.presentCount}</strong>
            </span>
            <span>
              {d.absent}:{" "}
              <strong className="tabular-nums">{s.absentCount}</strong>
            </span>
          </div>
        </>
      }
      additionalActions={
        <>
          <Button size="sm" variant="outline" onClick={() => onModal("sheet")}>
            <FileText aria-hidden="true" className="size-4" />
            {t.offlineCourseAdmin.previewSheet}
          </Button>
          {permissions.update &&
          (s.status === "SCHEDULED" || s.status === "CHECK_IN_OPEN") ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onAssign}>
              {d.assign}
            </Button>
          ) : null}
        </>
      }
    />
    </div>
  );
}
