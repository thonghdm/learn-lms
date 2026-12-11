"use client";

import type { ReactNode } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileCheck2,
  LogOut,
  MapPin,
  PenLine,
  Play,
  QrCode,
  UserRound,
  Users,
} from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { formatSessionDateTime } from "@/lib/attendance";
import { useLocale } from "@/lib/i18n/use-locale";
import type { OfflineSession, SessionStatus } from "@/types/attendance";

const statusBadgeVariant: Record<SessionStatus, BadgeProps["variant"]> = {
  SCHEDULED: "info",
  CHECK_IN_OPEN: "success",
  CHECK_OUT_OPEN: "success",
  CLOSED: "secondary",
  CANCELLED: "destructive",
};

export function AttendanceSessionCard({
  session: s,
  busy,
  busyAction = null,
  loadingLabel,
  canUpdate = true,
  onAction,
  onOpen,
  managementActions,
  additionalActions,
  details,
  compact = false,
}: {
  session: OfflineSession;
  busy: boolean;
  busyAction?: "start-checkin" | "start-checkout" | "close" | null;
  loadingLabel?: string;
  canUpdate?: boolean;
  onAction: (action: "start-checkin" | "start-checkout" | "close") => void;
  onOpen: (kind: "qr" | "signature" | "roster") => void;
  managementActions?: ReactNode;
  additionalActions?: ReactNode;
  details?: ReactNode;
  compact?: boolean;
}) {
  const { t, intlTag } = useLocale();
  const d = t.attendance;
  const mutationLabel = loadingLabel ?? t.common.loading.processing;
  const open = s.status === "CHECK_IN_OPEN" || s.status === "CHECK_OUT_OPEN";
  const localDate = (value: string) =>
    formatSessionDateTime(value, intlTag, undefined, "medium");
  const proctorName =
    [s.proctor?.firstName, s.proctor?.lastName].filter(Boolean).join(" ") ||
    s.proctor?.username ||
    t.teamCenter.unknown;

  return (
    <article className="overflow-hidden rounded-xl border bg-card shadow-xs transition-colors hover:border-border/80">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {!compact ? (
              <Badge variant="info">{t.courseBuilder.delivery.OFFLINE}</Badge>
            ) : null}
            <Badge variant={statusBadgeVariant[s.status]}>
              {d.status[s.status]}
            </Badge>
            {s.expired && open ? (
              <Badge variant="warning">
                <Clock3 aria-hidden="true" />
                {d.expired}
              </Badge>
            ) : null}
            {!compact && s.requireLearnerSignature ? (
              <Badge variant="outline">
                <PenLine aria-hidden="true" />
                {d.requireSignature}
              </Badge>
            ) : null}
            {!compact && s.requireCheckOut ? (
              <Badge variant="outline">
                <LogOut aria-hidden="true" />
                {d.requireCheckout}
              </Badge>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={s.proctorSigned ? "success" : "warning"}>
              {s.proctorSigned ? d.signed : d.notSigned}
            </Badge>
            {managementActions}
          </div>
        </div>

        <div className="space-y-1">
          {s.course?.title ? (
            <p className="text-xs font-medium uppercase tracking-wide text-primary/80">
              {s.course.title}
            </p>
          ) : null}
          <h3 className="break-words text-lg font-semibold tracking-tight text-foreground">
            {s.title}
          </h3>
        </div>

        <div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <p className="flex items-start gap-2 sm:col-span-2">
            <CalendarDays
              aria-hidden="true"
              className="mt-0.5 size-4 shrink-0 text-primary/70"
            />
            <span>
              {localDate(s.startsAt)} – {localDate(s.endsAt)}
            </span>
          </p>
          {s.location ? (
            <p className="flex items-start gap-2">
              <MapPin
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary/70"
              />
              <span className="break-words">{s.location}</span>
            </p>
          ) : null}
          {!compact ? (
            <p className="flex items-start gap-2">
              <UserRound
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-primary/70"
              />
              <span>
                {d.proctor}:{" "}
                <strong className="font-medium text-foreground">
                  {proctorName}
                </strong>
              </span>
            </p>
          ) : null}
        </div>

        {details}
        {!compact ? (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-lg border bg-muted/20 px-3 py-2">
              <p className="text-xs text-muted-foreground">{d.registered}</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                {s.registeredCount}/{s.capacity ?? d.unlimited}
              </p>
            </div>
            <div className="rounded-lg border bg-muted/20 px-3 py-2">
              <p className="text-xs text-muted-foreground">{d.remaining}</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                {s.remainingSeats ?? d.unlimited}
              </p>
            </div>
            <div className="rounded-lg border bg-success-soft/40 px-3 py-2">
              <p className="text-xs text-muted-foreground">{d.checkedIn}</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-success">
                {s.checkedInCount}
              </p>
            </div>
            <div className="rounded-lg border bg-info-soft/40 px-3 py-2">
              <p className="text-xs text-muted-foreground">{d.checkedOut}</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-info">
                {s.checkedOutCount}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t bg-muted/15 px-4 py-3.5 sm:px-5">
        {canUpdate && s.status === "SCHEDULED" ? (
          <ButtonLoading
            size="sm"
            loading={busyAction === "start-checkin"}
            loadingText={mutationLabel}
            disabled={busy || !s.canStartCheckIn}
            onClick={() => onAction("start-checkin")}
          >
            <Play aria-hidden="true" className="size-4" />
            {d.start}
          </ButtonLoading>
        ) : null}
        {canUpdate && open && !s.expired ? (
          <Button size="sm" onClick={() => onOpen("qr")}>
            <QrCode aria-hidden="true" className="size-4" />
            {d.showQr}
          </Button>
        ) : null}
        {canUpdate && s.status === "CHECK_IN_OPEN" && s.requireCheckOut ? (
          <ButtonLoading
            size="sm"
            variant="outline"
            loading={busyAction === "start-checkout"}
            loadingText={mutationLabel}
            disabled={busy}
            onClick={() => onAction("start-checkout")}
          >
            <LogOut aria-hidden="true" className="size-4" />
            {d.checkout}
          </ButtonLoading>
        ) : null}
        {canUpdate &&
        (s.status === "CHECK_OUT_OPEN" ||
          (s.status === "CHECK_IN_OPEN" && !s.requireCheckOut)) ? (
          <ButtonLoading
            size="sm"
            variant="outline"
            loading={busyAction === "close"}
            loadingText={mutationLabel}
            disabled={busy}
            onClick={() => onAction("close")}
          >
            <CheckCircle2 aria-hidden="true" className="size-4" />
            {d.close}
          </ButtonLoading>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onOpen("roster")}
        >
          <Users aria-hidden="true" className="size-4" />
          {d.roster}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onOpen("signature")}
        >
          {s.proctorSigned ? (
            <FileCheck2 aria-hidden="true" className="size-4 text-success" />
          ) : (
            <PenLine aria-hidden="true" className="size-4" />
          )}
          {s.proctorSigned ? d.signed : d.signature}
        </Button>
        {additionalActions}
        {s.expired && open ? (
          <p className="w-full pt-1 text-xs text-warning">{d.expired}</p>
        ) : null}
        {s.status === "SCHEDULED" && !s.canStartCheckIn ? (
          <p className="w-full pt-1 text-xs text-muted-foreground">
            {d.outsideHours}
          </p>
        ) : null}
      </div>
    </article>
  );
}
