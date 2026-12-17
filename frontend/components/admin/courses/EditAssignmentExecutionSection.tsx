"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentChangePreviewResponse,
  AssignmentOperationResponse,
  EditRemovalMode,
  RemainingImpactPreviewResponse,
} from "@/types/admin-course-builder";

const TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED"]);

export function EditAssignmentExecutionSection({
  ruleId,
  preview,
  onPreviewRefreshed,
  onRefreshRequested,
  onCompleted,
}: {
  ruleId: string;
  preview: AssignmentChangePreviewResponse;
  onPreviewRefreshed: (next: AssignmentChangePreviewResponse) => void;
  onRefreshRequested: () => Promise<void>;
  onCompleted: () => Promise<void> | void;
}) {
  const { t } = useLocale();
  const p = t.courseAssignments.preview;
  const [removalMode, setRemovalMode] =
    useState<EditRemovalMode>("RETAIN_ENROLLMENTS");
  const [offlineSeatConsent, setOfflineSeatConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [staleReason, setStaleReason] = useState<string | null>(null);
  const [operation, setOperation] =
    useState<AssignmentOperationResponse | null>(null);
  const [remainingPreview, setRemainingPreview] =
    useState<RemainingImpactPreviewResponse | null>(null);
  const [renewedConsent, setRenewedConsent] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const completedNotifiedRef = useRef(false);

  const registeredSeats = preview.summary.offlineImpact.registeredSeatPairs;
  const hasRevocableOrSeats =
    preview.summary.pairs.potentiallyRevocable > 0 || registeredSeats > 0;
  const needsSeatConsent =
    removalMode === "REVOKE_ELIGIBLE" && registeredSeats > 0;

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [preview.previewId, preview.previewHash, removalMode, offlineSeatConsent]);

  useEffect(() => {
    if (!operation || TERMINAL_STATUSES.has(operation.status)) {
      if (
        operation?.status === "COMPLETED" &&
        !completedNotifiedRef.current
      ) {
        completedNotifiedRef.current = true;
        void onCompleted();
      }
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.get<AssignmentOperationResponse>(
          `/admin/assignment-operations/${operation.id}`,
        );
        setOperation(res.data);
      } catch {
        // Keep current operation view; user can retry or wait for next poll.
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [operation, onCompleted]);

  const handleConfirm = async () => {
    if (submitting) return;
    if (needsSeatConsent && !offlineSeatConsent) return;
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `edit-${preview.previewId}-${Date.now()}`;
    }
    setSubmitting(true);
    setErrorMessage(null);
    setStaleReason(null);
    try {
      const res = await api.post<AssignmentOperationResponse>(
        `/admin/course-assignments/${ruleId}/operations/edit`,
        {
          previewId: preview.previewId,
          previewHash: preview.previewHash,
          expectedRevision: preview.ruleRevision,
          removalMode: hasRevocableOrSeats ? removalMode : "RETAIN_ENROLLMENTS",
          offlineSeatConsent: needsSeatConsent ? offlineSeatConsent : false,
          idempotencyKey: idempotencyKeyRef.current,
          proposedPayload: preview.proposedPayload,
        },
      );
      completedNotifiedRef.current = false;
      setOperation(res.data);
    } catch (error: unknown) {
      const classified = classifyApiError(error);
      const axiosData = (
        error as {
          response?: {
            data?: {
              code?: string;
              refreshedPreview?: AssignmentChangePreviewResponse;
            };
          };
        }
      )?.response?.data;
      if (classified.status === 409 && axiosData?.code === "PREVIEW_STALE") {
        setStaleReason(p.staleBanner);
        if (axiosData.refreshedPreview) {
          onPreviewRefreshed(axiosData.refreshedPreview);
        } else {
          await onRefreshRequested();
        }
      } else {
        setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadRemainingPreview = async () => {
    if (!operation || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await api.get<RemainingImpactPreviewResponse>(
        `/admin/assignment-operations/${operation.id}/remaining-preview`,
      );
      setRemainingPreview(res.data);
      setRenewedConsent(false);
    } catch (error) {
      const classified = classifyApiError(error);
      setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async () => {
    if (!operation || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const body =
        remainingPreview && remainingPreview.requiresRenewedOfflineConsent
          ? {
              remainingPreviewHash: remainingPreview.remainingPreviewHash,
              renewedOfflineSeatConsent: renewedConsent,
            }
          : undefined;
      const res = await api.post<AssignmentOperationResponse>(
        `/admin/assignment-operations/${operation.id}/retry`,
        body,
      );
      setRemainingPreview(null);
      setRenewedConsent(false);
      setOperation(res.data);
    } catch (error) {
      const classified = classifyApiError(error);
      setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOperation = async () => {
    if (!operation || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await api.post<AssignmentOperationResponse>(
        `/admin/assignment-operations/${operation.id}/cancel`,
      );
      setOperation(res.data);
    } catch (error) {
      const classified = classifyApiError(error);
      setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">{p.editExecutionHeading}</p>
        {operation ? (
          <Badge
            variant={
              operation.status === "COMPLETED"
                ? "success"
                : operation.status === "NEEDS_REVIEW" ||
                    operation.status === "FAILED"
                  ? "destructive"
                  : operation.status === "CANCELLED"
                    ? "secondary"
                    : "info"
            }
            dot
          >
            {p.operationStatuses[operation.status]}
          </Badge>
        ) : null}
      </div>

      {staleReason ? (
        <div
          role="alert"
          className="rounded-md border border-warning/40 bg-warning-soft p-2.5 text-xs text-warning-foreground"
        >
          {staleReason}
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive-soft p-2.5 text-xs text-destructive"
        >
          {errorMessage}
        </div>
      ) : null}

      {!operation ? (
        <div className="space-y-3">
          {hasRevocableOrSeats ? (
            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border p-2.5 text-sm">
                <input
                  type="radio"
                  name="edit-removal-mode"
                  value="RETAIN_ENROLLMENTS"
                  checked={removalMode === "RETAIN_ENROLLMENTS"}
                  onChange={() => setRemovalMode("RETAIN_ENROLLMENTS")}
                  className="mt-1"
                />
                <div className="space-y-0.5">
                  <div className="font-medium">{p.editRetainLabel}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.editRetainHint}
                  </div>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-destructive/30 p-2.5 text-sm">
                <input
                  type="radio"
                  name="edit-removal-mode"
                  value="REVOKE_ELIGIBLE"
                  checked={removalMode === "REVOKE_ELIGIBLE"}
                  onChange={() => setRemovalMode("REVOKE_ELIGIBLE")}
                  className="mt-1"
                />
                <div className="space-y-0.5">
                  <div className="font-medium text-destructive">
                    {p.editRevokeLabel}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {p.editRevokeHint}
                  </div>
                </div>
              </label>
            </div>
          ) : null}

          {needsSeatConsent ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-warning/50 bg-warning-soft p-2.5 text-xs text-warning-foreground">
              <input
                type="checkbox"
                checked={offlineSeatConsent}
                onChange={(e) => setOfflineSeatConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>{p.offlineSeatConsentLabel(registeredSeats)}</span>
            </label>
          ) : null}

          <div className="flex justify-end">
            <ButtonLoading
              type="button"
              variant={
                removalMode === "REVOKE_ELIGIBLE" ? "destructive" : "default"
              }
              loading={submitting}
              disabled={
                submitting || (needsSeatConsent && !offlineSeatConsent)
              }
              onClick={handleConfirm}
            >
              {removalMode === "REVOKE_ELIGIBLE"
                ? p.confirmEditRevokeButton
                : p.confirmEditRetainButton}
            </ButtonLoading>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {p.operationStatusLabel}:{" "}
              <strong>{p.operationStatuses[operation.status]}</strong>
            </span>
            <span>
              {p.operationProgressLabel(
                operation.progress.resolvedItems,
                operation.progress.totalItems,
              )}
            </span>
          </div>
          {operation.status !== "COMPLETED" && operation.status !== "CANCELLED" ? (
            <p className="text-muted-foreground">{p.operationPartialNotice}</p>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded border p-2">
              <div className="text-muted-foreground">
                {p.operationAppliedLabel}
              </div>
              <div className="text-sm font-semibold">
                {operation.progress.applied}
              </div>
            </div>
            <div className="rounded border p-2">
              <div className="text-muted-foreground">
                {p.operationRetainedLabel}
              </div>
              <div className="text-sm font-semibold">
                {operation.progress.retained}
              </div>
            </div>
            <div className="rounded border p-2">
              <div className="text-muted-foreground">
                {p.operationProtectedLabel}
              </div>
              <div className="text-sm font-semibold">
                {operation.progress.protected}
              </div>
            </div>
            <div className="rounded border p-2">
              <div className="text-muted-foreground">
                {p.operationSkippedLabel}
              </div>
              <div className="text-sm font-semibold">
                {operation.progress.skipped}
              </div>
            </div>
          </div>

          {operation.status === "NEEDS_REVIEW" ? (
            <div className="space-y-2 rounded-md border border-warning/40 bg-warning-soft p-2.5 text-warning-foreground">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-medium">{p.operationNeedsReviewBanner}</p>
                  {operation.failureMessage ? (
                    <p className="mt-0.5">{operation.failureMessage}</p>
                  ) : null}
                </div>
              </div>
              {remainingPreview ? (
                <div className="space-y-2 rounded border bg-background p-2 text-foreground">
                  <p className="font-medium">{p.remainingImpactHeading}</p>
                  <p>{p.remainingCountLabel(remainingPreview.remainingCount)}</p>
                  {remainingPreview.requiresRenewedOfflineConsent ? (
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={renewedConsent}
                        onChange={(e) => setRenewedConsent(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        {p.renewedOfflineConsentLabel(
                          remainingPreview.newlyAddedOfflineSeats.length,
                        )}
                      </span>
                    </label>
                  ) : null}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {operation.failureCode === "OFFLINE_SEAT_CONSENT_REQUIRED" &&
                !remainingPreview ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={submitting}
                    onClick={handleLoadRemainingPreview}
                  >
                    {p.loadRemainingPreview}
                  </Button>
                ) : null}
                <ButtonLoading
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={submitting}
                  disabled={
                    Boolean(
                      remainingPreview?.requiresRenewedOfflineConsent &&
                        !renewedConsent,
                    )
                  }
                  onClick={handleRetry}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  {remainingPreview?.requiresRenewedOfflineConsent
                    ? p.retryWithConsentButton
                    : p.retryOperation}
                </ButtonLoading>
                <ButtonLoading
                  type="button"
                  size="sm"
                  variant="ghost"
                  loading={submitting}
                  onClick={handleCancelOperation}
                >
                  {p.cancelOperation}
                </ButtonLoading>
              </div>
            </div>
          ) : null}

          {operation.status === "COMPLETED" ? (
            <div className="flex items-center gap-2 rounded-md border border-success/40 bg-success-soft p-2.5 text-success-foreground">
              <CheckCircle2 className="size-4 shrink-0" />
              <span>{p.operationEditCompletedBanner}</span>
            </div>
          ) : null}

          {operation.status === "CANCELLED" || operation.status === "FAILED" ? (
            <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive-soft p-2.5 text-destructive">
              <AlertTriangle className="size-4 shrink-0" />
              <span>
                {operation.failureMessage || p.operationCancelledBanner}
              </span>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
