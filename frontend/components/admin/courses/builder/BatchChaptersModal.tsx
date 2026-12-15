"use client";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Paperclip,
  RefreshCw,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Spinner } from "@/components/ui/spinner";
import { Button, ButtonLoading } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import { enterpriseError } from "@/lib/admin-enterprise";
import {
  classifyApiError,
  getLocalizedApiError,
  isCanceledError,
} from "@/lib/api-error";
import { downloadBlob, extractFilename } from "@/lib/blob-utils";
import { ProgressLoading } from "@/components/ui/loading";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  ChapterImportPreview,
  CourseMediaFolders,
} from "@/types/admin-course-builder";

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

function isSpreadsheetFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return lower.endsWith(".csv") || lower.endsWith(".xlsx");
}

export function BatchChaptersModal({
  open,
  courseId,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  courseId: string;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const { t, locale } = useLocale();
  const b = t.courseBuilder;
  const m = b.batchImport;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ChapterImportPreview | null>(null);
  const [dragging, setDragging] = useState(false);
  const lock = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [openingLibrary, setOpeningLibrary] = useState(false);
  const downloadLock = useRef(false);
  const libraryLock = useRef(false);
  const openRef = useRef(open);
  const abortRef = useRef<AbortController | null>(null);
  const [uncertainOutcome, setUncertainOutcome] = useState(false);
  const [libraryFolders, setLibraryFolders] =
    useState<CourseMediaFolders | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const busy = analyzing || committing;
  const anyLock = () =>
    lock.current || libraryLock.current || downloadLock.current;

  useEffect(() => {
    openRef.current = open;
    if (!open) {
      abortRef.current?.abort();
      abortRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const resetState = () => {
    setFile(null);
    setPreview(null);
    setDragging(false);
    setUncertainOutcome(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const runPreview = async (targetFile: File) => {
    if (lock.current) return;
    lock.current = true;
    setProgress(null);
    setUncertainOutcome(false);
    setAnalyzing(true);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const form = new FormData();
      form.append("file", targetFile);
      const { data } = await api.post<ChapterImportPreview>(
        `/admin/courses/${courseId}/chapters/import/preview`,
        form,
        {
          signal: controller.signal,
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: ({ loaded, total }) => {
            if (total && total > 0)
              setProgress(Math.round((loaded * 100) / total));
          },
        },
      );
      if (!openRef.current) return;
      setFile(targetFile);
      setPreview(data);
      setLibraryFolders(data.folders);
    } catch (error) {
      if (!isCanceledError(error)) {
        toast.error(enterpriseError(error, t));
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      lock.current = false;
      setAnalyzing(false);
    }
  };

  const handleFilePick = (picked: File | undefined) => {
    if (!picked || lock.current) return;
    if (!isSpreadsheetFile(picked)) {
      toast.error(m.invalidFileType);
      return;
    }
    if (picked.size > MAX_IMPORT_BYTES) {
      toast.error(m.fileTooLarge);
      return;
    }
    void runPreview(picked);
  };

  const handleDownloadTemplate = async () => {
    if (downloadLock.current) return;
    downloadLock.current = true;
    setDownloading(true);
    try {
      const response = await api.get<Blob>(
        `/admin/courses/${courseId}/chapters/import/template`,
        {
          params: { locale },
          responseType: "blob",
        },
      );
      const filename = extractFilename(
        response.headers["content-disposition"],
        `chapter-import-template-${locale}.xlsx`,
      );
      downloadBlob(response.data, filename);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      downloadLock.current = false;
      setDownloading(false);
    }
  };

  const handleOpenLibrary = async () => {
    if (libraryLock.current) return;
    libraryLock.current = true;
    setOpeningLibrary(true);
    try {
      const { data } = await api.post<CourseMediaFolders>(
        `/admin/courses/${courseId}/chapters/import/folders`,
      );
      if (!openRef.current) return;
      setLibraryFolders(data);
      setLibraryOpen(true);
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      libraryLock.current = false;
      setOpeningLibrary(false);
    }
  };

  const handleCommit = async () => {
    if (!file || !preview?.canCommit || uncertainOutcome) return;
    if (lock.current) return;
    lock.current = true;
    setProgress(null);
    setCommitting(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const { data } = await api.post<{ createdCount: number }>(
        `/admin/courses/${courseId}/chapters/import/commit`,
        form,
        {
          headers: { "Content-Type": "multipart/form-data" },
          onUploadProgress: ({ loaded, total }) => {
            if (total && total > 0)
              setProgress(Math.round((loaded * 100) / total));
          },
        },
      );
      toast.success(m.createdSuccess(data.createdCount));
      resetState();
      onOpenChange(false);
      onCreated();
    } catch (error) {
      toast.error(
        getLocalizedApiError(error, t, { isCriticalNonIdempotent: true }),
      );
      if (classifyApiError(error).isUncertainOutcome) {
        setUncertainOutcome(true);
      }
    } finally {
      lock.current = false;
      setCommitting(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (anyLock()) return;
          if (!next) resetState();
          onOpenChange(next);
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (anyLock()) event.preventDefault();
          }}
          onPointerDownOutside={(event) => {
            if (anyLock()) event.preventDefault();
          }}
          closeLabel={t.common.admin.close}
          className={cn(
            "max-h-[90dvh] overflow-y-auto rounded-xl p-6",
            preview ? "sm:max-w-4xl" : "sm:max-w-2xl",
          )}
        >
          <DialogHeader className="space-y-1.5 text-left">
            <DialogTitle className="text-lg font-semibold text-foreground">
              {m.title}
            </DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
              {m.subtitle}
            </DialogDescription>
          </DialogHeader>
          {busy && (
            <ProgressLoading
              value={progress}
              indeterminate={progress === 100}
              label={
                progress === 100
                  ? t.common.loading.processing
                  : t.common.loading.uploading
              }
            />
          )}

          <div className="space-y-5">
            <ul className="space-y-2 pl-4 text-sm leading-relaxed text-foreground/85">
              <li className="list-disc">{m.step1}</li>
              <li className="list-disc">{m.step2}</li>
              <li className="list-disc">{m.step3}</li>
            </ul>

            <div className="flex flex-wrap items-center gap-2.5">
              <ButtonLoading
                type="button"
                variant="outline"
                loading={downloading}
                loadingText={m.downloadingTemplate}
                disabled={busy}
                onClick={() => void handleDownloadTemplate()}
                className="h-10 rounded-xl px-4 text-sm font-medium"
              >
                <Download aria-hidden="true" className="size-4" />
                {m.downloadTemplate}
              </ButtonLoading>
              <ButtonLoading
                type="button"
                variant="outline"
                loading={openingLibrary}
                loadingText={m.openingLibrary}
                disabled={busy}
                onClick={() => void handleOpenLibrary()}
                className="h-10 rounded-xl px-4 text-sm font-medium"
              >
                <Upload aria-hidden="true" className="size-4" />
                {m.uploadToLibrary}
              </ButtonLoading>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            {!preview ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!busy) setDragging(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragging(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (!busy) handleFilePick(e.dataTransfer.files?.[0]);
                }}
                className={cn(
                  "flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-60",
                  dragging
                    ? "border-primary bg-primary/5"
                    : "border-input bg-muted/25 hover:border-primary/50 hover:bg-surface-hover",
                )}
              >
                {analyzing ? (
                  <>
                    <Spinner />
                    <span className="text-sm font-medium text-foreground">
                      {m.analyzing}
                    </span>
                  </>
                ) : (
                  <>
                    <Upload
                      aria-hidden="true"
                      className="size-6 text-primary"
                    />
                    <span className="text-sm font-semibold text-foreground">
                      {m.dropzoneTitle}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {m.dropzoneHint}
                    </span>
                  </>
                )}
              </button>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/25 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileSpreadsheet
                      aria-hidden="true"
                      className="size-4 shrink-0 text-primary"
                    />
                    <span className="truncate text-sm font-medium text-foreground">
                      {preview.filename}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || !file}
                      onClick={() => file && void runPreview(file)}
                      className="h-8 rounded-lg bg-card text-xs"
                    >
                      <RefreshCw
                        aria-hidden="true"
                        className={cn("size-3.5", analyzing && "animate-spin")}
                      />
                      {m.recheckMatches}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-8 rounded-lg bg-card text-xs"
                    >
                      {m.chooseAnotherFile}
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2.5 py-1 font-medium text-muted-foreground tabular-nums">
                    {m.statTotal(preview.summary.total)}
                  </span>
                  <span className="rounded-full bg-success-soft px-2.5 py-1 font-medium text-success tabular-nums">
                    {m.statValid(preview.summary.valid)}
                  </span>
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary tabular-nums">
                    {m.statAutoMatched(preview.summary.autoMatched)}
                  </span>
                  {preview.summary.errors > 0 ? (
                    <span className="rounded-full bg-destructive/10 px-2.5 py-1 font-medium text-destructive tabular-nums">
                      {m.statErrors(preview.summary.errors)}
                    </span>
                  ) : null}
                </div>

                {preview.summary.errors > 0 ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs leading-relaxed text-destructive"
                  >
                    <AlertCircle
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>{m.errorBanner(preview.summary.errors)}</span>
                  </div>
                ) : (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-success/30 bg-success-soft px-3.5 py-2.5 text-xs leading-relaxed text-success"
                  >
                    <CheckCircle2
                      aria-hidden="true"
                      className="mt-0.5 size-4 shrink-0"
                    />
                    <span>{m.readyBanner(preview.summary.valid)}</span>
                  </div>
                )}

                <div className="max-h-72 overflow-auto rounded-xl border">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b bg-muted/80 text-muted-foreground backdrop-blur-xs">
                      <tr>
                        <th className="px-3 py-2 font-medium">{m.colRow}</th>
                        <th className="px-3 py-2 font-medium">{m.colTitle}</th>
                        <th className="px-3 py-2 font-medium">
                          {m.colReadTime}
                        </th>
                        <th className="px-3 py-2 font-medium">
                          {m.colMaterial}
                        </th>
                        <th className="px-3 py-2 font-medium">
                          {m.colAttachments}
                        </th>
                        <th className="px-3 py-2 font-medium">{m.colStatus}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y bg-card">
                      {preview.rows.map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={cn(!row.valid && "bg-destructive/5")}
                        >
                          <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                            {row.rowNumber}
                          </td>
                          <td className="max-w-52 px-3 py-2.5">
                            <p className="truncate font-medium text-foreground">
                              {row.title || "—"}
                            </p>
                            {row.description ? (
                              <p className="truncate text-[11px] text-muted-foreground">
                                {row.description}
                              </p>
                            ) : null}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground tabular-nums">
                            {row.minReadMinutes} {b.minuteUnit}
                          </td>
                          <td className="max-w-52 px-3 py-2.5">
                            {row.primaryMedia ? (
                              <div className="flex flex-wrap items-center gap-1">
                                <span
                                  className={cn(
                                    "rounded px-1.5 py-0.5 text-[11px] font-medium",
                                    row.primaryMediaMatchMode === "auto"
                                      ? "bg-primary/10 text-primary"
                                      : "bg-success-soft text-success",
                                  )}
                                >
                                  {row.primaryMediaMatchMode === "auto"
                                    ? m.autoMatchedTag
                                    : m.matchedTag}
                                </span>
                                <span className="truncate text-foreground">
                                  {row.primaryMedia.originalName}
                                </span>
                              </div>
                            ) : (
                              <span className="text-muted-foreground">
                                {row.primaryMediaInput || m.noMaterialTag}
                              </span>
                            )}
                          </td>
                          <td className="max-w-44 px-3 py-2.5">
                            {row.attachments.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {row.attachments.map((att) => (
                                  <span
                                    key={att.id}
                                    className="inline-flex max-w-40 items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[11px] text-foreground"
                                  >
                                    <Paperclip
                                      aria-hidden="true"
                                      className="size-3 shrink-0"
                                    />
                                    <span className="truncate">
                                      {att.originalName}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="min-w-40 px-3 py-2.5">
                            {row.valid ? (
                              <span className="inline-flex items-center gap-1 font-medium text-success">
                                <CheckCircle2
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                {m.validStatus}
                              </span>
                            ) : (
                              <ul className="space-y-0.5 text-destructive">
                                {row.errors.map((err, idx) => (
                                  <li key={idx}>{err}</li>
                                ))}
                              </ul>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {uncertainOutcome ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              <span>{b.importCommitUncertain}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  resetState();
                  onOpenChange(false);
                  onCreated();
                }}
              >
                {b.importRefreshCourse}
              </Button>
            </div>
          ) : null}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                resetState();
                onOpenChange(false);
              }}
              className="h-10 rounded-xl px-5"
            >
              {t.common.admin.cancel}
            </Button>
            {preview ? (
              <ButtonLoading
                type="button"
                loading={committing}
                loadingText={m.creating}
                disabled={analyzing || !preview.canCommit || uncertainOutcome}
                onClick={() => void handleCommit()}
                className="h-10 rounded-xl px-5 font-medium"
              >
                {m.confirmCreate(preview.summary.valid)}
              </ButtonLoading>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <MediaPickerModal
        open={libraryOpen}
        initialFolderId={libraryFolders?.courseFolderId ?? null}
        title={m.libraryModalTitle}
        description={
          libraryFolders
            ? m.libraryModalHint(libraryFolders.pathLabel)
            : undefined
        }
        onClose={() => {
          setLibraryOpen(false);
          if (file) void runPreview(file);
        }}
      />
    </>
  );
}
