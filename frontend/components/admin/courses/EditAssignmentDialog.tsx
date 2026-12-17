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
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentChangePreviewResponse,
  AssignmentPolicy,
  AssignmentRule,
} from "@/types/admin-course-builder";
import { AssignmentPreviewPanel } from "./AssignmentPreviewPanel";
import { AssignmentTargetsPicker } from "./AssignmentTargetsPicker";
import { EditAssignmentExecutionSection } from "./EditAssignmentExecutionSection";

function toLocalDateTimeInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function sameSortedIds(a: string[], b: string[]): boolean {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return (
    left.length === right.length && left.every((id, idx) => id === right[idx])
  );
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
  const { t } = useLocale();
  const a = t.courseAssignments;
  const [dueAt, setDueAt] = useState(() => toLocalDateTimeInput(rule?.dueAt ?? null));
  const [note, setNote] = useState(() => rule?.note ?? "");
  const [policy, setPolicy] = useState<AssignmentPolicy>(
    () => rule?.policy ?? "AUTO_ENROLL",
  );
  const [targets, setTargets] = useState<{
    targetType: "GROUP" | "INDIVIDUAL";
    orgUnitIds: string[];
    roleIds: string[];
    userIds: string[];
  }>(() => ({
    targetType: rule?.targetType ?? "GROUP",
    orgUnitIds: rule?.targets.orgUnits.map((u) => u.id) ?? [],
    roleIds: rule?.targets.roles.map((r) => r.id) ?? [],
    userIds: rule?.targets.users.map((u) => u.id) ?? [],
  }));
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
  const targetsChanged = rule
    ? targets.targetType !== rule.targetType ||
      !sameSortedIds(
        targets.orgUnitIds,
        rule.targets.orgUnits.map((u) => u.id),
      ) ||
      !sameSortedIds(
        targets.roleIds,
        rule.targets.roles.map((r) => r.id),
      ) ||
      !sameSortedIds(
        targets.userIds,
        rule.targets.users.map((u) => u.id),
      )
    : false;
  const requiresDurableEdit = policyChanged || targetsChanged;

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
          targetType: targets.targetType,
          orgUnitIds: targets.targetType === "GROUP" ? targets.orgUnitIds : [],
          roleIds: targets.targetType === "GROUP" ? targets.roleIds : [],
          userIds: targets.targetType === "INDIVIDUAL" ? targets.userIds : [],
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
    if (!rule || busyLock.current || requiresDurableEdit) return;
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

  return (
    <Dialog
      open={rule !== null}
      onOpenChange={(open) => !open && !busy && !previewBusy && onClose()}
    >
      <DialogContent
        className={`max-h-[90vh] overflow-y-auto ${preview ? "sm:max-w-4xl" : "sm:max-w-2xl"}`}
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
            <EditAssignmentExecutionSection
              ruleId={rule.id}
              preview={preview}
              onPreviewRefreshed={(next) => setPreview(next)}
              onRefreshRequested={requestEditPreview}
              onCompleted={async () => {
                toast.success(a.updated);
                await onReload();
              }}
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
            <div className="space-y-1.5 rounded-lg border bg-muted/40 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {rule.course?.title ?? rule.program?.title}
                </span>
                <Badge variant="secondary">{a.policies[rule.policy]}</Badge>
              </div>
              <p className="text-xs text-muted-foreground">{a.editFullHint}</p>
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

            <AssignmentTargetsPicker
              value={targets}
              onChange={setTargets}
              mode={rule.programId ? "program" : "course"}
              exclusiveGroup
            />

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
              {requiresDurableEdit ? (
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
                variant={requiresDurableEdit ? "default" : "secondary"}
                loading={previewBusy}
                disabled={busy || previewBusy || conflict}
                onClick={requestEditPreview}
              >
                <Eye aria-hidden="true" />
                {a.preview.previewChanges}
              </ButtonLoading>
              {!requiresDurableEdit ? (
                <ButtonLoading
                  type="submit"
                  loading={busy}
                  disabled={busy || previewBusy || conflict}
                >
                  {a.saveChanges}
                </ButtonLoading>
              ) : null}
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
