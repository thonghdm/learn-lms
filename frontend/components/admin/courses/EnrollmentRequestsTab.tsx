"use client";
import { isAxiosError } from "axios";
import { useSession } from "next-auth/react";
import { useState } from "react";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource, useDebouncedValue } from "@/hooks/useAdminResource";
import { useBuilderMutation, useListPage } from "@/hooks/useCourseBuilder";
import { requestStatuses } from "@/lib/admin-course-builder";
import { userName } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  EnrollmentRequest,
  PageResponse,
} from "@/types/admin-course-builder";
import { TextAreaField } from "./builder/BuilderUI";
export function EnrollmentRequestsTab() {
  const { data } = useSession();
  return (
    <RequestList
      key={JSON.stringify([data?.user?.id, data?.accessTokenExpires])}
    />
  );
}

function RequestList() {
  const { t, intlTag } = useLocale();
  const r = t.enrollmentRequests;
  const list = useListPage();
  const search = useDebouncedValue(list.search);
  const [status, setStatus] = useState("PENDING");
  const [review, setReview] = useState<{
    request: EnrollmentRequest;
    action: "approve" | "reject";
  } | null>(null);
  const [note, setNote] = useState("");
  const { busy, run } = useBuilderMutation();
  const resource = useAdminResource<PageResponse<EnrollmentRequest>>(
    `/admin/enrollment-requests?${new URLSearchParams({ status, search, page: String(list.page), pageSize: String(list.pageSize) })}`,
    { keepPreviousData: true },
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          className="min-w-48 flex-1"
          type="search"
          aria-label={r.search}
          placeholder={r.search}
          value={list.search}
          onChange={(e) => list.setSearch(e.target.value)}
        />
        <EnterpriseSelect
          aria-label={t.common.admin.status}
          value={status}
          onValueChange={(v) => {
            setStatus(v);
            list.setPage(1);
          }}
          options={[
            { value: "ALL", label: t.common.admin.all },
            ...requestStatuses.map((value) => ({
              value,
              label: r.statuses[value],
            })),
          ]}
        />
      </div>
      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={5}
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
                    <TableHead>{r.learner}</TableHead>
                    <TableHead>{r.target}</TableHead>
                    <TableHead>{t.common.admin.status}</TableHead>
                    <TableHead>{r.reviewer}</TableHead>
                    <TableHead>{t.common.admin.actions}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell>
                        <p className="font-medium">{userName(request.user)}</p>
                        <p className="text-xs text-muted-foreground">
                          {request.user.email}
                        </p>
                      </TableCell>
                      <TableCell className="min-w-48">
                        <p>
                          {request.course?.title ??
                            request.program?.title ??
                            t.common.admin.none}
                        </p>
                        {request.reason ? (
                          <p className="max-w-xs break-words text-xs text-muted-foreground">
                            {r.reason}: {request.reason}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            request.status === "PENDING"
                              ? "bg-warning-soft text-warning"
                              : "bg-muted text-muted-foreground"
                          }
                        >
                          {r.statuses[request.status]}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <p>
                          {request.reviewer
                            ? userName(request.reviewer)
                            : t.common.admin.none}
                        </p>
                        {request.reviewedAt ? (
                          <p className="whitespace-nowrap text-xs text-muted-foreground">
                            {new Intl.DateTimeFormat(intlTag, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            }).format(new Date(request.reviewedAt))}
                          </p>
                        ) : null}
                        <p className="max-w-xs break-words text-xs text-muted-foreground">
                          {request.reviewNote}
                        </p>
                      </TableCell>
                      <TableCell>
                        {request.status === "PENDING" ? (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              onClick={() => {
                                setNote("");
                                setReview({ request, action: "approve" });
                              }}
                            >
                              {r.approve}
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                setNote("");
                                setReview({ request, action: "reject" });
                              }}
                            >
                              {r.reject}
                            </Button>
                          </div>
                        ) : null}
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
        open={review !== null}
        onOpenChange={(open) => !open && !busy && setReview(null)}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault();
          }}
          closeLabel={t.common.admin.close}
        >
          <DialogHeader>
            <DialogTitle>
              {review?.action === "approve" ? r.approveTitle : r.rejectTitle}
            </DialogTitle>
            <DialogDescription>{r.reviewHint}</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!review || busy) return;
              let stale = false;
              const saved = await run(() =>
                api
                  .post(
                    `/admin/enrollment-requests/${review.request.id}/${review.action}`,
                    { reviewNote: note },
                  )
                  .catch((error: unknown) => {
                    stale =
                      isAxiosError(error) &&
                      [404, 409].includes(error.response?.status ?? 0);
                    throw error;
                  }),
              );
              if (saved || stale) setReview(null);
              if (saved && resource.data?.items.length === 1 && list.page > 1)
                list.setPage(list.page - 1);
              else resource.reload();
            }}
          >
            <p className="text-sm font-medium">
              {review ? userName(review.request.user) : null}
            </p>
            <TextAreaField
              label={r.reviewNote}
              maxLength={10000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={busy}
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setReview(null)}
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading
                type="submit"
                loading={busy}
                loadingText={t.common.loading.saving}
              >
                {review?.action === "approve" ? r.approve : r.reject}
              </ButtonLoading>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
