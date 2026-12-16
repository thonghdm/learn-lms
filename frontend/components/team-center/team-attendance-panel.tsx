"use client";
import { useEffect, useRef, useState } from "react";
import { usePolling } from "@/hooks/usePolling";
import { useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ButtonLoading } from "@/components/ui/button";
import { AttendanceSessionCard } from "@/components/attendance/attendance-session-card";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import api from "@/lib/api";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { retainTeamSnapshot } from "./use-team-resource";
import { changeAttendanceState } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError, classifyApiError } from "@/lib/api-error";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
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
  const resource = useAsyncResource(
    async (signal) =>
      (
        await api.get<OfflineSession[]>("/team-center/attendance/sessions", {
          signal,
        })
      ).data,
    [],
    { preserveDataOnError: retainTeamSnapshot },
  );
  const [modal, setModal] = useState<{
    id: string;
    kind: "qr" | "signature" | "roster";
  } | null>(null);
  const reload = resource.reload;
  usePolling(
    () => {
      if (!resource.loading) reload();
    },
    30_000,
    { refetchOnFocus: true },
  );
  const lastBackgroundError = useRef<unknown>(null);
  useEffect(() => {
    if (
      !resource.backgroundError ||
      resource.backgroundError === lastBackgroundError.current
    )
      return;
    lastBackgroundError.current = resource.backgroundError;
    toast.error(
      getLocalizedApiError(resource.backgroundError, t, { fallback: d.error }),
    );
  }, [resource.backgroundError, t, d.error]);
  const [closing, setClosing] = useState<string | null>(null);
  const transitions = useKeyedBusy();
  const [activeActions, setActiveActions] = useState<
    Record<string, "start-checkin" | "start-checkout" | "close">
  >({});
  const selected = resource.data?.find((s) => s.id === modal?.id);
  const runTransition = async (
    id: string,
    action: "start-checkin" | "start-checkout" | "close",
    showErrorToast: boolean,
  ) => {
    await transitions.runKeyed(id, async () => {
      setActiveActions((previous) => ({ ...previous, [id]: action }));
      try {
        await changeAttendanceState(id, action);
        resource.reload();
      } catch (error) {
        const classified = classifyApiError(error);
        if (classified.isUncertainOutcome) {
          if (showErrorToast) {
            toast.error(t.common.loading.ambiguousOutcome);
          }
          resource.reload();
        } else if (showErrorToast) {
          toast.error(getLocalizedApiError(error, t, { fallback: d.error }));
        }
        throw error;
      } finally {
        setActiveActions((previous) => {
          const next = { ...previous };
          delete next[id];
          return next;
        });
      }
    });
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
        <ButtonLoading
          variant="outline"
          size="sm"
          loading={resource.isRefreshing}
          loadingText={t.common.loading.refreshing}
          disabled={resource.isInitialLoading}
          onClick={resource.reload}
        >
          <RefreshCw aria-hidden="true" />
          {t.teamCenter.refresh}
        </ButtonLoading>
      </header>
      <TeamState
        loading={resource.isInitialLoading}
        isRefreshing={resource.isRefreshing}
        error={resource.error}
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
              busy={transitions.isBusy(session.id)}
              busyAction={activeActions[session.id] ?? null}
              loadingLabel={t.common.loading.processing}
              compact={compact}
              onOpen={(kind) => setModal({ id: session.id, kind })}
              onAction={(action) => {
                if (action === "close") {
                  setClosing(session.id);
                  return;
                }
                void runTransition(session.id, action, true).catch(
                  () => undefined,
                );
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
          if (!open && (!closing || !transitions.isBusy(closing)))
            setClosing(null);
        }}
        title={d.close}
        description={d.closeConfirm}
        confirmLabel={d.close}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (closing) await runTransition(closing, "close", true);
        }}
        confirmingLabel={t.common.loading.processing}
      />
    </section>
  );
}
