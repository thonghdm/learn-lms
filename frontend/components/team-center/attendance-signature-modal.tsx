"use client";
import { useEffect, useState } from "react";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { useBlobUrl } from "@/hooks/useBlobUrl";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { ProgressLoading, SectionLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { ButtonLoading } from "@/components/ui/button";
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
  const preview = useBlobUrl();
  const loadPreview = preview.load;
  const clearPreview = preview.clear;
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const save = useSafeMutation(async () => {
    if (!blob) throw new Error(d.emptySignature);
    setUploadProgress(null);
    await saveProctorSignature(session.id, blob, basePath, setUploadProgress);
    onSaved();
  });
  const busy = save.pending;
  useEffect(() => {
    if (!session.proctorSigned) {
      clearPreview();
      return;
    }
    void loadPreview(
      async (signal) =>
        (
          await api.get<Blob>(`${basePath}/proctor-signature`, {
            responseType: "blob",
            signal,
          })
        ).data,
    );
  }, [basePath, session.proctorSigned, loadPreview, clearPreview]);
  return (
    <AttendanceDialog
      title={d.signature}
      description={session.title}
      onClose={() => {
        if (!busy) onClose();
      }}
      busy={busy}
    >
      {readOnly && !session.proctorSigned ? (
        <p className="text-sm text-muted-foreground">{d.notSigned}</p>
      ) : null}
      {preview.loading ? (
        <SectionLoading variant="media" label={t.common.loading.section} />
      ) : null}
      {preview.error ? (
        <ErrorState
          message={getLocalizedApiError(preview.error, t, {
            fallback: d.error,
          })}
          onRetry={() =>
            void preview.load(
              async (signal) =>
                (
                  await api.get<Blob>(`${basePath}/proctor-signature`, {
                    responseType: "blob",
                    signal,
                  })
                ).data,
            )
          }
        />
      ) : null}
      {preview.url ? (
        <div className="rounded-lg border bg-white p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview.url}
            alt={d.signature}
            className="max-h-40 w-full object-contain"
          />
        </div>
      ) : null}
      {!readOnly && !["CLOSED", "CANCELLED"].includes(session.status) ? (
        <>
          <SignatureCanvas
            onChange={(next) => {
              setBlob(next);
              if (save.error) save.reset();
            }}
            disabled={busy}
          />
          <ButtonLoading
            loading={busy}
            loadingText={t.common.loading.uploading}
            disabled={!blob}
            onClick={() => void save.run().catch(() => undefined)}
          >
            {d.save}
          </ButtonLoading>
          {busy ? (
            <ProgressLoading
              value={uploadProgress}
              indeterminate={uploadProgress === null}
              label={t.common.loading.uploading}
            />
          ) : null}
          {save.error && classifyApiError(save.error).kind !== "canceled" ? (
            <ErrorState
              message={getLocalizedApiError(save.error, t, {
                fallback: d.error,
                isCriticalNonIdempotent: true,
              })}
            />
          ) : null}
        </>
      ) : null}
    </AttendanceDialog>
  );
}
