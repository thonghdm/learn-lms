"use client";

import { useRef, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { AssignmentRule } from "@/types/admin-course-builder";

function toLocalDateTimeInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function EditAssignmentDialog({
  rule,
  onClose,
  onSaved,
  onReload,
}: {
  rule: AssignmentRule | null;
  onClose: () => void;
  onSaved: () => void;
  onReload: () => Promise<void> | void;
}) {
  const { t, locale } = useLocale();
  const a = t.courseAssignments;
  const [dueAt, setDueAt] = useState(() => toLocalDateTimeInput(rule?.dueAt ?? null));
  const [note, setNote] = useState(() => rule?.note ?? "");
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyLock = useRef(false);
  const expectedRevision = rule?.revision ?? 1;
  const conflict = conflictRevision !== null && conflictRevision === expectedRevision;

  const handleReloadLatest = async () => {
    setErrorMessage(null);
    setConflictRevision(null);
    await onReload();
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rule || busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    setErrorMessage(null);
    setConflictRevision(null);

    try {
      await api.patch(`/admin/course-assignments/${rule.id}`, {
        expectedRevision,
        ...(dueAt !== toLocalDateTimeInput(rule.dueAt ?? null)
          ? { dueAt: dueAt ? new Date(dueAt).toISOString() : null }
          : {}),
        note: note.trim() || null,
      });
      toast.success(a.updated);
      onSaved();
      onClose();
    } catch (error) {
      const classified = classifyApiError(error);
      if (classified.status === 422) {
        setErrorMessage(a.deadlineLimit);
      } else if (classified.status === 409) {
        setConflictRevision(expectedRevision);
        setErrorMessage(classified.serverMessage || a.conflictHint);
      } else if (classified.isUncertainOutcome) {
        setErrorMessage(t.common.loading.ambiguousOutcome);
        toast.error(t.common.loading.ambiguousOutcome);
        await onReload();
      } else {
        setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
      }
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };

  const targets = rule
    ? [
        ...rule.targets.orgUnits.map((unit) => ({
          id: `unit-${unit.id}`,
          label: resolveMultiLang(unit.nameI18n, locale),
        })),
        ...rule.targets.roles.map((role) => ({
          id: `role-${role.id}`,
          label: resolveMultiLang(role.nameI18n, locale),
        })),
        ...rule.targets.users.map((user) => ({
          id: `user-${user.id}`,
          label: userName(user),
        })),
      ]
    : [];

  return (
    <Dialog open={rule !== null} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{a.editTitle}</DialogTitle>
          <DialogDescription>{a.editSubtitle}</DialogDescription>
        </DialogHeader>
        {rule ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {rule.course?.title ?? rule.program?.title}
                </span>
                <Badge variant="secondary">{a.policies[rule.policy]}</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground">
                  {rule.targetType === "GROUP" ? a.group : a.individual}:
                </span>
                {targets.slice(0, 5).map((target) => (
                  <Badge key={target.id} variant="outline">
                    {target.label}
                  </Badge>
                ))}
                {targets.length > 5 ? (
                  <Badge variant="secondary">+{targets.length - 5}</Badge>
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground">{a.editReadOnlyHint}</p>
            </div>

            {conflict ? (
              <div
                role="alert"
                className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
              >
                <p>{a.conflictHint}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleReloadLatest}
                  disabled={busy}
                >
                  <RefreshCw aria-hidden="true" />
                  {a.reloadLatest}
                </Button>
              </div>
            ) : errorMessage ? (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-sm text-destructive"
              >
                {errorMessage}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="edit-assignment-due-at">{t.courseBuilder.dueAt}</Label>
                {dueAt ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setDueAt("")}
                    disabled={busy}
                  >
                    <X aria-hidden="true" />
                    {a.clearDueAt}
                  </Button>
                ) : null}
              </div>
              <Input
                id="edit-assignment-due-at"
                type="datetime-local"
                value={dueAt}
                onChange={(event) => setDueAt(event.target.value)}
                disabled={busy}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-assignment-note">{a.note}</Label>
              <textarea
                id="edit-assignment-note"
                rows={3}
                maxLength={10000}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                disabled={busy}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={busy}
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading type="submit" loading={busy} disabled={busy || conflict}>
                {a.saveChanges}
              </ButtonLoading>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
