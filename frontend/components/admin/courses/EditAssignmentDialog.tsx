"use client";

import { useRef, useState } from "react";
import { ArrowLeft, Eye, RefreshCw, X } from "lucide-react";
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
import type {
  AssignmentChangePreviewResponse,
  AssignmentPolicy,
  AssignmentRule,
} from "@/types/admin-course-builder";
import { AssignmentPreviewPanel } from "./AssignmentPreviewPanel";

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
  const [policy, setPolicy] = useState<AssignmentPolicy>(
    () => rule?.policy ?? "AUTO_ENROLL",
  );
  const [preview, setPreview] = useState<AssignmentChangePreviewResponse | null>(
    null,
  );
  const [previewBusy, setPreviewBusy] = useState(false);
  const [conflictRevision, setConflictRevision] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyLock = useRef(false);
  const expectedRevision = rule?.revision ?? 1;
  const conflict = conflictRevision !== null && conflictRevision === expectedRevision;
  const policyChanged = rule ? policy !== rule.policy : false;

  const handleReloadLatest = async () => {
    setErrorMessage(null);
    setConflictRevision(null);
    setPreview(null);
    await onReload();
  };

  const requestEditPreview = async () => {
    if (!rule || busyLock.current) return;
    busyLock.current = true;
    setPreviewBusy(true);
    setErrorMessage(null);
    setConflictRevision(null);

    try {
      const res = await api.post<AssignmentChangePreviewResponse>(
        `/admin/course-assignments/${rule.id}/edit-preview`,
        {
          expectedRevision,
          policy,
          ...(dueAt !== toLocalDateTimeInput(rule.dueAt ?? null)
            ? { dueAt: dueAt ? new Date(dueAt).toISOString() : null }
            : {}),
          note: note.trim() || null,
        },
      );
      setPreview(res.data);
    } catch (error) {
      const classified = classifyApiError(error);
      if (classified.status === 409) {
        setConflictRevision(expectedRevision);
        setErrorMessage(classified.serverMessage || a.conflictHint);
      } else {
        setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
      }
    } finally {
      busyLock.current = false;
      setPreviewBusy(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rule || busyLock.current || policyChanged) return;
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
    <Dialog
      open={rule !== null}
      onOpenChange={(open) => !open && !busy && !previewBusy && onClose()}
    >
      <DialogContent
        className={`max-h-[90vh] overflow-y-auto ${preview ? "sm:max-w-4xl" : "sm:max-w-lg"}`}
      >
        <DialogHeader>
          <DialogTitle>
            {preview ? a.preview.editPreviewTitle : a.editTitle}
          </DialogTitle>
          <DialogDescription>
            {preview ? a.preview.editPreviewSubtitle : a.editSubtitle}
          </DialogDescription>
        </DialogHeader>
        {rule && preview ? (
          <div className="space-y-4">
            <AssignmentPreviewPanel
              preview={preview}
              onPreviewRefreshed={(next) => setPreview(next)}
              onRefreshRequested={requestEditPreview}
              onReloadRuleList={onReload}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPreview(null)}
                disabled={previewBusy}
              >
                <ArrowLeft aria-hidden="true" />
                {a.preview.backToEdit}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={previewBusy}
              >
                {t.common.admin.cancel}
              </Button>
            </DialogFooter>
          </div>
        ) : rule ? (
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
              <Label htmlFor="edit-assignment-policy">{a.policy}</Label>
              <select
                id="edit-assignment-policy"
                value={policy}
                onChange={(event) =>
                  setPolicy(event.target.value as AssignmentPolicy)
                }
                disabled={busy || previewBusy}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
              >
                {(
                  ["AUTO_ENROLL", "SELF_ENROLL", "APPROVAL_REQUIRED"] as const
                ).map((item) => (
                  <option key={item} value={item}>
                    {a.policies[item]}
                  </option>
                ))}
              </select>
              {policyChanged ? (
                <p className="text-xs text-warning">
                  {a.preview.policyPreviewOnlyHint}
                </p>
              ) : null}
            </div>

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

            <DialogFooter className="flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={busy || previewBusy}
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading
                type="button"
                variant="secondary"
                loading={previewBusy}
                disabled={busy || previewBusy || conflict}
                onClick={requestEditPreview}
              >
                <Eye aria-hidden="true" />
                {a.preview.previewChanges}
              </ButtonLoading>
              <ButtonLoading
                type="submit"
                loading={busy}
                disabled={busy || previewBusy || conflict || policyChanged}
              >
                {a.saveChanges}
              </ButtonLoading>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
