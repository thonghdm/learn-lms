"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SignatureCanvas } from "@/components/ui/signature-canvas";
import api from "@/lib/api";
import { attendancePath, saveProctorSignature } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession } from "@/types/attendance";
import { AttendanceDialog } from "./attendance-dialog";

export function AttendanceSignatureModal({
  session,
  basePath = attendancePath(session.id),
  onClose,
  onSaved,
  readOnly = false,
}: {
  session: OfflineSession;
  basePath?: string;
  onClose: () => void;
  onSaved: () => void;
  readOnly?: boolean;
}) {
  const { t } = useLocale();
  const d = t.attendance;
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!session.proctorSigned) return;
    let active = true;
    let objectUrl: string | undefined;
    api
      .get<Blob>(`${basePath}/proctor-signature`, {
        responseType: "blob",
      })
      .then((r) => {
        if (active) {
          objectUrl = URL.createObjectURL(r.data);
          setUrl(objectUrl);
        }
      })
      .catch(() => {
        if (active) toast.error(d.error);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [basePath, session.proctorSigned, d.error]);
  const save = async () => {
    if (!blob) {
      toast.error(d.emptySignature);
      return;
    }
    setBusy(true);
    try {
      await saveProctorSignature(session.id, blob, basePath);
      onSaved();
    } catch {
      toast.error(d.error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AttendanceDialog
      title={d.signature}
      description={session.title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {readOnly && !session.proctorSigned ? (
        <p className="text-sm text-muted-foreground">{d.notSigned}</p>
      ) : null}
      {url ? (
        <div className="rounded-lg border bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={d.signature}
            className="max-h-40 w-full object-contain"
          />
        </div>
      ) : null}
      {!readOnly && !["CLOSED", "CANCELLED"].includes(session.status) ? (
        <>
          <SignatureCanvas onChange={setBlob} disabled={busy} />
          <Button disabled={busy || !blob} onClick={() => void save()}>
            {d.save}
          </Button>
        </>
      ) : null}
    </AttendanceDialog>
  );
}
