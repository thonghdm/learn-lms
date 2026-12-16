"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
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
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { TableSkeleton } from "@/components/ui/loading";
import type {
  AttendanceRoster,
  AttendanceRosterItem,
  OfflineSession,
  AttendanceStatus,
} from "@/types/attendance";
import { AttendanceDialog } from "./attendance-dialog";
import { TeamTable, TeamKpis, TeamState } from "./team-shared";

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
    { keepPreviousData: true, preserveDataOnError: true },
  );
  const [editing, setEditing] = useState<AttendanceRosterItem | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<AttendanceStatus>("CHECKED_IN");
  const [cancelling, setCancelling] = useState<AttendanceRosterItem | null>(
    null,
  );
  const [cancelNote, setCancelNote] = useState("");
  const update = useSafeMutation(
    async (userId: string, nextStatus: AttendanceStatus, message: string) => {
      await manualAttendance(session.id, userId, nextStatus, message, basePath);
      setEditing(null);
      setNote("");
      resource.reload();
      onUpdated();
    },
  );
  const cancel = useSafeMutation(async (userId: string, message: string) => {
    await cancelAttendance(session.id, userId, message, basePath);
    setCancelling(null);
    setCancelNote("");
    resource.reload();
    onUpdated();
  });
  const busy = update.pending || cancel.pending;
  const reportError = (error: unknown) => {
    const classified = classifyApiError(error);
    if (classified.kind === "canceled") return;
    if (classified.isUncertainOutcome) {
      toast.error(t.common.loading.ambiguousOutcome);
      resource.reload();
      onUpdated();
      return;
    }
    toast.error(getLocalizedApiError(error, t, { fallback: d.error }));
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
      busy={busy}
    >
      <div className="flex flex-wrap gap-2">
        <Badge dot variant="secondary">
          {d.status[session.status]}
        </Badge>
        {session.requireLearnerSignature ? (
          <Badge variant="outline">{d.requireSignature}</Badge>
        ) : null}
        <Badge dot variant={session.proctorSigned ? "success" : "warning"}>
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
        loading={resource.isInitialLoading}
        isRefreshing={resource.isRefreshing}
        backgroundError={resource.backgroundError}
        skeleton={<TableSkeleton columns={5} />}
        empty={!resource.isRefreshing && resource.data?.items.length === 0}
        retry={resource.reload}
      >
        <TeamTable>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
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
              <TableRow
                className="interactive-row hover:bg-surface-hover"
                key={r.id}
              >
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
                    dot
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
                      disabled={busy}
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
                  {!readOnly &&
                  ["CHECKED_IN", "CHECKED_OUT"].includes(r.status) ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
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
        </TeamTable>
      </TeamState>
      {editing ? (
        <div className="space-y-3 rounded-lg border p-3">
          <p>{editing.user.username}</p>
          <EnterpriseSelect
            aria-label={t.teamCenter.status}
            disabled={busy}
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
              disabled={busy}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={10000}
              required
            />
          </label>
          <ButtonLoading
            loading={update.pending}
            loadingText={t.common.loading.saving}
            disabled={!note.trim()}
            onClick={() =>
              editing &&
              void update.run(editing.userId, status, note).catch(reportError)
            }
          >
            {d.save}
          </ButtonLoading>
        </div>
      ) : null}
      {cancelling ? (
        <div className="space-y-3 rounded-lg border border-destructive/40 p-3">
          <p className="text-sm text-muted-foreground">
            {d.cancelAttendanceHint}
          </p>
          <Textarea
            aria-label={d.note}
            disabled={busy}
            value={cancelNote}
            onChange={(event) => setCancelNote(event.target.value)}
            maxLength={10000}
            required
          />
          <div className="flex gap-2">
            <ButtonLoading
              variant="destructive"
              loading={cancel.pending}
              loadingText={t.common.loading.processing}
              disabled={!cancelNote.trim()}
              onClick={() =>
                cancelling &&
                void cancel
                  .run(cancelling.userId, cancelNote)
                  .catch(reportError)
              }
            >
              {d.cancelAttendanceAction}
            </ButtonLoading>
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
          disabled={resource.loading}
        />
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        {onPreview ? (
          <Button disabled={busy} onClick={onPreview}>
            {t.offlineCourseAdmin.previewSheet}
          </Button>
        ) : null}
        <ButtonLoading
          variant="outline"
          loading={resource.isRefreshing}
          loadingText={t.common.loading.refreshing}
          disabled={resource.isInitialLoading}
          onClick={resource.reload}
        >
          {t.teamCenter.refresh}
        </ButtonLoading>
        <Button variant="outline" disabled={busy} onClick={onClose}>
          {t.teamCenter.close}
        </Button>
      </div>
    </AttendanceDialog>
  );
}
