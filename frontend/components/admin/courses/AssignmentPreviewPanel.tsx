"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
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
  PrimaryProtectionCategory,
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

function formatPreviewDate(value: string | null, intlTag: string): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getDeadlineDirection(
  currentDueAt: string | null,
  proposedDueAt: string | null,
): "extended" | "shortened" | "added" | "removed" | null {
  if (!currentDueAt && proposedDueAt) return "added";
  if (currentDueAt && !proposedDueAt) return "removed";
  if (currentDueAt && proposedDueAt) {
    const prev = new Date(currentDueAt).getTime();
    const next = new Date(proposedDueAt).getTime();
    if (next > prev) return "extended";
    if (next < prev) return "shortened";
  }
  return null;
}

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
  const [showAllProtections, setShowAllProtections] = useState(false);
  const [itemsUrlTotalPages, setItemsUrlTotalPages] = useState<number | null>(null);

  const effectivePage =
    itemsUrlTotalPages && page > itemsUrlTotalPages ? itemsUrlTotalPages : page;

  const itemsParams = new URLSearchParams({
    page: String(effectivePage),
    pageSize: String(pageSize),
  });
  if (search.trim()) itemsParams.set("search", search.trim());
  if (outcomeFilter) itemsParams.set("outcome", outcomeFilter);

  const itemsResource = useAdminResource<PageResponse<AssignmentPreviewItemRow>>(
    `/admin/assignment-previews/${preview.previewId}/items?${itemsParams}`,
    { keepPreviousData: true },
  );

  const latestTotalPages = itemsResource.data?.pagination?.totalPages ?? null;
  if (latestTotalPages !== null && latestTotalPages !== itemsUrlTotalPages) {
    setItemsUrlTotalPages(latestTotalPages);
  }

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
    setStaleMessage(null);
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

  const protectionEntries = [
    { key: "learning", label: p.protectedLearning, count: s.pairs.protectedByLearning },
    { key: "other", label: p.protectedOtherSource, count: s.pairs.protectedByOtherValidSource },
    { key: "legacy", label: p.protectedLegacyUnknown, count: s.pairs.protectedByLegacyUnknown },
    { key: "admin", label: p.excludedAdminManual, count: s.pairs.excludedAdminManual },
    { key: "offlineSeat", label: p.protectedOfflineSeat, count: s.offlineImpact.registeredSeatPairs },
    { key: "offlineAttend", label: p.protectedOfflineAttendance, count: s.offlineImpact.activeOrAttendedPairs },
  ];
  const nonZeroProtections = protectionEntries.filter((entry) => entry.count > 0);
  const visibleProtections = showAllProtections ? protectionEntries : nonZeroProtections;

  const breakdownEntries = (
    Object.entries(s.protectionBreakdown) as Array<[PrimaryProtectionCategory, number]>
  ).filter(([, count]) => count > 0);

  return (
    <div className="space-y-4">
      {!preview.executionEnabled ? (
        <div className="rounded-xl border border-info/30 bg-info-soft p-3 text-xs text-info-foreground">
          <div className="flex items-start gap-2">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <p>{p.smartRevokeDisabledHint}</p>
          </div>
        </div>
      ) : null}

      {staleMessage ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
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
          className="flex items-center gap-2 rounded-xl border border-success/40 bg-success-soft p-3 text-sm text-success"
        >
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />
          <span>{p.validatedSuccess}</span>
        </div>
      ) : null}

      {hasOfflineWarning ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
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

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <p className="text-sm font-semibold">{p.audienceHeading}</p>
          <div className="flex items-center gap-3 rounded-lg bg-muted/50 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">{p.currentAudience}</span>
              <p className="text-xl font-semibold tabular-nums">
                {s.audience.currentEligibleUsers}
              </p>
            </div>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <span className="block text-xs text-muted-foreground">{p.proposedAudience}</span>
              <p className="text-xl font-semibold tabular-nums">
                {s.audience.proposedEligibleUsers}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.addedUsers}</span>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-success">
                +{s.audience.addedUsers}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.unchangedUsers}</span>
              <p className="mt-0.5 text-sm font-semibold tabular-nums">
                {s.audience.unchangedUsers}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.removedUsers}</span>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-destructive">
                -{s.audience.removedUsers}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-semibold">{p.pairsHeading}</p>
            <span
              className="inline-flex shrink-0 items-center text-muted-foreground"
              title={p.pairsHelper}
            >
              <Info aria-hidden="true" className="size-4" />
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-lg bg-muted/50 px-2.5 py-2">
              <span className="block text-muted-foreground">{p.totalAffectedPairs}</span>
              <p className="mt-0.5 text-lg font-semibold tabular-nums">
                {s.pairs.totalAffectedPairs}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 px-2.5 py-2">
              <span className="block text-muted-foreground">{p.uniqueEmployees}</span>
              <p className="mt-0.5 text-lg font-semibold tabular-nums">
                {s.pairs.uniqueAffectedEmployees}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.potentialNewGrants}</span>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-success">
                {s.pairs.potentialNewGrants}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.effectiveDeadlineChanges}</span>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-warning">
                {s.pairs.effectiveDeadlineChanges}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.potentiallyRevocable}</span>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-destructive">
                {s.pairs.potentiallyRevocable}
              </p>
            </div>
            <div className="rounded-lg border px-2.5 py-2">
              <span className="block text-muted-foreground">{p.existingActive}</span>
              <p className="mt-0.5 text-base font-semibold tabular-nums">
                {s.pairs.existingActiveEnrollments}
              </p>
            </div>
          </div>
          {s.pairs.affectedPendingRequests > 0 ? (
            <p className="text-xs text-muted-foreground tabular-nums">
              {p.affectedPendingRequests}:{" "}
              <span className="font-semibold text-foreground">
                {s.pairs.affectedPendingRequests}
              </span>
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{p.pairsHelper}</p>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold">{p.protectionHeading}</p>
            <p className="text-xs text-muted-foreground">{p.protectionHelper}</p>
          </div>
          {nonZeroProtections.length < protectionEntries.length ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowAllProtections((prev) => !prev)}
            >
              {showAllProtections ? (
                <>
                  <ChevronUp aria-hidden="true" />
                  {p.hideZeroProtections}
                </>
              ) : (
                <>
                  <ChevronDown aria-hidden="true" />
                  {p.showAllProtections}
                </>
              )}
            </Button>
          ) : null}
        </div>

        {s.pairs.potentiallyRevocable === 0 &&
        s.pairs.protectedByLearning === 0 &&
        s.pairs.protectedByOtherValidSource === 0 &&
        s.pairs.protectedByLegacyUnknown === 0 ? (
          <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{p.noRevocableHint}</span>
          </div>
        ) : null}

        {visibleProtections.length > 0 ? (
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">{p.protectionRevokeScopeNote}</p>
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {visibleProtections.map((entry) => (
                <div
                  key={entry.key}
                  className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                >
                  <span className="text-muted-foreground">{entry.label}</span>
                  <span className="font-semibold tabular-nums">{entry.count}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {breakdownEntries.length > 0 ? (
          <div className="space-y-1.5 border-t pt-2.5">
            <p className="text-xs text-muted-foreground">{p.protectionAllAffectedNote}</p>
            <div className="flex flex-wrap gap-1.5">
              {breakdownEntries.map(([category, count]) => (
                <Badge key={category} variant="secondary" className="tabular-nums">
                  {p.protections[category]}: {count}
                </Badge>
              ))}
            </div>
          </div>
        ) : null}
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

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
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
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground sm:w-72"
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
          emptyTitle={p.emptyItems}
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
                    {itemsResource.data.items.map((item) => {
                      const extraReasons = item.protectionReasons.filter(
                        (reason) =>
                          reason !== item.primaryProtectionCategory &&
                          reason in p.protections,
                      );
                      const deadlineDirection = item.effectiveDeadlineChanged
                        ? getDeadlineDirection(item.currentDueAt, item.proposedDueAt)
                        : null;
                      return (
                        <TableRow key={`${item.userId}:${item.courseId}`}>
                          <TableCell className="min-w-36">
                            <p className="font-medium">
                              {item.user ? userName(item.user) : item.userId}
                            </p>
                            {item.user?.employeeCode ? (
                              <p className="text-xs text-muted-foreground">
                                {item.user.employeeCode}
                              </p>
                            ) : item.user?.username ? (
                              <p className="text-xs text-muted-foreground">
                                {item.user.username}
                              </p>
                            ) : null}
                          </TableCell>
                          <TableCell className="min-w-36">
                            <p className="font-medium">
                              {item.course?.title ?? item.courseId}
                            </p>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={OUTCOME_VARIANTS[item.pairOutcome]}
                              dot
                              title={p.outcomes[item.pairOutcome]}
                            >
                              {p.outcomes[item.pairOutcome]}
                            </Badge>
                          </TableCell>
                          <TableCell className="min-w-44 text-xs text-muted-foreground">
                            {item.primaryProtectionCategory ? (
                              <div className="space-y-0.5">
                                <p className="text-foreground">
                                  {p.protections[item.primaryProtectionCategory]}
                                </p>
                                {extraReasons.length > 0 ? (
                                  <p
                                    className="text-[11px] text-muted-foreground"
                                    title={extraReasons
                                      .map(
                                        (r) =>
                                          p.protections[
                                            r as PrimaryProtectionCategory
                                          ],
                                      )
                                      .join(", ")}
                                  >
                                    +
                                    {extraReasons
                                      .map(
                                        (r) =>
                                          p.protections[
                                            r as PrimaryProtectionCategory
                                          ],
                                      )
                                      .join(", ")}
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <span>—</span>
                            )}
                          </TableCell>
                          <TableCell className="min-w-44 text-xs tabular-nums">
                            {item.effectiveDeadlineChanged ? (
                              <div className="space-y-0.5">
                                {deadlineDirection ? (
                                  <Badge variant="outline" className="text-[11px]">
                                    {p.deadlineStatus[deadlineDirection]}
                                  </Badge>
                                ) : null}
                                <p className="text-muted-foreground">
                                  {p.deadlineStatus.previousPrefix}{" "}
                                  {formatPreviewDate(item.currentDueAt, intlTag)}
                                </p>
                                <p className="font-medium text-foreground">
                                  {p.deadlineStatus.proposedPrefix}{" "}
                                  {formatPreviewDate(item.proposedDueAt, intlTag)}
                                </p>
                              </div>
                            ) : (
                              <span>{formatPreviewDate(item.proposedDueAt, intlTag)}</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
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
                summaryFormatter={p.paginationSummary}
              />
            </>
          ) : null}
        </EnterpriseState>
      </div>
    </div>
  );
}
