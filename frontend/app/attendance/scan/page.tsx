"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { SignatureCanvas } from "@/components/ui/signature-canvas";
import { EmptyState } from "@/components/ui/empty-state";
import { MainNav } from "@/components/layout/main-nav";
import { useAdminResource } from "@/hooks/useAdminResource";
import { ButtonLoading, PageLoading, ProgressLoading, SectionLoading } from "@/components/ui/loading";
import { ErrorState } from "@/components/ui/error-state";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import api from "@/lib/api";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import {
  formatSessionDateTime,
  resolveAttendance,
  submitAttendance,
} from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AttendanceResolve,
  AttendanceStatus,
  OfflineSession,
} from "@/types/attendance";

function AttendanceScan() {
  const token = useSearchParams().get("token") ?? "";
  return <AttendanceScanContent key={token} token={token} />;
}
function AttendanceScanContent({ token }: { token: string }) {
  const router = useRouter();
  const { status } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const resource = useAdminResource<AttendanceResolve>(
    status === "authenticated" && token
      ? `/learner/attendance/resolve?${new URLSearchParams({ token })}`
      : null,
  );
  const [signature, setSignature] = useState<Blob | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [reconciledStatus, setReconciledStatus] =
    useState<AttendanceStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const record = resource.data;
  const effectiveStatus = reconciledStatus ?? record?.status;
  const apiError = resource.error as {
    response?: { status?: number; data?: { message?: string | string[] } };
  } | null;
  const badToken = apiError?.response?.status === 400;
  const tokenMessage = apiError?.response?.data?.message;
  const expiredToken = badToken &&
    (Array.isArray(tokenMessage) ? tokenMessage.join(" ") : tokenMessage ?? "")
      .toLowerCase()
      .includes("expired");
  const completed =
    record &&
    effectiveStatus &&
    (record.phase === "IN"
      ? ["CHECKED_IN", "CHECKED_OUT"].includes(effectiveStatus)
      : effectiveStatus === "CHECKED_OUT");
  const reconcileOutcome = async () => {
    try {
      const fresh = await resolveAttendance(token);
      setReconciledStatus(fresh.status);
      return;
    } catch {
      const courseId = record?.session.courseId ?? record?.session.course?.id;
      const sessionId = record?.session.id;
      if (!courseId || !sessionId) return;
      try {
        const { data: sessions } = await api.get<OfflineSession[]>(
          `/learner/courses/${encodeURIComponent(courseId)}/sessions`,
        );
        const match = sessions.find((s) => s.id === sessionId);
        if (match?.myStatus) {
          setReconciledStatus(match.myStatus);
        }
      } catch {}
    }
  };
  const { run: submit, pending: busy } = useSafeMutation(async () => {
    setError(null);
    setUploadProgress(null);
    try {
      await submitAttendance(token, signature, setUploadProgress);
      setDone(token);
    } catch (err) {
      if (classifyApiError(err).isUncertainOutcome) {
        setError(t.common.loading.ambiguousOutcome);
        await reconcileOutcome();
        return;
      }
      setError(getLocalizedApiError(err, t));
    }
  });
  const callback = `/attendance/scan?${new URLSearchParams({ token })}`;
  useEffect(() => {
    if (status === "unauthenticated")
      router.replace(
        `/auth/signin?${new URLSearchParams({ callbackUrl: callback })}`,
      );
  }, [status, callback, router]);
  return (
    <>
      <MainNav />
      <main
        id="main-content"
        className="container-page max-w-2xl space-y-5 py-8"
      >
        <h1 className="text-2xl font-semibold">{d.scanTitle}</h1>
        {status === "unauthenticated" ? (
          <EmptyState
            title={t.teamCenter.signIn}
            description={t.teamCenter.signInHint}
            action={
              <Button asChild>
                <Link
                  href={`/auth/signin?${new URLSearchParams({ callbackUrl: callback })}`}
                >
                  {t.teamCenter.signIn}
                </Link>
              </Button>
            }
          />
        ) : !token ? (
          <EmptyState title={d.scanMissingTitle} description={d.scanMissingHint} />
        ) : badToken ? (
          <EmptyState
            title={expiredToken ? d.scanExpiredTitle : d.scanInvalidTitle}
            description={expiredToken ? d.scanExpiredHint : d.scanInvalidHint}
          />
        ) : status === "loading" || resource.loading ? (
          <SectionLoading variant="form" count={2} />
        ) : resource.error ? (
          <ErrorState message={getLocalizedApiError(resource.error, t)} onRetry={resource.reload} />
        ) : done === token || completed ? (
          <EmptyState title={done === token ? d.success : d.alreadyRecorded} />
        ) : record ? (
          <section className="space-y-5 rounded-xl border bg-card p-5">
            <div>
              <p className="text-sm text-muted-foreground">
                {record.session.course?.title}
              </p>
              <h2 className="text-lg font-semibold">
                {record.session.title}
              </h2>
              <p>{record.session.location}</p>
              <p className="text-sm">
                {formatSessionDateTime(
                  record.session.startsAt,
                  intlTag,
                  record.session.course?.timezone ?? "UTC",
                )}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {d.selfReported}
              </p>
            </div>
            {record.requireLearnerSignature ? (
              <div className="space-y-2">
                <p>{d.drawSignature}</p>
                <SignatureCanvas
                  onChange={(value) => {
                    setSignature(value);
                    setError(null);
                  }}
                  disabled={busy}
                />
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            {busy && signature ? <ProgressLoading value={uploadProgress} label={t.common.loading.uploading} /> : null}
            <ButtonLoading
              loading={busy}
              loadingText={t.common.loading.submitting}
              disabled={record.requireLearnerSignature && !signature}
              onClick={() => void submit()}
            >
              {record.phase === "IN" ? d.submitIn : d.submitOut}
            </ButtonLoading>
          </section>
        ) : null}
      </main>
    </>
  );
}
export default function AttendanceScanPage() {
  return (
    <Suspense fallback={<PageLoading variant="detail" />}>
      <AttendanceScan />
    </Suspense>
  );
}
