"use client";
import { useState } from "react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from "@/components/admin/shared/EnterpriseUI";
import {
  Metric,
  ExportButton,
  type CopyKey,
} from "@/components/admin/overview/OverviewPrimitives";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useLocale } from "@/lib/i18n/use-locale";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import type { EmailLogsResponse, EmailLog } from "@/types/admin-overview-logs";
const initial = {
  startDate: "",
  endDate: "",
  kind: "",
  status: "",
  deliveryStatus: "",
  recipient: "",
};
export default function AdminEmailLogsPage() {
  const { t, intlTag } = useLocale(),
    d = t.overviewLogs;
  const [draft, setDraft] = useState(initial),
    [filters, setFilters] = useState(initial);
  const [page, setPage] = useState(1),
    [pageSize, setSize] = useState(20);
  const [uncertainConfirmRow, setUncertainConfirmRow] =
    useState<EmailLog | null>(null);
  const { isBusy, runKeyed } = useKeyedBusy();
  const filterParams = new URLSearchParams(filters);
  for (const [key, value] of [...filterParams])
    if (!value) filterParams.delete(key);
  const params = new URLSearchParams(filterParams);
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  const resource = useAdminResource<EmailLogsResponse>(
    "/admin/email-logs?" + params.toString(),
    { keepPreviousData: true },
  );
  const executeRetry = (row: EmailLog, acknowledgeDuplicateRisk = false) =>
    runKeyed(row.id, async () => {
      try {
        await api.post(
          "/admin/email-logs/" + encodeURIComponent(row.id) + "/retry",
          acknowledgeDuplicateRisk ? { acknowledgeDuplicateRisk: true } : {},
        );
        toast.success(d.retrySuccess);
        resource.reload();
      } catch (e) {
        toast.error(
          isAxiosError(e) && e.response?.status === 409
            ? d.retryConflict
            : enterpriseError(e, t),
        );
        resource.reload();
      }
    });
  const handleRetryClick = (row: EmailLog) => {
    if (row.lastError?.includes("DELIVERY_UNCERTAIN")) {
      setUncertainConfirmRow(row);
      return;
    }
    void executeRetry(row, false);
  };
  const update = (key: keyof typeof initial, v: string) =>
    setDraft((old) => ({ ...old, [key]: v }));
  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={d.emailTitle}
        action={
          <div className="flex gap-2">
            <ButtonLoading loading={resource.loading} loadingText={t.common.loading.refreshing} variant="outline" onClick={resource.reload}>
              {d.refresh}
            </ButtonLoading>
            <ExportButton
              url={"/admin/email-logs/export.csv?" + filterParams.toString()}
              filename="email-logs.csv"
            />
          </div>
        }
      />
      <p className="rounded-lg border border-primary/25 bg-primary/5 p-4 text-sm leading-6">
        {d.emailHint}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setFilters({ ...draft });
        }}
        className="surface grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3"
      >
        {(["startDate", "endDate", "kind", "recipient"] as const).map((key) => (
          <div className="space-y-2" key={key}>
            <Label htmlFor={"email-" + key}>{d[key]}</Label>
            <Input
              id={"email-" + key}
              type={key.endsWith("Date") ? "date" : "text"}
              max={key === "startDate" ? draft.endDate || undefined : undefined}
              min={key === "endDate" ? draft.startDate || undefined : undefined}
              value={draft[key]}
              onChange={(e) => update(key, e.target.value)}
            />
          </div>
        ))}
        {(["status", "deliveryStatus"] as const).map((key) => (
          <div className="space-y-2" key={key}>
            <Label htmlFor={"email-" + key}>{d[key]}</Label>
            <EnterpriseSelect
              id={"email-" + key}
              aria-label={d[key]}
              value={draft[key] || "ALL"}
              onValueChange={(v) => update(key, v === "ALL" ? "" : v)}
              options={[
                { value: "ALL", label: d.all },
                ...(key === "status"
                  ? [
                      "pending",
                      "sending",
                      "sent",
                      "failed",
                      "cancelled",
                      "disabled",
                    ]
                  : ["delivered", "bounced", "complained"]
                ).map((v) => ({ value: v, label: d[v as CopyKey] })),
              ]}
            />
          </div>
        ))}
        <div className="flex gap-2 sm:col-span-2 lg:col-span-3">
          <Button type="submit">{d.apply}</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDraft(initial);
              setFilters(initial);
              setPage(1);
            }}
          >
            {d.clear}
          </Button>
        </div>
      </form>
      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={9}
        error={resource.error}
        retry={resource.reload}
      >
        {resource.data && (
          <>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {(["sent", "failed", "delivered", "bounced"] as const).map(
                (k) => (
                  <Metric
                    key={k}
                    label={d[k]}
                    value={resource.data!.summary[k]}
                  />
                ),
              )}
            </dl>
            <div className="surface overflow-x-auto p-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    {(
                      [
                        "recipient",
                        "subject",
                        "kind",
                        "status",
                        "deliveryStatus",
                        "smtpResponse",
                        "attempts",
                        "createdAt",
                        "retry",
                      ] as const
                    ).map((k) => (
                      <TableHead key={k} className="whitespace-nowrap">
                        {d[k]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resource.data.items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>{row.recipient}</TableCell>
                      <TableCell className="min-w-40">{row.subject}</TableCell>
                      <TableCell>{row.kind}</TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {d[row.emailStatus] ?? d.unknown}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {row.deliveryStatus
                            ? d[row.deliveryStatus]
                            : d.unknown}
                        </Badge>
                      </TableCell>
                      <TableCell className="max-w-80 whitespace-pre-wrap break-words">
                        {row.lastError?.includes("DELIVERY_UNCERTAIN") ? (
                          <Badge
                            variant="outline"
                            className="mb-1 mr-1.5 border-warning/40 bg-warning-soft text-warning"
                          >
                            {d.uncertainDelivery}
                          </Badge>
                        ) : null}
                        {row.smtpResponse || row.lastError || d.unknown}
                      </TableCell>
                      <TableCell>{row.attempts}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {new Date(row.createdAt).toLocaleString(intlTag)}
                      </TableCell>
                      <TableCell>
                        {resource.data?.canRetry &&
                          resource.data?.emailEnabled &&
                          row.emailStatus === "failed" && (
                            <ButtonLoading
                              loading={isBusy(row.id)}
                              variant="outline"
                              size="sm"
                              onClick={() => handleRetryClick(row)}
                            >
                              {d.retry}
                            </ButtonLoading>
                          )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {!resource.data.items.length && (
                <p
                  role="status"
                  className="py-8 text-center text-muted-foreground"
                >
                  {d.noData}
                </p>
              )}
              <EnterprisePagination
                disabled={resource.loading}
                pagination={resource.data.pagination}
                onPage={setPage}
                onSize={(v) => {
                  setSize(v);
                  setPage(1);
                }}
              />
            </div>
          </>
        )}
      </EnterpriseState>
      <ConfirmActionDialog
        open={Boolean(uncertainConfirmRow)}
        onOpenChange={(open) => {
          if (!open) setUncertainConfirmRow(null);
        }}
        title={d.uncertainRetryTitle}
        description={d.uncertainRetryDescription}
        confirmLabel={d.uncertainRetryConfirm}
        cancelLabel={t.common.admin.cancel}
        destructive
        onConfirm={async () => {
          if (!uncertainConfirmRow) return;
          const target = uncertainConfirmRow;
          setUncertainConfirmRow(null);
          await executeRetry(target, true);
        }}
      />
    </div>
  );
}
