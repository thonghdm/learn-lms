"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MultiPicker } from "./BuilderUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import {
  EnterpriseSelect,
  ToggleField,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { AttendanceDialog } from "@/components/team-center/attendance-dialog";
import { TeamState } from "@/components/team-center/team-shared";
import { localDateTime } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession, SessionInput } from "@/types/attendance";

function SessionForm({
  session,
  onSave,
  busy,
  options,
}: {
  session?: OfflineSession;
  onSave: (value: SessionInput) => void;
  busy: boolean;
  options: { value: string; label: string }[];
}) {
  const { t } = useLocale();
  const d = t.attendance;
  const [value, setValue] = useState({
    title: session?.title ?? "",
    location: session?.location ?? "",
    startsAt: localDateTime(session?.startsAt ?? null),
    endsAt: localDateTime(session?.endsAt ?? null),
    capacity: session?.capacity ? String(session.capacity) : "",
    proctorUserId: session?.proctorUserId ?? "",
    requireLearnerSignature: session?.requireLearnerSignature ?? true,
    requireCheckOut: session?.requireCheckOut ?? true,
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ...value,
          startsAt: new Date(value.startsAt).toISOString(),
          endsAt: new Date(value.endsAt).toISOString(),
          capacity: value.capacity ? Number(value.capacity) : null,
        });
      }}
    >
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
        {(["title", "location", "startsAt", "endsAt", "capacity"] as const).map(
          (key) => (
            <label key={key} className="space-y-2 text-sm">
              <span>{key === "title" ? d.classTitle : d[key]}</span>
              <Input
                type={
                  key === "startsAt" || key === "endsAt"
                    ? "datetime-local"
                    : key === "capacity"
                      ? "number"
                      : "text"
                }
                min={key === "capacity" ? 1 : undefined}
                required={!["location", "capacity"].includes(key)}
                value={value[key]}
                onChange={(e) =>
                  setValue((v) => ({ ...v, [key]: e.target.value }))
                }
              />
            </label>
          ),
        )}
      </fieldset>
      <label className="block space-y-2 text-sm">
        <span>{d.proctor}</span>
        <EnterpriseSelect
          aria-label={d.proctor}
          value={value.proctorUserId}
          onValueChange={(proctorUserId) =>
            setValue((v) => ({ ...v, proctorUserId }))
          }
          options={options}
          required
          disabled={busy}
        />
      </label>
      <ToggleField
        id="session-signature"
        label={d.requireSignature}
        checked={value.requireLearnerSignature}
        onChange={(requireLearnerSignature) =>
          setValue((v) => ({ ...v, requireLearnerSignature }))
        }
        disabled={busy}
      />
      <ToggleField
        id="session-checkout"
        label={d.requireCheckout}
        checked={value.requireCheckOut}
        onChange={(requireCheckOut) =>
          setValue((v) => ({ ...v, requireCheckOut }))
        }
        disabled={busy}
      />
      <Button disabled={busy} type="submit">
        {d.save}
      </Button>
    </form>
  );
}
export function OfflineSessionsTab({ courseId }: { courseId: string }) {
  const { t, intlTag, locale } = useLocale();
  const d = t.attendance;
  const url = `/admin/courses/${encodeURIComponent(courseId)}/sessions`;
  const resource = useAdminResource<OfflineSession[]>(url);
  const { busy, run } = useBuilderMutation();
  const [editing, setEditing] = useState<OfflineSession | "new" | null>(null);
  const [removing, setRemoving] = useState<OfflineSession | null>(null);
  const [assigning, setAssigning] = useState<OfflineSession | null>(null);
  const [userIds, setUserIds] = useState<string[]>([]);
  const [orgUnitIds, setOrgUnitIds] = useState<string[]>([]);
  const options = useAdminResource<{
    users: { id: string; username: string; employeeCode: string | null }[];
    units: { id: string; code: string; nameI18n: Record<string, string> }[];
  }>(`${url}/options`);
  const userOptions =
    options.data?.users.map((u) => ({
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
        <h2 className="text-lg font-semibold">{d.title}</h2>
        <Button onClick={() => setEditing("new")}>{d.create}</Button>
      </div>
      <TeamState
        {...resource}
        empty={resource.data?.length === 0}
        retry={resource.reload}
      >
        <div className="space-y-3">
          {resource.data?.map((s) => (
            <article key={s.id} className="space-y-3 rounded-xl border p-4">
              <div className="flex flex-wrap gap-2">
                <h3 className="font-semibold">{s.title}</h3>
                <Badge variant="secondary">{d.status[s.status]}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                {new Intl.DateTimeFormat(intlTag, {
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(s.startsAt))}{" "}
                –{" "}
                {new Intl.DateTimeFormat(intlTag, {
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(s.endsAt))}
              </p>
              <p className="text-sm">
                {s.location} · {d.registered}: {s.registeredCount}/
                {s.capacity ?? d.unlimited}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={s.status !== "SCHEDULED"}
                  onClick={() => setEditing(s)}
                >
                  {d.edit}
                </Button>
                <Button
                  variant="outline"
                  disabled={!["SCHEDULED", "CHECK_IN_OPEN"].includes(s.status)}
                  onClick={() => setAssigning(s)}
                >
                  {d.assign}
                </Button>
                <Button variant="outline" onClick={() => setRemoving(s)}>
                  {d.remove}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </TeamState>
      {editing ? (
        <AttendanceDialog
          title={editing === "new" ? d.create : d.edit}
          description={d.title}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <TeamState
            loading={options.loading}
            error={options.error}
            retry={options.reload}
          >
            <SessionForm
              session={editing === "new" ? undefined : editing}
              onSave={(value) => void save(value)}
              busy={busy}
              options={userOptions}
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
