"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EnterpriseSelect,
  EnterprisePagination,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import {
  attendancePath,
  cancelAttendance,
  formatSessionDateTime,
  manualAttendance,
} from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AttendanceRoster,
  AttendanceRosterItem,
  OfflineSession,
  AttendanceStatus,
} from "@/types/attendance";
import { AttendanceDialog } from "./attendance-dialog";
import { TeamKpis, TeamState } from "./team-shared";

export function AttendanceRosterModal({
  session,
  basePath = attendancePath(session.id),
  onClose,
  onUpdated,
  onPreview,
  readOnly = false,
}: {
  session: OfflineSession;
  basePath?: string;
  onClose: () => void;
  onUpdated: () => void;
  onPreview?: () => void;
  readOnly?: boolean;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.attendance;
  const [q, setQ] = useState({
    filter: "ALL",
    search: "",
    page: 1,
    pageSize: 10,
  });
  const search = useDebouncedValue(q.search);
  const params = new URLSearchParams({
    ...q,
    search,
    page: String(q.page),
    pageSize: String(q.pageSize),
  });
  const resource = useAdminResource<AttendanceRoster>(
    `${basePath}/roster?${params}`,
  );
  const [editing, setEditing] = useState<AttendanceRosterItem | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<AttendanceStatus>("CHECKED_IN");
  const [cancelling, setCancelling] = useState<AttendanceRosterItem | null>(null);
  const [cancelNote, setCancelNote] = useState("");
  const [busy, setBusy] = useState(false);
  const update = async () => {
    if (!editing || !note.trim()) return;
    setBusy(true);
    try {
      await manualAttendance(
        session.id,
        editing.userId,
        status,
        note,
        basePath,
      );
      setEditing(null);
      setNote("");
      resource.reload();
      onUpdated();
    } catch {
      toast.error(d.error);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    if (!cancelling || !cancelNote.trim()) return;
    setBusy(true);
    try {
      await cancelAttendance(session.id, cancelling.userId, cancelNote, basePath);
      setCancelling(null);
      setCancelNote("");
      resource.reload();
      onUpdated();
    } catch {
      toast.error(d.error);
    } finally {
      setBusy(false);
    }
  };
  const summary = resource.data?.summary;
  const open =
    !readOnly && ["CHECK_IN_OPEN", "CHECK_OUT_OPEN"].includes(session.status);
  return (
    <AttendanceDialog
      title={d.roster}
      description={`${session.course?.title ?? ""} · ${session.title} · ${formatSessionDateTime(session.startsAt, intlTag, session.course?.timezone ?? "UTC")}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="flex flex-wrap gap-2">
        <Badge variant="secondary">{d.status[session.status]}</Badge>
        {session.requireLearnerSignature ? (
          <Badge variant="outline">{d.requireSignature}</Badge>
        ) : null}
        <Badge variant={session.proctorSigned ? "success" : "warning"}>
          {session.proctorSigned ? d.signed : d.notSigned}
        </Badge>
      </div>
      <p className="rounded-lg border border-muted bg-muted/30 p-3 text-sm text-muted-foreground">
        {d.selfReported}
      </p>
      {summary ? (
        <TeamKpis
          items={[
            { label: d.expected, value: summary.expected },
            { label: d.present, value: summary.present },
            { label: d.absent, value: summary.absent },
            { label: d.checkedOut, value: summary.checkedOut },
          ]}
        />
      ) : null}
      <div className="flex flex-wrap gap-3">
        <EnterpriseSelect
          aria-label={t.teamCenter.status}
          value={q.filter}
          onValueChange={(filter) => setQ((v) => ({ ...v, filter, page: 1 }))}
          options={[
            { value: "ALL", label: d.all },
            { value: "PRESENT", label: d.present },
            { value: "ABSENT", label: d.absent },
            { value: "CHECKED_OUT", label: d.checkedOut },
          ]}
        />
        <Input
          aria-label={t.teamCenter.search}
          placeholder={t.teamCenter.search}
          value={q.search}
          onChange={(e) =>
            setQ((v) => ({ ...v, search: e.target.value, page: 1 }))
          }
        />
      </div>
      <TeamState
        {...resource}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        <Table>
          <TableHeader>
            <TableRow>
              {[
                t.teamCenter.employee,
                t.teamCenter.employeeCode,
                t.teamCenter.unit,
                t.teamCenter.status,
                t.teamCenter.actions,
              ].map((h) => (
                <TableHead key={h}>{h}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {resource.data?.items.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  {[r.user.firstName, r.user.lastName]
                    .filter(Boolean)
                    .join(" ") || r.user.username}
                </TableCell>
                <TableCell>
                  {r.user.employeeCode || t.teamCenter.unknown}
                </TableCell>
                <TableCell>
                  {resolveMultiLang(r.user.orgUnit?.nameI18n, locale) ||
                    t.teamCenter.unknown}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      r.status === "CANCELLED"
                        ? "destructive"
                        : r.status === "ABSENT"
                        ? "destructive"
                        : r.status === "REGISTERED"
                          ? "secondary"
                          : "success"
                    }
                  >
                    {d.status[r.status]}
                  </Badge>
                  {r.learnerSigned ? (
                    <span className="mt-1 block text-xs text-success">
                      {d.learnerSigned}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>
                  {open ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(r);
                        setStatus(
                          session.status === "CHECK_OUT_OPEN"
                            ? "CHECKED_OUT"
                            : "CHECKED_IN",
                        );
                      }}
                    >
                      {d.manual}
                    </Button>
                  ) : null}
                  {!readOnly && ["CHECKED_IN", "CHECKED_OUT"].includes(r.status) ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setCancelling(r);
                        setCancelNote("");
                      }}
                    >
                      {d.cancelAttendance}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TeamState>
      {editing ? (
        <div className="space-y-3 rounded-lg border p-3">
          <p>{editing.user.username}</p>
          <EnterpriseSelect
            aria-label={t.teamCenter.status}
            value={status}
            onValueChange={(value) => setStatus(value as AttendanceStatus)}
            options={(session.status === "CHECK_IN_OPEN"
              ? (["CHECKED_IN", "ABSENT"] as const)
              : (["CHECKED_OUT", "ABSENT"] as const)
            ).map((value) => ({ value, label: d.status[value] }))}
          />
          <label className="block space-y-2 text-sm">
            <span>{d.note}</span>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={10000}
              required
            />
          </label>
          <Button disabled={busy || !note.trim()} onClick={() => void update()}>
            {d.save}
          </Button>
        </div>
      ) : null}
      {cancelling ? (
        <div className="space-y-3 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm text-muted-foreground">{d.cancelAttendanceHint}</p>
          <Textarea
            aria-label={d.note}
            value={cancelNote}
            onChange={(event) => setCancelNote(event.target.value)}
            maxLength={10000}
            required
          />
          <div className="flex gap-2">
            <Button
              variant="destructive"
              disabled={busy || !cancelNote.trim()}
              onClick={() => void cancel()}
            >
              {d.cancelAttendanceAction}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setCancelling(null)}
            >
              {t.common.admin.cancel}
            </Button>
          </div>
        </div>
      ) : null}
      {resource.data ? (
        <EnterprisePagination
          pagination={resource.data.pagination}
          onPage={(page) => setQ((v) => ({ ...v, page }))}
          onSize={(pageSize) => setQ((v) => ({ ...v, pageSize, page: 1 }))}
        />
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {onPreview ? (
          <Button onClick={onPreview}>
            {t.offlineCourseAdmin.previewSheet}
          </Button>
        ) : null}
        <Button variant="outline" onClick={resource.reload}>
          {t.teamCenter.refresh}
        </Button>
        <Button variant="outline" onClick={onClose}>
          {t.teamCenter.close}
        </Button>
      </div>
    </AttendanceDialog>
  );
}
