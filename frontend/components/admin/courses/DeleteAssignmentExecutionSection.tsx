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
  DeleteAssignmentMode,
  RemainingImpactPreviewResponse,
} from "@/types/admin-course-builder";

const TERMINAL_STATUSES = new Set(["COMPLETED", "FAILED", "CANCELLED"]);

export function DeleteAssignmentExecutionSection({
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
  const [actionMode, setActionMode] = useState<DeleteAssignmentMode>(
    "DELETE_RULE_KEEP_ENROLLMENTS",
  );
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
    actionMode === "DELETE_RULE_REVOKE_ELIGIBLE" && registeredSeats > 0;

  useEffect(() => {
    idempotencyKeyRef.current = null;
  }, [preview.previewId, preview.previewHash, actionMode, offlineSeatConsent]);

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
          : `del-${preview.previewId}-${Date.now()}`;
    }
    setSubmitting(true);
    setErrorMessage(null);
    setStaleReason(null);
    try {
      const res = await api.post<AssignmentOperationResponse>(
        `/admin/course-assignments/${ruleId}/operations/delete`,
        {
          previewId: preview.previewId,
          previewHash: preview.previewHash,
          expectedRevision: preview.ruleRevision,
          actionMode: hasRevocableOrSeats ? actionMode : "DELETE_RULE_KEEP_ENROLLMENTS",
          offlineSeatConsent: needsSeatConsent ? offlineSeatConsent : false,
          idempotencyKey: idempotencyKeyRef.current,
          proposedPayload: { action: "DELETE" },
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
        setErrorMessage(
          classified.serverMessage || t.common.loading.errorTitle,
        );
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
    } catch (error: unknown) {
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
    } catch (error: unknown) {
      const classified = classifyApiError(error);
      setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    if (!operation || submitting) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await api.post<AssignmentOperationResponse>(
        `/admin/assignment-operations/${operation.id}/cancel`,
      );
      setOperation(res.data);
    } catch (error: unknown) {
      const classified = classifyApiError(error);
      setErrorMessage(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setSubmitting(false);
    }
  };

  if (operation) {
    const canCancel =
      !TERMINAL_STATUSES.has(operation.status) &&
      operation.status !== "PROCESSING" &&
      operation.progress.applied === 0 &&
      operation.progress.retained === 0 &&
      operation.progress.protected === 0;
    const canRetry =
      operation.status === "NEEDS_REVIEW" ||
      operation.status === "RETRY_PENDING";

    return (
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1">
            <p className="text-sm font-semibold">{p.operationStatusLabel}</p>
            <p className="text-xs text-muted-foreground">
              {operation.status === "COMPLETED"
                ? p.operationCompletedBanner
                : operation.status === "CANCELLED"
                  ? p.operationCancelledBanner
                  : operation.status === "NEEDS_REVIEW"
                    ? p.operationNeedsReviewBanner
                    : p.operationAcceptedPending}
            </p>
          </div>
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
        </div>

        <p className="text-xs text-muted-foreground tabular-nums">
          {p.operationProgressLabel(
            operation.progress.resolvedItems,
            operation.progress.totalItems,
          )}
        </p>
        {operation.status !== "COMPLETED" && operation.status !== "CANCELLED" ? (
          <p className="text-xs text-muted-foreground">{p.operationPartialNotice}</p>
        ) : null}

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg border p-2">
            <span className="text-muted-foreground">{p.operationAppliedLabel}</span>
            <p className="font-semibold tabular-nums text-destructive">
              {operation.progress.applied}
            </p>
          </div>
          <div className="rounded-lg border p-2">
            <span className="text-muted-foreground">{p.operationRetainedLabel}</span>
            <p className="font-semibold tabular-nums">
              {operation.progress.retained}
            </p>
          </div>
          <div className="rounded-lg border p-2">
            <span className="text-muted-foreground">{p.operationProtectedLabel}</span>
            <p className="font-semibold tabular-nums text-info-foreground">
              {operation.progress.protected}
            </p>
          </div>
          <div className="rounded-lg border p-2">
            <span className="text-muted-foreground">{p.operationSkippedLabel}</span>
            <p className="font-semibold tabular-nums">
              {operation.progress.skipped}
            </p>
          </div>
        </div>

        {operation.failureMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning-foreground"
          >
            {operation.failureMessage}
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-xs text-destructive"
          >
            {errorMessage}
          </div>
        ) : null}

        {operation.status === "COMPLETED" ? (
          <div className="flex items-center gap-2 text-xs text-success">
            <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
            <span>{p.operationCompletedBanner}</span>
          </div>
        ) : null}

        {remainingPreview ? (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3 text-xs">
            <p className="font-semibold">{p.remainingImpactHeading}</p>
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

        {(canRetry || canCancel) ? (
          <div className="flex flex-wrap gap-2">
            {operation.status === "NEEDS_REVIEW" &&
            operation.failureCode === "OFFLINE_SEAT_CONSENT_REQUIRED" &&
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
            {canRetry ? (
              <ButtonLoading
                type="button"
                size="sm"
                loading={submitting}
                disabled={Boolean(
                  remainingPreview?.requiresRenewedOfflineConsent &&
                    !renewedConsent,
                )}
                onClick={handleRetry}
              >
                <RefreshCw aria-hidden="true" />
                {remainingPreview?.requiresRenewedOfflineConsent
                  ? p.retryWithConsentButton
                  : p.retryOperation}
              </ButtonLoading>
            ) : null}
            {canCancel ? (
              <ButtonLoading
                type="button"
                size="sm"
                variant="outline"
                loading={submitting}
                onClick={handleCancel}
              >
                {p.cancelOperation}
              </ButtonLoading>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-xl border bg-card p-4">
      <h4 className="text-sm font-semibold">{p.deleteExecutionHeading}</h4>

      {staleReason ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning-foreground"
        >
          <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
          <span>{staleReason}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive-soft p-3 text-xs text-destructive"
        >
          {errorMessage}
        </div>
      ) : null}

      {hasRevocableOrSeats ? (
        <div className="space-y-2">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-muted/40">
            <input
              type="radio"
              name="delete-action-mode"
              value="DELETE_RULE_KEEP_ENROLLMENTS"
              checked={actionMode === "DELETE_RULE_KEEP_ENROLLMENTS"}
              onChange={() => {
                setActionMode("DELETE_RULE_KEEP_ENROLLMENTS");
                setStaleReason(null);
                setErrorMessage(null);
              }}
              className="mt-1"
            />
            <div className="space-y-0.5 text-sm">
              <p className="font-medium">{p.keepEnrollmentsLabel}</p>
              <p className="text-xs text-muted-foreground">
                {p.keepEnrollmentsHint}
              </p>
            </div>
          </label>

          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-destructive/30 p-3 hover:bg-destructive-soft/30">
            <input
              type="radio"
              name="delete-action-mode"
              value="DELETE_RULE_REVOKE_ELIGIBLE"
              checked={actionMode === "DELETE_RULE_REVOKE_ELIGIBLE"}
              onChange={() => {
                setActionMode("DELETE_RULE_REVOKE_ELIGIBLE");
                setStaleReason(null);
                setErrorMessage(null);
              }}
              className="mt-1"
            />
            <div className="space-y-0.5 text-sm">
              <p className="flex items-center gap-1.5 font-medium text-destructive">
                <ShieldAlert aria-hidden="true" className="size-4 shrink-0" />
                {p.revokeEligibleLabel}
              </p>
              <p className="text-xs text-muted-foreground">
                {p.revokeEligibleHint}
              </p>
            </div>
          </label>
        </div>
      ) : null}

      {needsSeatConsent ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning-foreground">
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
            actionMode === "DELETE_RULE_REVOKE_ELIGIBLE"
              ? "destructive"
              : "default"
          }
          loading={submitting}
          disabled={submitting || (needsSeatConsent && !offlineSeatConsent)}
          onClick={handleConfirm}
        >
          {actionMode === "DELETE_RULE_REVOKE_ELIGIBLE"
            ? p.confirmSmartRevokeButton
            : p.confirmDeleteKeepButton}
        </ButtonLoading>
      </div>
    </div>
  );
}
