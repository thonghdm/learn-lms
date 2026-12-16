"use client";
import { useRef, useState } from "react";
import { ImagePlus, Images, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LoadingOverlay, ProgressLoading } from "@/components/ui/loading";
import type { InputProps } from "@/components/ui/input";
import { MediaPickerModal } from "./MediaPickerModal";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  IMAGE_URL_REGEX,
  MAX_UPLOAD_BYTES,
  appendUploadContext,
  mediaError,
  mediaUrl,
} from "@/lib/admin-media";
import api from "@/lib/api";
import type { MediaAsset } from "@/types/admin-tags-media";
import { cn } from "@/lib/utils";

const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

export function CourseCoverInput({
  id,
  value,
  onValueChange,
  courseId,
  disabled,
  className,
}: Omit<InputProps, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  courseId?: string;
}) {
  const { t } = useLocale();
  const m = t.media;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const uploadLock = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const trimmed = value.trim();
  const hasValidUrl = Boolean(trimmed) && IMAGE_URL_REGEX.test(trimmed);
  const resolvedSrc = hasValidUrl ? mediaUrl(trimmed) : "";
  const showPreview = Boolean(resolvedSrc && failedSrc !== resolvedSrc);
  const busy = Boolean(disabled || uploading);

  const uploadFile = async (file: File) => {
    if (busy || uploadLock.current) return;
    if (!file.type.startsWith("image/")) {
      toast.error(m.invalidUpload);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(m.tooLarge);
      return;
    }
    const body = new FormData();
    body.append("file", file);
    appendUploadContext(body, { purpose: "COURSE_COVER", courseId });
    uploadLock.current = true;
    setProgress(null);
    setUploading(true);
    try {
      const response = await api.post<MediaAsset>("/admin/media/upload", body, {
        headers: { "Content-Type": undefined },
        onUploadProgress: ({ loaded, total }) => {
          if (total && total > 0) setProgress(Math.round(loaded * 100 / total));
        },
      });
      setFailedSrc(null);
      onValueChange(response.data.url);
      toast.success(m.uploaded);
    } catch (error) {
      toast.error(mediaError(error, t));
    } finally {
      uploadLock.current = false;
      setProgress(null);
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className={cn("space-y-2", className)}>
      <input
        ref={fileInputRef}
        id={id}
        type="file"
        accept={IMAGE_ACCEPT}
        disabled={busy}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void uploadFile(file);
        }}
      />

      <div className="relative">
        <LoadingOverlay
          open={uploading}
          delayMs={0}
          label={t.common.loading.uploading}
          description={<ProgressLoading value={progress} label={m.uploadingImage} />}
        />
        {showPreview ? (
          <div className="group relative aspect-video w-full overflow-hidden rounded-xl border bg-muted/30">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolvedSrc}
              alt={m.coverPreview}
              onError={() => setFailedSrc(resolvedSrc)}
              className="size-full object-cover"
            />
            <div className="absolute right-3 bottom-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPickerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-foreground/80 px-3 py-1.5 text-xs font-medium text-background shadow-sm backdrop-blur-sm transition-colors hover:bg-foreground/95 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:opacity-50"
              >
                <ImagePlus aria-hidden="true" className="size-3.5" />
                {m.changeCover}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={m.removeCover}
                title={m.removeCover}
                onClick={() => {
                  setFailedSrc(null);
                  onValueChange("");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-destructive/90 px-3 py-1.5 text-xs font-medium text-destructive-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-destructive focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:opacity-50"
              >
                <Trash2 aria-hidden="true" className="size-3.5" />
                {m.removeCover}
              </button>
            </div>
          </div>
        ) : (
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files?.[0];
              if (file) void uploadFile(file);
            }}
            className={cn(
              "flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
              dragging
                ? "border-primary bg-primary/5"
                : "border-border/80 bg-muted/25 hover:border-primary/40 hover:bg-surface-hover",
              busy && "opacity-60",
            )}
          >
            <div className="flex size-12 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-border/70">
              <ImagePlus aria-hidden="true" className="size-5" />
            </div>
            <p className="max-w-sm text-sm font-medium text-foreground">
              {m.dropImageTitle}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload aria-hidden="true" className="size-3.5" />
                {m.uploadImage}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setPickerOpen(true)}
              >
                <Images aria-hidden="true" className="size-3.5" />
                {m.pickerTitle}
              </Button>
            </div>
          </div>
        )}
      </div>

      <p className="text-xs text-muted-foreground">{m.coverRecommendHint}</p>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        accept={["image/*"]}
        onSelect={(asset) => {
          setFailedSrc(null);
          onValueChange(asset.url);
          setPickerOpen(false);
        }}
      />
    </div>
  );
}
