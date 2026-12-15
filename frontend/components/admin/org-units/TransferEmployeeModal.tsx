"use client";
import { useRef, useState } from "react";
import { isAxiosError } from "axios";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarClock,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { classifyApiError, getLocalizedApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { OrgUnit, OrgUnitMember } from "@/types/admin-org-rbac";

function formatDisplayDate(isoDate: string, intlTag: string) {
  return new Date(`${isoDate}T00:00:00.000Z`).toLocaleDateString(intlTag, {
    timeZone: "UTC",
  });
}

export function TransferEmployeeModal({
  member,
  source,
  units,
  onClose,
  onSaved,
}: {
  member: OrgUnitMember;
  source: OrgUnit;
  units: OrgUnit[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.orgUnits,
    c = t.common.admin;
  const [destination, setDestination] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);

  const options: { value: string; label: string; description: string }[] = [];
  const walk = (nodes: OrgUnit[], depth = 0) =>
    nodes.forEach((unit) => {
      if (unit.id !== source.id && unit.active)
        options.push({
          value: unit.id,
          label: `${depth ? `${"— ".repeat(Math.min(depth, 4))}` : ""}${resolveMultiLang(unit.nameI18n, locale)}`,
          description: unit.code,
        });
      walk(unit.children ?? [], depth + 1);
    });
  walk(units);

  const effectiveStart = startDate || today;
  const isScheduled = Boolean(startDate && startDate > today);
  const endDateMin = startDate && startDate > today ? startDate : today;

  const modePreview = (() => {
    if (isScheduled) {
      return endDate
        ? {
            label: d.transferModeScheduledTemp(
              formatDisplayDate(startDate, intlTag),
              formatDisplayDate(endDate, intlTag),
            ),
            className: "border-warning/30 bg-warning-soft text-warning",
          }
        : {
            label: d.transferModeScheduledPermanent(
              formatDisplayDate(startDate, intlTag),
            ),
            className:
              "border-accent-foreground/30 bg-accent text-accent-foreground",
          };
    }
    return endDate
      ? {
          label: d.transferModeImmediateTemp(
            formatDisplayDate(endDate, intlTag),
          ),
          className: "border-info/30 bg-info-soft text-info",
        }
      : {
          label: d.transferModeImmediatePermanent,
          className: "border-success/30 bg-success-soft text-success",
        };
  })();

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!destination) {
      setError(c.required);
      return;
    }
    if (endDate && endDate < today) {
      setError(d.endDatePast);
      return;
    }
    if (endDate && endDate < effectiveStart) {
      setError(d.invalidDates);
      return;
    }
    setError("");
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      await api.post("/admin/org-units/transfers", {
        userId: member.id,
        toOrgUnitId: destination,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        note: note.trim() || undefined,
      });
      toast.success(d.transferSaved);
      onSaved();
      onClose();
    } catch (failure) {
      const classified = classifyApiError(failure);
      if (classified.isUncertainOutcome) {
        setError(
          getLocalizedApiError(failure, t, { isCriticalNonIdempotent: true }),
        );
        onSaved();
        return;
      }
      const code = isAxiosError(failure)
        ? failure.response?.data?.code
        : undefined;
      const errors: Record<string, string> = {
        TRANSFER_OVERLAP: d.transferOverlap,
        TRANSFER_INVALID_DATES: d.invalidDates,
        TRANSFER_END_DATE_PAST: d.endDatePast,
        TRANSFER_SAME_UNIT: d.sameUnit,
        TRANSFER_INACTIVE_DESTINATION: d.inactiveDestination,
        TRANSFER_INACTIVE_USER: d.inactiveUser,
      };
      setError(errors[code] ?? enterpriseError(failure, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };

  const sourceName = resolveMultiLang(source.nameI18n, locale);
  const employee = `${userName(member)}${member.employeeCode ? ` (${member.employeeCode})` : ""}`;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busyLock.current) onClose();
      }}
    >
      <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }}
        closeLabel={c.close}
        className="sm:max-w-xl"
      >
        <DialogHeader>
          <DialogTitle>{d.transferTitle}</DialogTitle>
          <DialogDescription>
            {d.transferDescription(employee, sourceName)}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <fieldset disabled={busy} className="min-w-0 space-y-4">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
              <div className="space-y-2">
                <Label>{d.sourceUnit}</Label>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/50 px-3 text-sm text-foreground">
                  <Building2
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span
                    className="min-w-0 truncate font-medium"
                    title={sourceName}
                  >
                    {sourceName}
                  </span>
                  <span className="ms-auto shrink-0 rounded bg-background/80 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {source.code}
                  </span>
                </div>
              </div>
              <div className="hidden h-9 items-center justify-center sm:flex">
                <ArrowRight aria-hidden className="size-4 text-primary" />
              </div>
              <EnterpriseSelect
                id="transfer-destination"
                name="destination"
                label={d.destinationUnit}
                options={options}
                value={destination}
                onValueChange={(value) => {
                  setDestination(value);
                  if (error) setError("");
                }}
                searchable
                required
                disabled={busy}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                id="transfer-start"
                label={d.startDate}
                type="date"
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  if (error) setError("");
                }}
              />
              <TextField
                id="transfer-end"
                label={d.endDate}
                type="date"
                min={endDateMin}
                value={endDate}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  if (error) setError("");
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">
                {d.transferDateHint}
              </p>
              <Badge variant="outline" className={modePreview.className}>
                <CalendarClock aria-hidden className="size-3" />
                {modePreview.label}
              </Badge>
            </div>

            <div className="space-y-2">
              <Label htmlFor="transfer-note">{d.transferNote}</Label>
              <Textarea
                id="transfer-note"
                rows={3}
                maxLength={500}
                placeholder={d.transferNotePlaceholder}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </fieldset>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              {c.cancel}
            </Button>
            <ButtonLoading
              type="submit"
              disabled={busy || !destination}
              className="rounded-xl"
             loading={busy} loadingText={c.saving}>
              <Check aria-hidden />
              {d.confirmTransfer}
            </ButtonLoading>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
