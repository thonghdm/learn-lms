"use client";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from "lucide-react";
import { isAxiosError } from "axios";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { ExpandChevron } from "@/components/ui/expand-toggle";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { AdminTextarea } from "@/components/admin/shared/AdminTextarea";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { enterpriseError } from "@/lib/admin-enterprise";
import { LoadingOverlay, ProgressLoading } from "@/components/ui/loading";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { getLocalizedApiError, isCanceledError } from "@/lib/api-error";
import { downloadBlob, extractFilename } from "@/lib/blob-utils";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  IMPORT_MAX_BYTES,
  type QuestionImportCommitResult,
  type QuestionImportPreview,
} from "@/types/admin-assessments";
import { QuestionTypeBadge } from "./QuestionTypeBadge";

function isSupportedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith(".xlsx") || lower.endsWith(".csv");
}

export function QuestionImportClient() {
  const router = useRouter();
  const { t, locale, intlTag } = useLocale();
  const p = t.assessments.importPage;
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [rulesOpen, setRulesOpen] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [csvText, setCsvText] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const previewLock = useRef(false);
  const commitLock = useRef(false);
  const commitIdempotencyRef = useRef<{ signature: string; key: string } | null>(
    null,
  );
  const downloadLock = useRef(false);
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewSeqRef = useRef(0);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState<QuestionImportPreview | null>(null);
  const [commitResult, setCommitResult] =
    useState<QuestionImportCommitResult | null>(null);
  const [uncertainOutcome, setUncertainOutcome] = useState(false);

  const cancelPendingPreview = () => {
    previewSeqRef.current += 1;
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    previewLock.current = false;
    setPreviewing(false);
  };

  useEffect(() => () => previewAbortRef.current?.abort(), []);

  const formatInt = (n: number) =>
    new Intl.NumberFormat(intlTag, { maximumFractionDigits: 0 }).format(n);

  const previewUploadedFile = async (file: File) => {
    if (commitLock.current) return;
    cancelPendingPreview();
    const seq = ++previewSeqRef.current;
    const controller = new AbortController();
    previewAbortRef.current = controller;
    previewLock.current = true;
    setUploadProgress(null);
    setPreviewing(true);
    setCommitResult(null);
    setUncertainOutcome(false);
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<QuestionImportPreview>(
        "/admin/questions/import/preview-file",
        form,
        {
          signal: controller.signal,
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: ({ loaded, total }) => {
            if (total && total > 0) setUploadProgress(Math.round(loaded * 100 / total));
          },
        },
      );
      if (seq === previewSeqRef.current) setPreview(data);
    } catch (error) {
      if (isCanceledError(error) || seq !== previewSeqRef.current) return;
      setPreview(null);
      toast.error(enterpriseError(error, t));
    } finally {
      if (seq === previewSeqRef.current) {
        previewAbortRef.current = null;
        previewLock.current = false;
        setPreviewing(false);
      }
    }
  };

  const handleFile = async (file: File) => {
    if (commitLock.current) return;
    if (!isSupportedFile(file)) {
      toast.error(p.invalidFileType);
      return;
    }
    if (file.size > IMPORT_MAX_BYTES) {
      toast.error(p.fileTooLarge);
      return;
    }
    setSelectedFile(file);
    setCsvText("");
    setPreview(null);
    setCommitResult(null);
    setUncertainOutcome(false);
    await previewUploadedFile(file);
  };

  const handleDownloadTemplate = async () => {
    if (downloadLock.current) return;
    downloadLock.current = true;
    setDownloading(true);
    try {
      const response = await api.get<Blob>("/admin/questions/import-template", {
        params: { locale },
        responseType: "blob",
      });
      const filename = extractFilename(
        response.headers["content-disposition"],
        `question-import-template-${locale}.xlsx`,
      );
      downloadBlob(response.data, filename);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      downloadLock.current = false;
      setDownloading(false);
    }
  };

  const handlePreview = async () => {
    if (commitLock.current) return;
    if (selectedFile) {
      await previewUploadedFile(selectedFile);
      return;
    }
    if (!csvText.trim()) {
      toast.error(p.csvRequired);
      return;
    }
    cancelPendingPreview();
    const seq = ++previewSeqRef.current;
    const controller = new AbortController();
    previewAbortRef.current = controller;
    previewLock.current = true;
    setUploadProgress(null);
    setPreviewing(true);
    setCommitResult(null);
    setUncertainOutcome(false);
    try {
      const { data } = await api.post<QuestionImportPreview>(
        "/admin/questions/import/preview",
        { csv: csvText, skipDuplicates },
        { signal: controller.signal },
      );
      if (seq === previewSeqRef.current) setPreview(data);
    } catch (error) {
      if (isCanceledError(error) || seq !== previewSeqRef.current) return;
      toast.error(enterpriseError(error, t));
    } finally {
      if (seq === previewSeqRef.current) {
        previewAbortRef.current = null;
        previewLock.current = false;
        setPreviewing(false);
      }
    }
  };

  const importableCount = preview
    ? preview.rows.filter(
        (row) => row.valid && (!skipDuplicates || !row.duplicate),
      ).length
    : 0;

  const { pending: committing, run: commit } = useSafeMutation(async () => {
    if (importableCount === 0 || (!selectedFile && !csvText.trim())) return;
    if (previewLock.current || commitLock.current) return;
    commitLock.current = true;
    setUploadProgress(null);
    const signature = selectedFile
      ? `file:${selectedFile.name}:${selectedFile.size}:${selectedFile.lastModified}:${skipDuplicates}`
      : `csv:${skipDuplicates}:${csvText}`;
    if (commitIdempotencyRef.current?.signature !== signature) {
      commitIdempotencyRef.current = {
        signature,
        key:
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    }
    const idempotencyKey = commitIdempotencyRef.current.key;
    try {
      let data: QuestionImportCommitResult;
      if (selectedFile) {
        const form = new FormData();
        form.append("file", selectedFile);
        form.append("skipDuplicates", String(skipDuplicates));
        const res = await api.post<QuestionImportCommitResult>(
          "/admin/questions/import/commit-file",
          form,
          {
            headers: {
              "Content-Type": "multipart/form-data",
              "Idempotency-Key": idempotencyKey,
            },
            onUploadProgress: ({ loaded, total }) => {
              if (total && total > 0) setUploadProgress(Math.round(loaded * 100 / total));
            },
          },
        );
        data = res.data;
      } else {
        const res = await api.post<QuestionImportCommitResult>(
          "/admin/questions/import/commit",
          { csv: csvText, skipDuplicates },
          { headers: { "Idempotency-Key": idempotencyKey } },
        );
        data = res.data;
      }
      commitIdempotencyRef.current = null;
      setCommitResult(data);
      setPreview(null);
      setSelectedFile(null);
      setCsvText("");
      toast.success(
        p.resultSummary(data.imported, data.skippedDuplicates, data.failed),
      );
      if (data.imported > 0) {
        setNavigating(true);
        router.push("/admin/assessments?tab=questions");
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      commitLock.current = false;
    }
  });

  const handleCommit = async () => {
    if (previewLock.current || commitLock.current) return;
    setUncertainOutcome(false);
    try {
      await commit();
    } catch (error) {
      const uncertain =
        !isAxiosError(error) ||
        !error.response ||
        error.code === "ECONNABORTED";
      if (uncertain) {
        setPreview(null);
        setUncertainOutcome(true);
      }
      toast.error(getLocalizedApiError(error, t, { isCriticalNonIdempotent: true }));
    }
  };

  return (
    <div className="space-y-5">
      <LoadingOverlay
        open={committing || navigating}
        scope="fullscreen"
        blocking
        label={t.common.loading.importing}
        description={
          <div className="space-y-3">
            <p>{t.common.loading.doNotClose}</p>
            <ProgressLoading value={uploadProgress} indeterminate={uploadProgress === 100} />
          </div>
        }
      />
      {previewing && <ProgressLoading value={uploadProgress} indeterminate={uploadProgress === 100} />}
      <Button asChild variant="ghost" className="-ml-2">
        <Link href="/admin/assessments?tab=questions">
          <ArrowLeft aria-hidden="true" />
          {p.backToBank}
        </Link>
      </Button>

      <AdminPageHeader
        title={p.title}
        description={p.description}
      />

      <section className="space-y-4 rounded-xl border bg-card p-5 sm:p-6">
        <button
          type="button"
          aria-expanded={rulesOpen}
          onClick={() => setRulesOpen((open) => !open)}
          className="group inline-flex items-center gap-2 text-sm font-semibold text-primary transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
        >
          <ExpandChevron expanded={rulesOpen} />
          {p.rulesToggle}
        </button>

        {rulesOpen ? (
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/50 text-xs font-medium text-muted-foreground">
                  <th className="w-44 px-4 py-2.5 font-medium">
                    {p.rulesColumns.column}
                  </th>
                  <th className="px-4 py-2.5 font-medium">
                    {p.rulesColumns.accepted}
                  </th>
                  <th className="w-64 px-4 py-2.5 font-medium">
                    {p.rulesColumns.whenEmpty}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y bg-card">
                {p.rulesRows.map((row) => (
                  <tr key={row.column}>
                    <td className="px-4 py-3 align-top font-semibold text-foreground">
                      {row.column}
                    </td>
                    <td className="space-y-1 px-4 py-3 align-top text-foreground/85">
                      {row.accepted.map((line, idx) => (
                        <p key={idx} className="leading-relaxed">
                          {line}
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-3 align-top text-muted-foreground">
                      {row.whenEmpty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <div>
          <ButtonLoading
            type="button"
            variant="outline"
            loading={downloading}
            loadingText={p.downloadingTemplate}
            onClick={() => void handleDownloadTemplate()}
            className="h-10 rounded-xl px-4 font-medium text-primary hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
          >
            <Download aria-hidden="true" />
            {p.downloadTemplate}
          </ButtonLoading>
        </div>
      </section>

      <section className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
        <h2 className="text-base font-semibold">{p.uploadHeading}</h2>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!previewLock.current && !commitLock.current) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (previewLock.current || commitLock.current) return;
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors ${
            dragging
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/25"
          }`}
        >
          <Upload aria-hidden="true" className="size-7 text-primary" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {p.dropzoneTitle}
            </p>
            <p className="text-xs text-muted-foreground">{p.dropzoneHint}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={previewing || committing}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl"
          >
            <FileSpreadsheet aria-hidden="true" />
            {p.chooseFile}
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            aria-label={p.chooseFile}
            disabled={previewing || committing}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleFile(file);
            }}
          />
        </div>

        {selectedFile ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/35 px-3.5 py-2.5 text-sm">
            <span className="inline-flex min-w-0 items-center gap-2 truncate font-medium">
              <FileSpreadsheet
                aria-hidden="true"
                className="size-4 shrink-0 text-primary"
              />
              <span className="truncate">
                {p.selectedFile(selectedFile.name)}
              </span>
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={previewing || committing}
              onClick={() => {
                cancelPendingPreview();
                setSelectedFile(null);
                setCsvText("");
                setPreview(null);
                setCommitResult(null);
                setUncertainOutcome(false);
              }}
            >
              <X aria-hidden="true" className="size-4" />
              {p.clearFile}
            </Button>
          </div>
        ) : (
          <AdminTextarea
            id={`${id}-csv`}
            label={p.pasteLabel}
            rows={5}
            disabled={previewing || committing}
            className="font-mono text-xs"
            placeholder={p.pastePlaceholder}
            value={csvText}
            onChange={(e) => {
              cancelPendingPreview();
              setCsvText(e.target.value);
              setPreview(null);
              setCommitResult(null);
              setUncertainOutcome(false);
            }}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
          <div className="flex items-center gap-2.5">
            <Checkbox
              id={`${id}-skip-dups`}
              disabled={previewing || committing}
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

          <ButtonLoading
            type="button"
            loading={previewing}
            loadingText={p.previewing}
            disabled={
              committing || (!selectedFile && !csvText.trim())
            }
            onClick={() => void handlePreview()}
            className="rounded-xl"
          >
            {p.previewButton}
          </ButtonLoading>
        </div>
      </section>

      {uncertainOutcome ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-warning/30 bg-warning-soft px-4 py-4 text-warning"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0"
            />
            <div className="space-y-0.5">
              <p className="font-semibold">{p.uncertainOutcomeTitle}</p>
              <p className="text-sm">{p.uncertainOutcomeHint}</p>
            </div>
          </div>
          <Button asChild size="sm" variant="outline" className="rounded-xl">
            <Link href="/admin/assessments?tab=questions">
              {p.returnToBank}
            </Link>
          </Button>
        </div>
      ) : null}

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
          <Button asChild size="sm" className="rounded-xl">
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
                        {row.data?.type ? (
                          <QuestionTypeBadge type={row.data.type} />
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-sm">
                        <p className="line-clamp-2 text-sm">
                          {row.data?.prompt ?? "—"}
                        </p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {row.data
                          ? row.data.type === "BOOLEAN"
                            ? (row.data.options[row.data.correctIndices[0]] ??
                              String.fromCharCode(
                                65 + row.data.correctIndices[0],
                              ))
                            : row.data.correctIndices
                                .map((idx) => String.fromCharCode(65 + idx))
                                .join(", ")
                          : "—"}
                      </TableCell>
                      <TableCell className="max-w-xs text-xs">
                        {row.errors.length ? (
                          <span className="text-destructive">
                            {row.errors.join("; ")}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-end">
            <ButtonLoading
              type="button"
              loading={committing || navigating}
              loadingText={p.importing}
              disabled={importableCount === 0}
              onClick={() => void handleCommit()}
              className="rounded-xl"
            >
              {p.confirmImport(importableCount)}
            </ButtonLoading>
          </div>
        </section>
      ) : null}
    </div>
  );
}
