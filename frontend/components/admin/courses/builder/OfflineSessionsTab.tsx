"use client";
import { useEffect, useRef, useState } from "react";
import { getLocalizedApiError } from "@/lib/api-error";
import { toast } from "sonner";
import { SectionLoading } from "@/components/ui/loading";
import { usePolling } from "@/hooks/usePolling";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { AttendanceDialog } from "@/components/team-center/attendance-dialog";
import { TeamState } from "@/components/team-center/team-shared";
import api from "@/lib/api";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  OfflineSession,
  SessionInput,
  SessionOptions,
} from "@/types/attendance";

import { OfflineSessionForm } from "./OfflineSessionForm";
import { OfflineSessionCard } from "./OfflineSessionCard";
import { OfflineSessionAssignModal } from "./OfflineSessionAssignModal";
import { AttendanceQrModal } from "@/components/team-center/attendance-qr-modal";
import { AttendanceSignatureModal } from "@/components/team-center/attendance-signature-modal";
import { AttendanceRosterModal } from "@/components/team-center/attendance-roster-modal";
import { AttendanceSheetPreview } from "./AttendanceSheetPreview";

export function OfflineSessionsTab({ courseId, onSaved }: { courseId: string; onSaved?: () => void }) {
  const { t } = useLocale();
  const { data: auth } = useSession();
  const d = t.attendance;
  const o = t.offlineCourseAdmin;
  const url = `/admin/courses/${encodeURIComponent(courseId)}/sessions`;
  const resource = useAdminResource<OfflineSession[]>(url, {
    keepPreviousData: true,
    preserveDataOnError: true,
  });
  const reload = resource.reload;
  const { busy, run } = useBuilderMutation(reload);
  const [editing, setEditing] = useState<OfflineSession | "new" | null>(null);
  const [removing, setRemoving] = useState<OfflineSession | null>(null);
  const [assigning, setAssigning] = useState<OfflineSession | null>(null);
  const options = useAdminResource<SessionOptions>(`${url}/options`);
  const permissions = options.data?.permissions ?? {
    create: false,
    update: false,
    delete: false,
  };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const filtered = status !== "ALL" || Boolean(search.trim());
  const [modal, setModal] = useState<{
    id: string;
    kind: "qr" | "signature" | "roster" | "sheet";
  } | null>(null);
  const [closing, setClosing] = useState<OfflineSession | null>(null);
  const selected = resource.data?.find((s) => s.id === modal?.id);
  const [acting, setActing] = useState<{
    sessionId: string;
    action: "start-checkin" | "start-checkout" | "close";
  } | null>(null);
  const backgroundError = resource.backgroundError;
  const lastBgErrorRef = useRef<unknown>(null);
  useEffect(() => {
    if (!backgroundError) {
      lastBgErrorRef.current = null;
      return;
    }
    if (lastBgErrorRef.current === backgroundError) return;
    lastBgErrorRef.current = backgroundError;
    toast.error(getLocalizedApiError(backgroundError, t));
  }, [backgroundError, t]);
  usePolling(
    () => {
      if (!resource.loading && !busy) reload();
    },
    30_000,
    { pauseWhenHidden: true },
  );
  const visible = resource.data?.filter(
    (s) =>
      (status === "ALL" || s.status === status) &&
      [
        s.title,
        s.location,
        s.proctor?.username,
        s.proctor?.firstName,
        s.proctor?.lastName,
      ]
        .join(" ")
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );
  const act = async (
    s: OfflineSession,
    action: "start-checkin" | "start-checkout" | "close",
  ) => {
    const saved = await run(async () => {
      setActing({ sessionId: s.id, action });
      try {
        return await api.post(`${url}/${s.id}/${action}`);
      } finally {
        setActing(null);
      }
    });
    if (!saved) return false;
    reload();
    if (action === "start-checkin") setModal({ id: s.id, kind: "qr" });
    return true;
  };
  const save = async (value: SessionInput) => {
    if (
      await run(() =>
        editing === "new"
          ? api.post(url, value)
          : api.patch(`${url}/${editing?.id}`, value),
      )
    ) {
      setEditing(null);
      resource.reload();
      onSaved?.();
    }
  };
  const reorder = async (from: number, to: number) => {
    if (!permissions.update || busy || resource.loading || filtered || !resource.data)
      return;
    const orderedIds = moveItem(resource.data, from, to).map(({ id }) => id);
    if (await run(() => api.put(`${url}/reorder`, { orderedIds }))) onSaved?.();
    reload();
  };
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t.courseBuilder.sessions}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{o.sessionIntro}</p>
        </div>
        {permissions.create ? (
          <Button onClick={() => setEditing("new")}>{d.create}</Button>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Input
          aria-label={o.searchSessions}
          placeholder={o.searchSessions}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-md"
        />
        <EnterpriseSelect
          aria-label={t.teamCenter.status}
          value={status}
          onValueChange={setStatus}
          options={[
            { value: "ALL", label: d.all },
            ...(
              [
                "SCHEDULED",
                "CHECK_IN_OPEN",
                "CHECK_OUT_OPEN",
                "CLOSED",
                "CANCELLED",
              ] as const
            ).map((value) => ({ value, label: d.status[value] })),
          ]}
        />
      </div>
      {!resource.isInitialLoading && !resource.error && resource.data?.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-muted/20 px-5 py-12 text-center">
          <h3 className="font-semibold">{o.emptySessions}</h3>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {o.emptySessionsHint}
          </p>
          {permissions.create ? (
            <Button className="mt-5" onClick={() => setEditing("new")}>
              {d.create}
            </Button>
          ) : null}
        </div>
      ) : null}
      <TeamState
        loading={resource.isInitialLoading}
        error={resource.error}
        skeleton={<SectionLoading variant="list" />}
        empty={Boolean(resource.data?.length && visible?.length === 0)}
        retry={resource.reload}
      >
        <AdminSortableList
          items={visible ?? []}
          getKey={(s) => s.id}
          onReorder={reorder}
          disabled={busy || resource.loading || filtered || !permissions.update}
          showIndex={false}
          getLabel={(s) => o.reorderSession(s.title)}
          className="space-y-3"
          itemClassName="rounded-xl"
          renderItem={(s, _index, { handle, isDropTarget }) => (
            <OfflineSessionCard
              session={s}
              reorderHandle={permissions.update && (visible?.length ?? 0) > 1 ? handle : null}
              isDropTarget={isDropTarget}
              permissions={permissions}
              busy={busy}
              busyAction={acting?.sessionId === s.id ? acting.action : null}
              onEdit={() => setEditing(s)}
              onAssign={() => setAssigning(s)}
              onRemove={() => setRemoving(s)}
              onModal={(kind) => setModal({ id: s.id, kind })}
              onAction={(action) =>
                action === "close" ? setClosing(s) : void act(s, action)
              }
            />
          )}
        />
      </TeamState>
      {editing ? (
        <AttendanceDialog
          title={editing === "new" ? d.create : d.edit}
          description={o.sessionIntro}
          busy={busy}
          className="sm:max-w-xl"
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <TeamState
            loading={options.loading}
            error={options.error}
            retry={options.reload}
          >
            <OfflineSessionForm
              session={editing === "new" ? undefined : editing}
              onSave={(value) => void save(value)}
              busy={busy}
              options={options.data ?? { users: [], units: [] }}
              onCancel={() => setEditing(null)}
            />
          </TeamState>
        </AttendanceDialog>
      ) : null}
      {assigning ? (
        <OfflineSessionAssignModal
          basePath={url}
          session={assigning}
          options={options.data ?? { users: [], units: [] }}
          optionsLoading={options.loading}
          optionsError={options.error}
          onRetryOptions={options.reload}
          busy={busy}
          run={run}
          onAssigned={resource.reload}
          onClose={() => setAssigning(null)}
        />
      ) : null}
      {selected && modal ? (
        <>
          {modal.kind === "qr" ? (
            <AttendanceQrModal
              basePath={`${url}/${selected.id}`}
              session={selected}
              onClose={() => setModal(null)}
            />
          ) : null}
          {modal.kind === "signature" ? (
            <AttendanceSignatureModal
              readOnly={
                !permissions.update || selected.proctorUserId !== auth?.user?.id
              }
              basePath={`${url}/${selected.id}`}
              session={selected}
              onClose={() => setModal(null)}
              onSaved={() => {
                setModal(null);
                reload();
              }}
            />
          ) : null}
          {modal.kind === "roster" ? (
            <AttendanceRosterModal
              basePath={`${url}/${selected.id}`}
              session={selected}
              onClose={() => setModal(null)}
              onUpdated={reload}
              readOnly={!permissions.update}
              onPreview={() => setModal({ id: selected.id, kind: "sheet" })}
            />
          ) : null}
          {modal.kind === "sheet" ? (
            <AttendanceSheetPreview
              basePath={`${url}/${selected.id}`}
              session={selected}
              onClose={() => setModal(null)}
            />
          ) : null}
        </>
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
          if (closing && !(await act(closing, "close"))) throw new Error();
        }}
      />
      <ConfirmActionDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={d.remove}
        description={d.removeConfirm}
        confirmLabel={d.remove}
        cancelLabel={t.common.admin.cancel}
        destructive
        onConfirm={async () => {
          if (
            removing &&
            (await run(() => api.delete(`${url}/${removing.id}`)))
          ) {
            resource.reload();
            onSaved?.();
          } else throw new Error();
        }}
      />
    </section>
  );
}
