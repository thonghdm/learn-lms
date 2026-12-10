"use client";
import { useEffect, useState } from "react";
import qrcode from "qrcode-generator";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { attendancePath } from "@/lib/attendance";
import type { AttendanceQr, OfflineSession } from "@/types/attendance";
import { AttendanceDialog } from "./attendance-dialog";
import { TeamState } from "./team-shared";

export function AttendanceQrModal({
  session,
  basePath = attendancePath(session.id),
  onClose,
}: {
  session: OfflineSession;
  basePath?: string;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const d = t.attendance;
  const resource = useAdminResource<AttendanceQr>(`${basePath}/qr`);
  const [now, setNow] = useState<number | null>(null);
  const reload = resource.reload;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = setInterval(reload, 45000);
    return () => clearInterval(timer);
  }, [reload]);
  const qr = resource.data ? qrcode(0, "M") : null;
  if (qr && resource.data) {
    qr.addData(resource.data.scanUrl);
    qr.make();
  }
  const seconds =
    resource.data && now
      ? Math.max(
          0,
          Math.ceil((+new Date(resource.data.expiresAt) - now) / 1000),
        )
      : null;
  return (
    <AttendanceDialog
      title={d.showQr}
      description={session.title}
      onClose={onClose}
    >
      <TeamState {...resource} retry={reload}>
        {qr && resource.data ? (
          <div className="space-y-4 text-center">
            <p>{resource.data.phase === "IN" ? d.submitIn : d.submitOut}</p>
            <div className="mx-auto max-w-sm rounded-lg bg-white p-4">
              {/* A locally generated QR data URL must retain its exact pixels. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qr.createDataURL(6, 4)}
                alt={d.showQr}
                className="mx-auto w-full"
              />
            </div>
            <p className="text-sm text-muted-foreground">{d.qrHint}</p>
            <p className="tabular-nums">
              {d.expires}: {seconds ?? t.teamCenter.unknown}
            </p>
          </div>
        ) : null}
      </TeamState>
    </AttendanceDialog>
  );
}
