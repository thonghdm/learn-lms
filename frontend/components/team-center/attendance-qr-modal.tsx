"use client";
import { useEffect, useRef, useState } from "react";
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
  const serverTimeBase = useRef(0);
  const monotonicTimeBase = useRef(0);
  const expired = now !== null && now > new Date(session.endsAt).getTime();
  const reload = resource.reload;
  useEffect(() => {
    serverTimeBase.current = new Date(session.serverNow).getTime();
    monotonicTimeBase.current = performance.now();
    const update = () =>
      setNow(
        serverTimeBase.current +
          (performance.now() - monotonicTimeBase.current),
      );
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [session.serverNow]);
  useEffect(() => {
    if (expired) return;
    const timer = setInterval(reload, 45000);
    return () => clearInterval(timer);
  }, [expired, reload]);
  useEffect(() => {
    if (expired) reload();
  }, [expired, reload]);
  const qr = !expired && resource.data ? qrcode(0, "M") : null;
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
      description={expired ? d.expiredQr : session.title}
      onClose={onClose}
    >
      {expired ? (
        <p role="status" className="text-sm text-muted-foreground">
          {d.expiredQr}
        </p>
      ) : (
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
      )}
    </AttendanceDialog>
  );
}
