"use client";
import { useRef, useState } from "react";
import { Check, Eye, X } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { controlInteraction } from "@/components/ui/pill-styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TextAreaField } from "@/components/admin/courses/builder/BuilderUI";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useListPage } from "@/hooks/useCourseBuilder";
import { enterpriseError, userName } from "@/lib/admin-enterprise";
import { classifyApiError } from "@/lib/api-error";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  APPROVAL_STATUSES,
  type CertificateApprovalItem,
  type CertificateApprovalsResponse,
} from "@/types/admin-settings";
import { ApprovalCertificatePreview } from "./ApprovalCertificatePreview";

export function CertificateApprovalsPanel() {
  const { t, intlTag } = useLocale();
  const a = t.certificatesAdmin.approvals;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState("ALL");
  const [reviewing, setReviewing] = useState<{
    item: CertificateApprovalItem;
    action: "approve" | "reject";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const params = new URLSearchParams({
    page: String(list.page),
    pageSize: String(list.pageSize),
    search,
    status,
  });
  const resource = useAdminResource<CertificateApprovalsResponse>(
    `/admin/certificates/approvals?${params}`,
    { keepPreviousData: true },
  );

  const handleReview = async () => {
    if (!reviewing || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await api.post(
        `/admin/certificates/approvals/${reviewing.item.id}/${reviewing.action}`,
        { reviewNote: reviewNote.trim() || null },
      );
      toast.success(t.common.admin.saved);
      setReviewing(null);
      setReviewNote("");
      resource.reload();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        toast.error(a.alreadyReviewed);
        setReviewing(null);
        setReviewNote("");
        resource.reload();
      } else {
        const { kind } = classifyApiError(error);
        if (kind === "timeout" || kind === "network") {
          toast.error(t.common.loading.ambiguousOutcome);
          resource.reload();
        } else {
          toast.error(enterpriseError(error, t));
        }
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const statusBadgeClass = (s: CertificateApprovalItem["approvalStatus"]) =>
    s === "APPROVED"
      ? "border-success/30 bg-success-soft text-success"
      : s === "REJECTED"
        ? "border-destructive/30 bg-destructive-soft text-destructive"
        : "border-warning/30 bg-warning-soft text-warning";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {APPROVAL_STATUSES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => {
              setStatus(status === value ? "ALL" : value);
              list.setPage(1);
            }}
            className={`space-y-2 rounded-xl border p-4 text-left ${controlInteraction} ${statusBadgeClass(value)} ${status === value ? "ring-2 ring-current" : "hover:shadow-control-hover motion-safe:hover:not-active:-translate-y-px"}`}
          >
            <span className="block text-sm font-medium">
              {a.statuses[value]}
            </span>
            <strong className="block text-2xl tabular-nums">
              {(resource.data?.counts?.[value] ?? 0).toLocaleString(intlTag)}
            </strong>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          className="min-w-52 flex-1"
          aria-label={a.searchPlaceholder}
          placeholder={a.searchPlaceholder}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={a.columns.status}
          className="w-44"
          value={status}
          onValueChange={(next) => {
            setStatus(next);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: a.allStatuses },
            ...APPROVAL_STATUSES.map((value) => ({
              value,
              label: a.statuses[value],
            })),
          ]}
        />
      </div>

      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={6}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        {resource.data ? (
          <>
            <div className="overflow-hidden rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{a.columns.learner}</TableHead>
                    <TableHead>{a.columns.course}</TableHead>
                    <TableHead>{a.columns.status}</TableHead>
                    <TableHead>{a.columns.issuedAt}</TableHead>
                    <TableHead>{a.columns.note}</TableHead>
                    <TableHead className="text-right">
                      {a.columns.actions}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((item) => {
                    const timestamp = item.reviewedAt ?? item.issuedAt;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="min-w-44">
                          <p className="font-medium">{userName(item.user)}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.user.email}
                          </p>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          <p className="truncate font-medium">
                            {item.courseTitle}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={statusBadgeClass(item.approvalStatus)}
                          >
                            {a.statuses[item.approvalStatus]}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                          {timestamp
                            ? new Intl.DateTimeFormat(intlTag, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              }).format(new Date(timestamp))
                            : t.common.admin.none}
                        </TableCell>
                        <TableCell className="max-w-xs text-sm text-muted-foreground">
                          <p className="line-clamp-2">
                            {item.reviewNote || t.common.admin.none}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="me-2"
                            onClick={() => setPreviewId(item.id)}
                          >
                            <Eye aria-hidden />
                            {t.certificateStudio.preview}
                          </Button>
                          {item.approvalStatus === "PENDING" ? (
                            item.isSelf ? (
                              <span className="text-xs text-warning">
                                {t.teamCenter.cannotSelfReview}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={
                                    resource.data?.certificationsEnabled ===
                                    false
                                  }
                                  onClick={() => {
                                    setReviewNote("");
                                    setReviewing({ item, action: "approve" });
                                  }}
                                >
                                  <Check
                                    aria-hidden="true"
                                    className="size-3.5"
                                  />
                                  {a.approve}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                                  onClick={() => {
                                    setReviewNote("");
                                    setReviewing({ item, action: "reject" });
                                  }}
                                >
                                  <X aria-hidden="true" className="size-3.5" />
                                  {a.reject}
                                </Button>
                              </div>
                            )
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {t.common.admin.none}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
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

      {previewId ? (
        <ApprovalCertificatePreview
          id={previewId}
          onClose={() => setPreviewId(null)}
        />
      ) : null}
      <Dialog
        open={reviewing !== null}
        onOpenChange={(open) => !open && !lock.current && setReviewing(null)}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (lock.current) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (lock.current) event.preventDefault();
          }}
          closeLabel={t.common.admin.close}
          className="sm:max-w-md"
        >
          <DialogHeader>
            <DialogTitle>
              {reviewing?.action === "approve" ? a.approveTitle : a.rejectTitle}
            </DialogTitle>
            <DialogDescription>
              {reviewing
                ? `${userName(reviewing.item.user)} · ${reviewing.item.courseTitle}`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <TextAreaField
            label={a.reviewNoteLabel}
            rows={3}
            maxLength={10000}
            placeholder={a.reviewNotePlaceholder}
            value={reviewNote}
            disabled={busy}
            onChange={(e) => setReviewNote(e.target.value)}
          />

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setReviewing(null)}
            >
              {t.common.admin.cancel}
            </Button>
            <ButtonLoading
              loading={busy}
              loadingText={t.common.loading.saving}
              type="button"
              variant={
                reviewing?.action === "reject" ? "destructive" : "default"
              }
              disabled={busy}
              onClick={() => void handleReview()}
            >
              {reviewing?.action === "approve" ? a.approve : a.reject}
            </ButtonLoading>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
