"use client";
import { useId, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { downloadCsv, enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  IMPORT_MAX_BYTES,
  type QuestionImportCommitResult,
  type QuestionImportPreview,
} from "@/types/admin-assessments";

export function QuestionImportClient() {
  const { t, intlTag } = useLocale();
  const p = t.assessments.importPage;
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [csvText, setCsvText] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [preview, setPreview] = useState<QuestionImportPreview | null>(null);
  const [commitResult, setCommitResult] =
    useState<QuestionImportCommitResult | null>(null);

  const formatInt = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 0 }).format(n);

  const handleFile = async (file: File) => {
    if (file.size > IMPORT_MAX_BYTES) {
      toast.error(p.fileTooLarge);
      return;
    }
    const text = await file.text();
    setFileName(file.name);
    setCsvText(text);
    setPreview(null);
    setCommitResult(null);
  };

  const handleDownloadTemplate = async () => {
    setDownloading(true);
    try {
      const response = await api.get<Blob>("/admin/questions/import-template", {
        responseType: "blob",
      });
      downloadCsv(response.data, "question-import-template.csv");
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setDownloading(false);
    }
  };

  const handlePreview = async () => {
    if (!csvText.trim()) {
      toast.error(p.csvRequired);
      return;
    }
    setPreviewing(true);
    setCommitResult(null);
    try {
      const { data } = await api.post<QuestionImportPreview>(
        "/admin/questions/import/preview",
        { csv: csvText, skipDuplicates },
      );
      setPreview(data);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setPreviewing(false);
    }
  };

  const importableCount = preview
    ? preview.rows.filter(
        (row) => row.valid && (!skipDuplicates || !row.duplicate),
      ).length
    : 0;

  const handleCommit = async () => {
    if (!csvText.trim() || importableCount === 0) return;
    setCommitting(true);
    try {
      const { data } = await api.post<QuestionImportCommitResult>(
        "/admin/questions/import/commit",
        { csv: csvText, skipDuplicates },
      );
      setCommitResult(data);
      toast.success(
        p.resultSummary(data.imported, data.skippedDuplicates, data.failed),
      );
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost">
        <Link href="/admin/assessments?tab=questions">
          <ArrowLeft aria-hidden="true" />
          {p.backToBank}
        </Link>
      </Button>

      <AdminPageHeader
        eyebrow={p.eyebrow}
        title={p.title}
        description={p.description}
        action={
          <Button
            type="button"
            variant="outline"
            disabled={downloading}
            onClick={() => void handleDownloadTemplate()}
          >
            {downloading ? <Spinner /> : <Download aria-hidden="true" />}
            {downloading ? p.downloadingTemplate : p.downloadTemplate}
          </Button>
        }
      />

      <div
        role="alert"
        className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3.5 text-sm text-destructive"
      >
        <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div className="space-y-1">
          <p className="font-semibold">{p.warningTitle}</p>
          <p className="leading-6 opacity-90">{p.warningDescription}</p>
        </div>
      </div>

      <section className={`${panelClass} space-y-5`}>
        <h2 className="text-base font-semibold">{p.uploadHeading}</h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            dragging
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/30"
          }`}
        >
          <Upload aria-hidden="true" className="size-8 text-primary" />
          <div className="space-y-1">
            <p className="font-medium">{p.dropzoneTitle}</p>
            <p className="text-xs text-muted-foreground">{p.dropzoneHint}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileSpreadsheet aria-hidden="true" />
            {p.chooseFile}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label={p.chooseFile}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleFile(file);
            }}
          />
        </div>

        {fileName ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
            <span className="truncate font-medium">
              {p.selectedFile(fileName)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setFileName(null);
                setCsvText("");
                setPreview(null);
                setCommitResult(null);
              }}
            >
              <X aria-hidden="true" className="size-4" />
              {p.clearFile}
            </Button>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor={`${id}-csv`}>{p.pasteLabel}</Label>
          <Textarea
            id={`${id}-csv`}
            rows={7}
            className="font-mono text-xs"
            placeholder={p.pastePlaceholder}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreview(null);
              setCommitResult(null);
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={`${id}-skip-dups`}
              checked={skipDuplicates}
              onCheckedChange={(checked) => setSkipDuplicates(checked === true)}
            />
            <Label
              htmlFor={`${id}-skip-dups`}
              className="cursor-pointer font-normal"
            >
              {p.skipDuplicatesLabel}
            </Label>
          </div>

          <Button
            type="button"
            disabled={previewing || committing || !csvText.trim()}
            onClick={() => void handlePreview()}
          >
            {previewing ? <Spinner /> : null}
            {previewing ? p.previewing : p.previewButton}
          </Button>
        </div>
      </section>

      {commitResult ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-success/30 bg-success-soft px-4 py-4 text-success"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0"
            />
            <div className="space-y-0.5">
              <p className="font-semibold">{p.resultTitle}</p>
              <p className="text-sm tabular-nums">
                {p.resultSummary(
                  commitResult.imported,
                  commitResult.skippedDuplicates,
                  commitResult.failed,
                )}
              </p>
            </div>
          </div>
          <Button asChild size="sm">
            <Link href="/admin/assessments?tab=questions">
              {p.returnToBank}
            </Link>
          </Button>
        </div>
      ) : null}

      {preview ? (
        <section className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className={`${panelClass} p-4`}>
              <p className="text-xs text-muted-foreground">{p.summary.total}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatInt(preview.totalRows)}
              </p>
            </div>
            <div className="rounded-xl border border-success/30 bg-success-soft p-4 text-success">
              <p className="text-xs opacity-90">{p.summary.valid}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatInt(preview.validCount)}
              </p>
            </div>
            <div className="rounded-xl border border-warning/30 bg-warning-soft p-4 text-warning">
              <p className="text-xs opacity-90">{p.summary.duplicates}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatInt(preview.duplicateCount)}
              </p>
            </div>
            <div className="rounded-xl border border-destructive/30 bg-destructive-soft p-4 text-destructive">
              <p className="text-xs opacity-90">{p.summary.errors}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatInt(preview.errorCount)}
              </p>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{p.table.row}</TableHead>
                  <TableHead>{p.table.status}</TableHead>
                  <TableHead>{p.table.type}</TableHead>
                  <TableHead>{p.table.prompt}</TableHead>
                  <TableHead>{p.table.answers}</TableHead>
                  <TableHead>{p.table.issues}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.rows.map((row) => {
                  const rowClass = !row.valid
                    ? "bg-destructive-soft/40"
                    : row.duplicate
                      ? "bg-warning-soft/40"
                      : undefined;
                  return (
                    <TableRow key={row.rowNumber} className={rowClass}>
                      <TableCell className="tabular-nums">
                        {row.rowNumber}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {!row.valid ? (
                          <Badge
                            variant="outline"
                            className="border-destructive/40 bg-destructive-soft text-destructive"
                          >
                            {p.table.invalid}
                          </Badge>
                        ) : row.duplicate ? (
                          <Badge
                            variant="outline"
                            className="border-warning/40 bg-warning-soft text-warning"
                          >
                            {p.table.duplicate}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-success/40 bg-success-soft text-success"
                          >
                            {p.table.valid}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {row.data?.type
                          ? t.assessments.questionTypes[row.data.type]
                          : t.common.admin.none}
                      </TableCell>
                      <TableCell className="max-w-sm">
                        <p className="line-clamp-2 text-sm">
                          {row.data?.prompt ?? t.common.admin.none}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {row.data
                          ? row.data.correctIndices
                              .map((idx) => String.fromCharCode(65 + idx))
                              .join(", ")
                          : t.common.admin.none}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs text-destructive">
                        {row.errors.length
                          ? row.errors.join("; ")
                          : t.common.admin.none}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-end">
            <Button
              type="button"
              disabled={committing || importableCount === 0}
              onClick={() => void handleCommit()}
            >
              {committing ? <Spinner /> : null}
              {committing ? p.importing : p.confirmImport(importableCount)}
            </Button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
