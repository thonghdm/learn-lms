import { ButtonLoading, ProgressLoading } from "@/components/ui/loading";
import { FileArchive, FileText, Upload, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { HomeworkItemState } from "./useHomeworkItem";
import { FilePickerInput } from "@/components/ui/file-dropzone";

export function HomeworkSubmissionComposer({
  assignment,
  t,
  copy,
  fileInputRef,
  file,
  setFile,
  dragOver,
  setDragOver,
  note,
  setNote,
  busy,
  uploadProgress,
  submission,
  send,
  handleDrop,
  isArchiveFile,
  showSubmitForm,
}: Pick<
  HomeworkItemState,
  | "assignment"
  | "t"
  | "copy"
  | "fileInputRef"
  | "file"
  | "setFile"
  | "dragOver"
  | "setDragOver"
  | "note"
  | "setNote"
  | "busy"
  | "uploadProgress"
  | "submission"
  | "send"
  | "handleDrop"
  | "isArchiveFile"
  | "showSubmitForm"
>) {
  return showSubmitForm ? (
    <div className="space-y-3.5 rounded-xl border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          className="text-sm font-semibold text-foreground"
          htmlFor={`homework-file-${assignment.id}`}
        >
          {submission ? copy.resubmit : copy.submit}
        </label>
        <div className="flex flex-wrap items-center gap-1">
          {FORMAT_BADGES.map((fmt) => (
            <span
              key={fmt}
              className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground"
            >
              {fmt}
            </span>
          ))}
        </div>
      </div>

      <FilePickerInput
        ref={fileInputRef}
        id={`homework-file-${assignment.id}`}
        className="sr-only"
        accept={HOMEWORK_ACCEPT}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        aria-label={copy.chooseFile}
        disabled={busy}
      />

      {file ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent/40 px-3.5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              {isArchiveFile ? (
                <FileArchive aria-hidden="true" className="size-4" />
              ) : (
                <FileText aria-hidden="true" className="size-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">
                {file.name}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {formatFileSize(file.size)}
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            disabled={busy}
            aria-label={copy.removeFile}
            onClick={() => {
              setFile(null);
              if (fileInputRef.current) fileInputRef.current.value = "";
            }}
          >
            <X aria-hidden="true" className="size-4" />
          </Button>
        </div>
      ) : (
        <div
          role="button"
          tabIndex={busy ? -1 : 0}
          onClick={() => !busy && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (!busy && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          className={cn(
            "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors",
            dragOver
              ? "border-primary bg-accent/60"
              : "border-border bg-muted/20 hover:border-primary/50 hover:bg-accent/30",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
            <UploadCloud aria-hidden="true" className="size-5" />
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              {copy.dropzoneTitle}
            </p>
            <p className="text-xs text-muted-foreground">{copy.dropzoneHint}</p>
          </div>
        </div>
      )}

      <Textarea
        value={note}
        onChange={(event) => setNote(event.target.value)}
        placeholder={copy.notePlaceholder}
        aria-label={copy.notePlaceholder}
        disabled={busy}
        rows={2}
        className="min-h-[72px] scroll-mb-20 resize-y rounded-xl bg-muted/20"
      />

      {busy ? (
        <ProgressLoading
          value={uploadProgress}
          label={t.common.loading.uploading}
        />
      ) : null}
      <div className="flex items-center justify-end [[role=dialog]_&]:sticky bottom-0 bg-card py-2">
        <ButtonLoading
          type="button"
          onClick={() => void send()}
          disabled={!file}
          loading={busy}
          loadingText={copy.submitting}
          className="rounded-xl px-5 font-semibold"
        >
          <Upload aria-hidden="true" className="size-4" />
          {copy.submit}
        </ButtonLoading>
      </div>
    </div>
  ) : null;
}

const HOMEWORK_ACCEPT =
  ".pdf,.doc,.docx,.ppt,.pptx,.zip,.rar,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/zip,application/x-zip-compressed,application/vnd.rar,application/x-rar-compressed";

const FORMAT_BADGES = ["PDF", "DOC/DOCX", "PPT/PPTX", "ZIP", "RAR"] as const;
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
