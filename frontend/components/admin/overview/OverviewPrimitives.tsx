"use client";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n/use-locale";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { downloadCsv, enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import type { Messages } from "@/lib/i18n/types";
import type { MultiName } from "@/types/admin-overview-logs";
export type CopyKey = Exclude<
  keyof Messages["overviewLogs"],
  "days" | "headline"
>;
export function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
export function Bars({
  label,
  rows,
}: {
  label: string;
  rows: { label: string; value: number }[];
}) {
  const { intlTag } = useLocale();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2" role="group" aria-label={label}>
      {rows.map((r, i) => (
        <div key={i} className="space-y-1">
          <div className="flex justify-between gap-2 text-xs">
            <span className="truncate">{r.label}</span>
            <span>
              {r.value.toLocaleString(intlTag, { maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded bg-muted">
            <div
              className="h-full bg-primary"
              style={{ width: (100 * r.value) / max + "%" }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
export function ExportButton({
  url,
  filename = "report.csv",
}: {
  url: string;
  filename?: string;
}) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.get<Blob>(url, { responseType: "blob" });
      downloadCsv(r.data, filename);
    } catch (e) {
      toast.error(enterpriseError(e, t));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button variant="outline" disabled={busy} onClick={() => void run()}>
      {t.overviewLogs.exportCsv}
    </Button>
  );
}
export function DataTable({
  rows,
  columns,
}: {
  rows: Record<string, unknown>[];
  columns: CopyKey[];
}) {
  const { t, locale, intlTag } = useLocale();
  const d = t.overviewLogs;
  function value(key: CopyKey, v: unknown): ReactNode {
    if (v === null || v === undefined) return d.unknown;
    if (key === "unitNameI18n") return resolveMultiLang(v as MultiName, locale);
    if (typeof v === "boolean")
      return key === "completed"
        ? v
          ? d.COMPLETED
          : d.IN_PROGRESS
        : v
          ? d.PASSED
          : d.FAILED;
    if (typeof v === "number")
      return v.toLocaleString(intlTag, { maximumFractionDigits: 2 });
    if (["submittedAt", "createdAt"].includes(key))
      return new Date(String(v)).toLocaleString(intlTag);
    if (
      ["status", "enrollmentType", "emailStatus", "deliveryStatus"].includes(
        key,
      )
    )
      return d[String(v) as CopyKey] ?? d.unknown;
    return String(v);
  }
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c) => (
              <TableHead key={c} className="whitespace-nowrap">
                {d[c]}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow
              key={
                String(r.id ?? r.enrollmentId ?? r.unitId ?? i) +
                String(r.chapterId ?? "")
              }
            >
              {columns.map((c) => (
                <TableCell key={c}>
                  {value(
                    c,
                    c === "averageRating" ? (r[c] ?? r.rating) : r[c],
                  )}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
