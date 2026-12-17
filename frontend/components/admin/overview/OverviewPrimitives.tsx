"use client";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { ButtonLoading } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useLocale } from "@/lib/i18n/use-locale";
import { formatBusinessTimestamp } from "@/lib/business-timezone";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { downloadCsv, enterpriseError } from "@/lib/admin-enterprise";
import { extractFilename } from "@/lib/blob-utils";
import api from "@/lib/api";
import type { Messages } from "@/lib/i18n/types";
import type { MultiName } from "@/types/admin-overview-logs";
export type CopyKey = {
  [K in keyof Messages["overviewLogs"]]: Messages["overviewLogs"][K] extends string
    ? K
    : never;
}[keyof Messages["overviewLogs"]];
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
  variant = "default",
  size = "default",
}: {
  url: string;
  filename?: string;
  variant?: "default" | "outline" | "secondary";
  size?: "default" | "sm";
}) {
  const { t } = useLocale();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const r = await api.get<Blob>(url, {
        responseType: "blob",
        timeout: 60000,
      });
      const contentType = String(
        r.headers["content-type"] || "",
      ).toLowerCase();
      if (!contentType.includes("text/csv")) {
        throw new Error(t.common.admin.failed);
      }
      const resolvedFilename = extractFilename(
        r.headers["content-disposition"],
        filename,
      );
      downloadCsv(r.data, resolvedFilename);
    } catch (e) {
      toast.error(
        isAxiosError(e) && e.response?.status === 413
          ? t.overviewLogs.csvExportLimit
          : enterpriseError(e, t),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <ButtonLoading
      type="button"
      variant={variant}
      size={size}
      loading={busy}
      loadingText={t.common.loading.exporting}
      onClick={() => void run()}
    >
      <Download aria-hidden="true" className="size-4" />
      {t.overviewLogs.exportCsv}
    </ButtonLoading>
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
    if (key === "unitNameI18n" || key === "orgUnitName")
      return v && typeof v === "object"
        ? resolveMultiLang(v as MultiName, locale)
        : d.unknown;
    if (key === "progress" && typeof v === "number") {
      const progress = Math.min(100, Math.max(0, v));
      const tone =
        progress === 100
          ? "bg-success"
          : progress > 0
            ? "bg-info"
            : "bg-muted-foreground/40";
      return (
        <div className="min-w-24 space-y-1">
          <div
            aria-label={d.progress}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={progress}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
            role="progressbar"
          >
            <div
              className={`h-full rounded-full ${tone}`}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-xs tabular-nums">{progress}%</span>
        </div>
      );
    }
    if (typeof v === "boolean")
      return key === "passed" ? (
        <Badge
          variant={v ? "success" : "destructive"}
          dot
        >
          {v ? d.PASSED : d.FAILED}
        </Badge>
      ) : key === "completed" ? (
        v ? (
          d.COMPLETED
        ) : (
          d.IN_PROGRESS
        )
      ) : v ? (
        d.PASSED
      ) : (
        d.FAILED
      );
    if (key === "watchTime" && typeof v === "number") {
      if (v <= 0) return `0 ${d.minutes}`;
      if (v < 60) return `${Math.round(v)}s`;
      return `${Math.round(v / 60).toLocaleString(intlTag)} ${d.minutes}`;
    }
    if (typeof v === "number")
      return v.toLocaleString(intlTag, { maximumFractionDigits: 2 });
    if (["submittedAt", "createdAt"].includes(key))
      return formatBusinessTimestamp(String(v));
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
                String(r.id ?? r.enrollmentId ?? r.unitId ?? `row-${i}`) +
                String(r.chapterId ?? "") +
                `-${i}`
              }
            >
              {columns.map((c) => {
                const raw = c === "averageRating" ? (r[c] ?? r.rating) : r[c];
                const rendered = value(c, raw);
                const isWideText = [
                  "courseTitle",
                  "chapterTitle",
                  "assessmentTitle",
                ].includes(c);
                const isMidText = ["email", "orgUnitName", "username"].includes(
                  c,
                );
                const titleText =
                  typeof rendered === "string" ? rendered : undefined;
                return (
                  <TableCell
                    key={c}
                    title={titleText}
                    className={
                      isWideText
                        ? "max-w-52 truncate"
                        : isMidText
                          ? "max-w-40 truncate"
                          : "whitespace-nowrap"
                    }
                  >
                    {rendered}
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
