"use client";

import { useState } from "react";
import { RotateCcw, Search, ShieldCheck, XCircle } from "lucide-react";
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
import { useListPage } from "@/hooks/useCourseBuilder";
import api from "@/lib/api";
import { classifyApiError } from "@/lib/api-error";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  AdminEnrollmentItem,
  PageResponse,
} from "@/types/admin-course-builder";

export function EnrollmentsTab() {
  const { t } = useLocale();
  const m = t.courseAssignments.enrollments;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [reasonFilter, setReasonFilter] = useState<string>("");
  const [cancelling, setCancelling] = useState<AdminEnrollmentItem | null>(
    null,
  );
  const [reactivating, setReactivating] =
    useState<AdminEnrollmentItem | null>(null);
  const [actionReason, setActionReason] = useState("");
  const [offlineConsent, setOfflineConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
  });
  if (search) params.set("search", search);
  if (statusFilter) params.set("status", statusFilter);
  if (reasonFilter) params.set("cancellationReason", reasonFilter);

  const resource = useAdminResource<PageResponse<AdminEnrollmentItem>>(
    `/admin/enrollments?${params}`,
    { keepPreviousData: true },
  );

  const openCancel = (item: AdminEnrollmentItem) => {
    setCancelling(item);
    setActionReason("");
    setOfflineConsent(false);
    setActionError(null);
  };

  const openReactivate = (item: AdminEnrollmentItem) => {
    setReactivating(item);
    setActionReason("");
    setActionError(null);
  };

  const handleCancelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelling || busy || !actionReason.trim()) return;
    if (cancelling.registeredOfflineSessionIds.length > 0 && !offlineConsent) {
      return;
    }
    setBusy(true);
    setActionError(null);
    try {
      await api.post(`/admin/enrollments/${cancelling.id}/cancel`, {
        reason: actionReason.trim(),
        expectedUpdatedAt: cancelling.updatedAt,
        offlineSeatConsent:
          cancelling.registeredOfflineSessionIds.length > 0
            ? offlineConsent
            : false,
      });
      toast.success(m.cancelledToast);
      setCancelling(null);
      await resource.reload();
    } catch (error) {
      const classified = classifyApiError(error);
      setActionError(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setBusy(false);
    }
  };

  const handleReactivateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reactivating || busy || !actionReason.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.post(`/admin/enrollments/${reactivating.id}/reactivate`, {
        reason: actionReason.trim(),
        expectedUpdatedAt: reactivating.updatedAt,
      });
      toast.success(m.reactivatedToast);
      setReactivating(null);
      await resource.reload();
    } catch (error) {
      const classified = classifyApiError(error);
      setActionError(classified.serverMessage || t.common.loading.errorTitle);
    } finally {
      setBusy(false);
    }
  };

  const displayName = (u: AdminEnrollmentItem["user"]) => {
    const full = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
    return full || u.username;
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{m.title}</h2>
        <p className="text-sm text-muted-foreground">{m.description}</p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search
            className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={list.search}
            onChange={(e) => list.setSearch(e.target.value)}
            placeholder={m.searchPlaceholder}
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            list.setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">{m.allStatuses}</option>
          <option value="ACTIVE">{m.activeStatus}</option>
          <option value="CANCELLED">{m.cancelledStatus}</option>
        </select>
        <select
          value={reasonFilter}
          onChange={(e) => {
            setReasonFilter(e.target.value);
            list.setPage(1);
          }}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">{m.allReasons}</option>
          {(
            [
              "ADMIN_MANUAL",
              "SMART_REVOKE",
              "LEARNER_SELF",
              "LEGACY_UNKNOWN",
            ] as const
          ).map((r) => (
            <option key={r} value={r}>
              {m.reasons[r]}
            </option>
          ))}
        </select>
      </div>

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={6}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        emptyTitle={m.empty}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{m.columns.learner}</TableHead>
                    <TableHead>{m.columns.course}</TableHead>
                    <TableHead>{m.columns.status}</TableHead>
                    <TableHead>{m.columns.sources}</TableHead>
                    <TableHead>{m.columns.progress}</TableHead>
                    <TableHead className="text-right">
                      {m.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="font-medium">
                          {displayName(item.user)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {item.user.employeeCode || item.user.username}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{item.course.title}</div>
                        <div className="text-xs text-muted-foreground">
                          {item.course.code || item.course.id}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge
                            variant={
                              item.status === "ACTIVE" ? "success" : "secondary"
                            }
                            dot
                          >
                            {item.status === "ACTIVE"
                              ? m.activeStatus
                              : m.cancelledStatus}
                          </Badge>
                          {item.cancellationReason ? (
                            <Badge variant="outline">
                              {m.reasons[item.cancellationReason]}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {item.activeSources.map((src) => (
                            <Badge key={src.id} variant="secondary">
                              {src.sourceType in m.sourceTypes
                                ? m.sourceTypes[
                                    src.sourceType as keyof typeof m.sourceTypes
                                  ]
                                : src.sourceType}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{Math.round(item.progress)}%</span>
                          {item.hasProtectedLearning ? (
                            <Badge variant="outline" title={m.protectedBadge}>
                              <ShieldCheck className="mr-1 size-3" />
                              {m.protectedBadge}
                            </Badge>
                          ) : null}
                          {item.registeredOfflineSessionIds.length > 0 ? (
                            <Badge variant="warning">
                              {m.offlineSeatsBadge(
                                item.registeredOfflineSessionIds.length,
                              )}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {item.status === "ACTIVE" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={item.hasProtectedLearning}
                            onClick={() => openCancel(item)}
                          >
                            <XCircle className="mr-1 size-3.5" />
                            {m.cancelAction}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openReactivate(item)}
                          >
                            <RotateCcw className="mr-1 size-3.5" />
                            {m.reactivateAction}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <EnterprisePagination
              disabled={resource.loading}
              pagination={resource.data.pagination}
              onPage={list.setPage}
              onSize={list.setPageSize}
            />
          </>
        ) : null}
      </EnterpriseState>

      <Dialog
        open={cancelling !== null}
        onOpenChange={(open) => !open && !busy && setCancelling(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{m.cancelTitle}</DialogTitle>
            <DialogDescription>{m.cancelSubtitle}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCancelSubmit} className="space-y-4">
            {actionError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive-soft p-2.5 text-xs text-destructive"
              >
                {actionError}
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="admin-cancel-reason">{m.reasonLabel}</Label>
              <textarea
                id="admin-cancel-reason"
                rows={3}
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder={m.reasonPlaceholder}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            {cancelling && cancelling.registeredOfflineSessionIds.length > 0 ? (
              <label className="flex cursor-pointer items-start gap-2 rounded-md border border-warning/40 bg-warning-soft p-2.5 text-xs text-warning-foreground">
                <input
                  type="checkbox"
                  checked={offlineConsent}
                  onChange={(e) => setOfflineConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  {m.offlineConsentLabel(
                    cancelling.registeredOfflineSessionIds.length,
                  )}
                </span>
              </label>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCancelling(null)}
                disabled={busy}
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading
                type="submit"
                variant="destructive"
                loading={busy}
                disabled={
                  busy ||
                  !actionReason.trim() ||
                  Boolean(
                    cancelling &&
                      cancelling.registeredOfflineSessionIds.length > 0 &&
                      !offlineConsent,
                  )
                }
              >
                {m.confirmCancel}
              </ButtonLoading>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reactivating !== null}
        onOpenChange={(open) => !open && !busy && setReactivating(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{m.reactivateTitle}</DialogTitle>
            <DialogDescription>{m.reactivateSubtitle}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReactivateSubmit} className="space-y-4">
            {actionError ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive-soft p-2.5 text-xs text-destructive"
              >
                {actionError}
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="admin-reactivate-reason">{m.reasonLabel}</Label>
              <textarea
                id="admin-reactivate-reason"
                rows={3}
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                placeholder={m.reasonPlaceholder}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReactivating(null)}
                disabled={busy}
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading
                type="submit"
                loading={busy}
                disabled={busy || !actionReason.trim()}
              >
                {m.confirmReactivate}
              </ButtonLoading>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
