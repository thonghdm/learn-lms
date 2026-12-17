"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  EnterprisePagination,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AssignmentChangePreviewResponse,
  AssignmentPreviewItemRow,
  PageResponse,
} from "@/types/admin-course-builder";

const OUTCOME_VARIANTS: Record<
  AssignmentPreviewItemRow["pairOutcome"],
  "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info"
> = {
  POTENTIAL_NEW_GRANT: "success",
  REVOKE_CANDIDATE: "destructive",
  PROTECTED_OTHER_SOURCE: "info",
  PROTECTED_LEGACY_UNKNOWN: "warning",
  PROTECTED_LEARNING: "info",
  EXCLUDED_ADMIN_MANUAL: "secondary",
  DEADLINE_CHANGE: "warning",
  PENDING_REQUEST_AFFECTED: "warning",
  UNCHANGED: "outline",
  NO_ACCESS_CHANGE: "outline",
};

export function AssignmentPreviewPanel({
  preview,
  onPreviewRefreshed,
  onRefreshRequested,
  onReloadRuleList,
}: {
  preview: AssignmentChangePreviewResponse;
  onPreviewRefreshed: (next: AssignmentChangePreviewResponse) => void;
  onRefreshRequested: () => Promise<void>;
  onReloadRuleList?: () => Promise<void> | void;
}) {
  const { t, intlTag } = useLocale();
  const p = t.courseAssignments.preview;
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput);
  const [outcomeFilter, setOutcomeFilter] = useState<string>("");
  const itemsParams = new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
  });
  if (search.trim()) itemsParams.set("search", search.trim());
  if (outcomeFilter) itemsParams.set("outcome", outcomeFilter);
  const itemsResource = useAdminResource<PageResponse<AssignmentPreviewItemRow>>(
    `/admin/assignment-previews/${preview.previewId}/items?${itemsParams}`,
    { keepPreviousData: true },
  );
  const [validating, setValidating] = useState(false);
  const [staleMessage, setStaleMessage] = useState<string | null>(null);
  const [validatedHash, setValidatedHash] = useState<string | null>(
    preview.validatedAt ? preview.previewHash : null,
  );
  const busyLock = useRef(false);
  const isValidated =
    validatedHash === preview.previewHash || Boolean(preview.validatedAt);

  const handleValidate = async () => {
    if (busyLock.current) return;
    busyLock.current = true;
    setValidating(true);
    setStaleMessage(null);
    try {
      await api.post<{ validatedAt: string }>(
        `/admin/assignment-previews/${preview.previewId}/validate`,
        {
          previewHash: preview.previewHash,
          expectedRevision: preview.ruleRevision,
        },
      );
      setValidatedHash(preview.previewHash);
    } catch (error: unknown) {
      const classified = classifyApiError(error);
      const axiosData = (error as { response?: { data?: { code?: string; refreshedPreview?: AssignmentChangePreviewResponse } } })?.response?.data;
      if (classified.status === 409 && axiosData?.code === "PREVIEW_STALE") {
        setStaleMessage(p.staleBanner);
        if (axiosData.refreshedPreview) {
          onPreviewRefreshed(axiosData.refreshedPreview);
        }
        if (onReloadRuleList) await onReloadRuleList();
      } else {
        setStaleMessage(classified.serverMessage || t.common.loading.errorTitle);
      }
    } finally {
      busyLock.current = false;
      setValidating(false);
    }
  };

  const handleRefresh = async () => {
    if (busyLock.current) return;
    busyLock.current = true;
    setValidating(true);
    try {
      await onRefreshRequested();
    } finally {
      busyLock.current = false;
      setValidating(false);
    }
  };

  const s = preview.summary;
  const hasOfflineWarning =
    s.offlineImpact.registeredSeatPairs > 0 ||
    s.offlineImpact.activeOrAttendedPairs > 0;

  return (
    <div className="space-y-4">
      {!preview.executionEnabled ? (
        <div className="rounded-lg border border-info/30 bg-info-soft p-3 text-xs text-info-foreground">
          <div className="flex items-start gap-2">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>{p.smartRevokeDisabledHint}</p>
          </div>
        </div>
      ) : null}

      {staleMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span>{staleMessage}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={validating}
          >
            <RefreshCw aria-hidden="true" />
            {p.refreshPreview}
          </Button>
        </div>
      ) : null}

      {isValidated && !staleMessage ? (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-success/40 bg-success-soft p-3 text-sm text-success"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span>{p.validatedSuccess}</span>
        </div>
      ) : null}

      {hasOfflineWarning ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {p.offlineWarning(
              s.offlineImpact.registeredSeatPairs,
              s.offlineImpact.activeOrAttendedPairs,
              s.offlineImpact.totalAffectedSessions,
            )}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-xl border bg-card p-3 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">
            {p.audienceHeading}
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-muted-foreground">{p.currentAudience}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.audience.currentEligibleUsers}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.proposedAudience}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.audience.proposedEligibleUsers}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.addedUsers}</span>
              <p className="font-semibold tabular-nums text-success">
                +{s.audience.addedUsers}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.removedUsers}</span>
              <p className="font-semibold tabular-nums text-destructive">
                -{s.audience.removedUsers}
              </p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {p.unchangedUsers}: {s.audience.unchangedUsers}
          </p>
        </div>

        <div className="rounded-xl border bg-card p-3 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">
            {p.pairsHeading}
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-muted-foreground">{p.totalAffectedPairs}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.pairs.totalAffectedPairs}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.uniqueEmployees}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.pairs.uniqueAffectedEmployees}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.potentialNewGrants}</span>
              <p className="font-semibold tabular-nums text-success">
                {s.pairs.potentialNewGrants}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.potentiallyRevocable}</span>
              <p className="font-semibold tabular-nums text-destructive">
                {s.pairs.potentiallyRevocable}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
            <span>{p.existingActive}: {s.pairs.existingActiveEnrollments}</span>
            <span>{p.effectiveDeadlineChanges}: {s.pairs.effectiveDeadlineChanges}</span>
            <span>{p.affectedPendingRequests}: {s.pairs.affectedPendingRequests}</span>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-3 space-y-2 sm:col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold text-muted-foreground">
            {p.protectionHeading}
          </p>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-muted-foreground">{p.protectedLearning}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.pairs.protectedByLearning}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.protectedOtherSource}</span>
              <p className="text-base font-semibold tabular-nums">
                {s.pairs.protectedByOtherValidSource}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.protectedLegacyUnknown}</span>
              <p className="font-semibold tabular-nums">
                {s.pairs.protectedByLegacyUnknown}
              </p>
            </div>
            <div>
              <span className="text-muted-foreground">{p.excludedAdminManual}</span>
              <p className="font-semibold tabular-nums">
                {s.pairs.excludedAdminManual}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">{p.affectedItemsHeading}</h4>
          <div className="flex flex-wrap items-center gap-2">
            <ButtonLoading
              type="button"
              variant="outline"
              size="sm"
              loading={validating}
              disabled={validating}
              onClick={handleValidate}
            >
              {p.validateSnapshot}
            </ButtonLoading>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={validating}
            >
              <RefreshCw aria-hidden="true" />
              {p.refreshPreview}
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-48 flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              className="pl-9"
              type="search"
              aria-label={p.searchItemsPlaceholder}
              placeholder={p.searchItemsPlaceholder}
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <select
            aria-label={p.allOutcomes}
            value={outcomeFilter}
            onChange={(e) => {
              setOutcomeFilter(e.target.value);
              setPage(1);
            }}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          >
            <option value="">{p.allOutcomes}</option>
            {Object.entries(p.outcomes).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <EnterpriseState
          loading={itemsResource.loading}
          isRefreshing={itemsResource.isRefreshing}
          columns={5}
          error={itemsResource.error}
          empty={!itemsResource.loading && (itemsResource.data?.items.length ?? 0) === 0}
          retry={itemsResource.reload}
        >
          {itemsResource.data ? (
            <>
              <div className="overflow-x-auto rounded-xl border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{p.columns.employee}</TableHead>
                      <TableHead>{p.columns.course}</TableHead>
                      <TableHead>{p.columns.outcome}</TableHead>
                      <TableHead>{p.columns.protection}</TableHead>
                      <TableHead>{p.columns.deadline}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {itemsResource.data.items.map((item) => (
                      <TableRow key={`${item.userId}:${item.courseId}`}>
                        <TableCell className="min-w-36">
                          <p className="font-medium">
                            {item.user ? userName(item.user) : item.userId}
                          </p>
                          {item.user?.employeeCode ? (
                            <p className="text-xs text-muted-foreground">
                              {item.user.employeeCode}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell className="min-w-36">
                          <p className="font-medium">
                            {item.course?.title ?? item.courseId}
                          </p>
                        </TableCell>
                        <TableCell>
                          <Badge variant={OUTCOME_VARIANTS[item.pairOutcome]}>
                            {p.outcomes[item.pairOutcome]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {item.primaryProtectionCategory
                            ? p.protections[item.primaryProtectionCategory]
                            : t.common.admin.none}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs tabular-nums">
                          {item.proposedDueAt
                            ? new Intl.DateTimeFormat(intlTag, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(item.proposedDueAt))
                            : t.common.admin.none}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <EnterprisePagination
                disabled={itemsResource.loading}
                pagination={itemsResource.data.pagination}
                onPage={setPage}
                onSize={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
              />
            </>
          ) : null}
        </EnterpriseState>
      </div>
    </div>
  );
}
