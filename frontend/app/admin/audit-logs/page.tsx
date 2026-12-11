"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Download, RefreshCw, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import {
  AdminPageHeader,
  TableSkeleton,
  TableSurface,
  getErrorMessage,
} from "@/components/admin/admin-ui";
import { AdminPagination } from "@/components/admin/shared/AdminPagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select-field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";

interface AuditLogRow {
  id: string;
  actorEmail: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  resourceName: string | null;
  source: "HTTP" | "ANONYMOUS" | "SYSTEM";
  ipAddress: string | null;
  status: "SUCCESS" | "FAILED";
  errorMessage: string | null;
  createdAt: string;
}

interface AuditLogsResponse {
  items: AuditLogRow[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  distinctActions: string[];
}

const emptyFilters = {
  startDate: "",
  endDate: "",
  action: "ALL",
  status: "ALL",
  actorEmail: "",
  source: "ALL",
  resourceType: "",
  resourceName: "",
  search: "",
};

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export default function AdminAuditLogsPage() {
  return (
    <Suspense>
      <AuditLogsContent />
    </Suspense>
  );
}
function AuditLogsContent() {
  const searchParams = useSearchParams();
  const action = searchParams.get("action") || "ALL";
  const status = ["SUCCESS", "FAILED"].includes(
    searchParams.get("status") || "",
  )
    ? searchParams.get("status")!
    : "ALL";
  return (
    <AuditLogTable
      key={action + ":" + status}
      urlAction={action}
      urlStatus={status}
    />
  );
}
function AuditLogTable({
  urlAction,
  urlStatus,
}: {
  urlAction: string;
  urlStatus: string;
}) {
  const { t } = useLocale();
  const dict = t.auditLogs;

  const [draftFilters, setDraftFilters] = useState({
    ...emptyFilters,
    action: urlAction,
    status: urlStatus,
  });
  const [appliedFilters, setAppliedFilters] = useState({
    ...emptyFilters,
    action: urlAction,
    status: urlStatus,
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<AuditLogRow[]>([]);
  const [distinctActions, setDistinctActions] = useState<string[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buildParams = useCallback(
    (
      filters: typeof emptyFilters,
      targetPage: number,
      targetPageSize: number,
    ) => {
      const params: Record<string, string | number> = {
        page: targetPage,
        pageSize: targetPageSize,
      };
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;
      if (filters.action !== "ALL") params.action = filters.action;
      if (filters.status !== "ALL") params.status = filters.status;
      if (filters.actorEmail.trim())
        params.actorEmail = filters.actorEmail.trim();
      if (filters.source !== "ALL") params.source = filters.source;
      if (filters.resourceType.trim())
        params.resourceType = filters.resourceType.trim();
      if (filters.resourceName.trim())
        params.resourceName = filters.resourceName.trim();
      if (filters.search.trim()) params.search = filters.search.trim();
      return params;
    },
    [],
  );

  const fetchLogs = useCallback(
    async (showSkeleton = true) => {
      if (showSkeleton) setLoading(true);
      setError(null);
      try {
        const res = await api.get<AuditLogsResponse>("/admin/audit-logs", {
          params: buildParams(appliedFilters, page, pageSize),
        });
        setItems(res.data.items);
        setPagination(res.data.pagination);
        setDistinctActions(res.data.distinctActions);
      } catch (err) {
        setError(getErrorMessage(err, t, dict.table.loadFailed));
      } finally {
        setLoading(false);
      }
    },
    [appliedFilters, page, pageSize, buildParams, dict.table.loadFailed, t],
  );

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const handleClear = () => {
    setDraftFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    setPage(1);
  };

  const handleExportCsv = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await api.get<string>("/admin/audit-logs/export.csv", {
        params: buildParams(appliedFilters, 1, 5000),
        responseType: "text",
      });
      const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "audit-logs.csv";
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err, t, dict.table.loadFailed));
    } finally {
      setExporting(false);
    }
  };

  const from =
    pagination.total === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const to = Math.min(pagination.total, pagination.page * pagination.pageSize);

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={dict.title}
        description={dict.description}
        action={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchLogs(false)}
            >
              <RefreshCw aria-hidden="true" className="size-3.5" />
              {dict.refresh}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
            >
              <Download aria-hidden="true" className="size-3.5" />
              {dict.exportCsv}
            </Button>
          </div>
        }
      />

      {/* Filter Panel matching Figure 5.31 */}
      <form onSubmit={handleApply} className="surface space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label
              htmlFor="audit-start-date"
              className="text-xs text-muted-foreground"
            >
              {dict.filters.startDate}
            </Label>
            <Input
              id="audit-start-date"
              type="date"
              value={draftFilters.startDate}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  startDate: e.target.value,
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="audit-end-date"
              className="text-xs text-muted-foreground"
            >
              {dict.filters.endDate}
            </Label>
            <Input
              id="audit-end-date"
              type="date"
              value={draftFilters.endDate}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  endDate: e.target.value,
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {dict.filters.action}
            </Label>
            <SelectField
              aria-label={dict.filters.action}
              value={draftFilters.action}
              onValueChange={(val) =>
                setDraftFilters((prev) => ({ ...prev, action: val }))
              }
              options={[
                { value: "ALL", label: dict.filters.actionAll },
                ...Array.from(
                  new Set([
                    ...distinctActions,
                    ...(urlAction !== "ALL" ? [urlAction] : []),
                  ]),
                ).map((action) => ({ value: action, label: action })),
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {dict.filters.status}
            </Label>
            <SelectField
              aria-label={dict.filters.status}
              value={draftFilters.status}
              onValueChange={(val) =>
                setDraftFilters((prev) => ({ ...prev, status: val }))
              }
              options={[
                { value: "ALL", label: dict.filters.statusAll },
                { value: "SUCCESS", label: dict.filters.statusSuccess },
                { value: "FAILED", label: dict.filters.statusFailed },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="audit-actor"
              className="text-xs text-muted-foreground"
            >
              {dict.filters.actorEmail}
            </Label>
            <Input
              id="audit-actor"
              value={draftFilters.actorEmail}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  actorEmail: e.target.value,
                }))
              }
              placeholder={dict.filters.actorEmailPlaceholder}
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {dict.filters.source}
            </Label>
            <SelectField
              aria-label={dict.filters.source}
              value={draftFilters.source}
              onValueChange={(val) =>
                setDraftFilters((prev) => ({ ...prev, source: val }))
              }
              options={[
                { value: "ALL", label: dict.filters.sourceAll },
                { value: "HTTP", label: "HTTP" },
                { value: "ANONYMOUS", label: "ANONYMOUS" },
                { value: "SYSTEM", label: "SYSTEM" },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="audit-resource-type"
              className="text-xs text-muted-foreground"
            >
              {dict.filters.resourceType}
            </Label>
            <Input
              id="audit-resource-type"
              value={draftFilters.resourceType}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  resourceType: e.target.value,
                }))
              }
              placeholder={dict.filters.resourceTypePlaceholder}
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="audit-resource-name"
              className="text-xs text-muted-foreground"
            >
              {dict.filters.resourceName}
            </Label>
            <Input
              id="audit-resource-name"
              value={draftFilters.resourceName}
              onChange={(e) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  resourceName: e.target.value,
                }))
              }
              placeholder={dict.filters.resourceNamePlaceholder}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="audit-search"
            className="text-xs text-muted-foreground"
          >
            {dict.filters.search}
          </Label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="audit-search"
              value={draftFilters.search}
              onChange={(e) =>
                setDraftFilters((prev) => ({ ...prev, search: e.target.value }))
              }
              placeholder={dict.filters.searchPlaceholder}
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {dict.filters.searchHint}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClear}
          >
            <RotateCcw aria-hidden="true" className="size-3.5" />
            {dict.filters.clear}
          </Button>
          <Button type="submit" size="sm">
            <Search aria-hidden="true" className="size-3.5" />
            {dict.filters.apply}
          </Button>
        </div>
      </form>

      {loading ? (
        <TableSkeleton label={dict.table.loading} columns={7} />
      ) : error ? (
        <ErrorState
          title={dict.table.errorTitle}
          message={error}
          onRetry={() => void fetchLogs()}
        />
      ) : (
        <>
          <TableSurface>
            <Table>
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead>{dict.table.time}</TableHead>
                  <TableHead>{dict.table.actor}</TableHead>
                  <TableHead>{dict.table.action}</TableHead>
                  <TableHead>{dict.table.resource}</TableHead>
                  <TableHead>{dict.table.source}</TableHead>
                  <TableHead>{dict.table.ip}</TableHead>
                  <TableHead>{dict.table.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="py-10 text-center text-sm text-muted-foreground"
                    >
                      {dict.table.empty}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {formatTimestamp(row.createdAt)}
                      </TableCell>
                      <TableCell
                        title={row.actorEmail || undefined}
                        className="max-w-44 truncate text-sm text-foreground"
                      >
                        {row.actorEmail || "—"}
                      </TableCell>
                      <TableCell
                        title={row.action}
                        className="max-w-48 truncate font-mono text-xs font-medium text-foreground"
                      >
                        {row.action}
                      </TableCell>
                      <TableCell className="max-w-52 whitespace-normal text-xs">
                        <p
                          title={row.resourceName || undefined}
                          className="truncate font-medium text-foreground"
                        >
                          {row.resourceName || "—"}
                        </p>
                        <p
                          title={`${row.resourceType}${row.resourceId ? ` · ${row.resourceId}` : ""}`}
                          className="truncate text-muted-foreground"
                        >
                          {row.resourceType}
                          {row.resourceId ? ` · ${row.resourceId}` : ""}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {row.source}
                      </TableCell>
                      <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                        {row.ipAddress || "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          variant={
                            row.status === "SUCCESS" ? "success" : "destructive"
                          }
                        >
                          {row.status === "SUCCESS"
                            ? dict.filters.statusSuccess
                            : dict.filters.statusFailed}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </TableSurface>

          <AdminPagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
            rowsPerPageLabel={dict.table.rowsPerPage}
            summaryText={dict.table.summary(from, to, pagination.total)}
            previousLabel={dict.table.previous}
            nextLabel={dict.table.next}
            pageSizeOptions={[20, 50, 100]}
          />
        </>
      )}
    </div>
  );
}
