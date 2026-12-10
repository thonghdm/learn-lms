"use client";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MultiPicker } from "./BuilderUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { AttendanceDialog } from "@/components/team-center/attendance-dialog";
import { TeamState } from "@/components/team-center/team-shared";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  OfflineSession,
  SessionInput,
  SessionOptions,
} from "@/types/attendance";

import { OfflineSessionForm } from "./OfflineSessionForm";
import { OfflineSessionCard } from "./OfflineSessionCard";
import { AttendanceQrModal } from "@/components/team-center/attendance-qr-modal";
import { AttendanceSignatureModal } from "@/components/team-center/attendance-signature-modal";
import { AttendanceRosterModal } from "@/components/team-center/attendance-roster-modal";
import { AttendanceSheetPreview } from "./AttendanceSheetPreview";

export function OfflineSessionsTab({ courseId }: { courseId: string }) {
  const { t, locale } = useLocale();
  const { data: auth } = useSession();
  const d = t.attendance;
  const o = t.offlineCourseAdmin;
  const url = `/admin/courses/${encodeURIComponent(courseId)}/sessions`;
  const resource = useAdminResource<OfflineSession[]>(url);
  const { busy, run } = useBuilderMutation();
  const [editing, setEditing] = useState<OfflineSession | "new" | null>(null);
  const [removing, setRemoving] = useState<OfflineSession | null>(null);
  const [assigning, setAssigning] = useState<OfflineSession | null>(null);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [orgUnitIds, setOrgUnitIds] = useState<string[]>([]);
  const options = useAdminResource<SessionOptions>(`${url}/options`);
  const permissions = options.data?.permissions ?? {
    create: auth?.user?.role === "admin",
    update: auth?.user?.role === "admin",
    delete: auth?.user?.role === "admin",
  };
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [modal, setModal] = useState<{
    id: string;
    kind: "qr" | "signature" | "roster" | "sheet";
  } | null>(null);
  const [closing, setClosing] = useState<OfflineSession | null>(null);
  const selected = resource.data?.find((s) => s.id === modal?.id);
  const reload = resource.reload;
  useEffect(() => {
    const timer = setInterval(reload, 30000);
    return () => clearInterval(timer);
  }, [reload]);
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
    if (!(await run(() => api.post(`${url}/${s.id}/${action}`)))) return false;
    reload();
    if (action === "start-checkin") setModal({ id: s.id, kind: "qr" });
    return true;
  };
  const userOptions =
    options.data?.users
      .filter((u) => u.isEnrolled)
      .map((u) => ({
        value: u.id,
        label: [u.username, u.employeeCode].filter(Boolean).join(" · "),
      })) ?? [];
  const unitOptions =
    options.data?.units.map((u) => ({
      value: u.id,
      label: resolveMultiLang(u.nameI18n, locale) || u.code,
    })) ?? [];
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
    }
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
      {!resource.loading && !resource.error && resource.data?.length === 0 ? (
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
        {...resource}
        empty={Boolean(resource.data?.length && visible?.length === 0)}
        retry={resource.reload}
      >
        <div className="space-y-3">
          {visible?.map((s) => (
            <OfflineSessionCard
              key={s.id}
              session={s}
              permissions={permissions}
              busy={busy}
              onEdit={() => setEditing(s)}
              onAssign={() => setAssigning(s)}
              onRemove={() => setRemoving(s)}
              onModal={(kind) => setModal({ id: s.id, kind })}
              onAction={(action) =>
                action === "close" ? setClosing(s) : void act(s, action)
              }
            />
          ))}
        </div>
      </TeamState>
      {editing ? (
        <AttendanceDialog
          title={editing === "new" ? d.create : d.edit}
          description={o.sessionIntro}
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
        <AttendanceDialog
          title={d.assign}
          description={assigning.title}
          onClose={() => {
            if (!busy) setAssigning(null);
          }}
        >
          <TeamState
            loading={options.loading}
            error={options.error}
            retry={options.reload}
          >
            <p className="text-xs text-muted-foreground">{o.enrolledOnly}</p>
            <MultiPicker
              label={t.teamCenter.employee}
              options={userOptions}
              value={userIds}
              onChange={setUserIds}
              disabled={busy}
            />
            <MultiPicker
              label={t.teamCenter.unit}
              options={unitOptions}
              value={orgUnitIds}
              onChange={setOrgUnitIds}
              disabled={busy}
            />
          </TeamState>
          <Button
            disabled={busy || (!userIds.length && !orgUnitIds.length)}
            onClick={async () => {
              if (
                await run(() =>
                  api.post(`${url}/${assigning.id}/roster`, {
                    userIds,
                    orgUnitIds,
                  }),
                )
              ) {
                setAssigning(null);
                setUserIds([]);
                setOrgUnitIds([]);
                resource.reload();
              }
            }}
          >
            {d.assign}
          </Button>
        </AttendanceDialog>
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
          )
            resource.reload();
          else throw new Error();
        }}
      />
    </section>
  );
}
