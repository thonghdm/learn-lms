"use client";
import { useRef, useState } from "react";
import { ImagePlus, Images, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { LoadingOverlay, ProgressLoading } from "@/components/ui/loading";
import { Spinner } from "@/components/ui/spinner";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import {
  IMAGE_URL_REGEX,
  MAX_UPLOAD_BYTES,
  appendUploadContext,
  mediaError,
  mediaUrl,
} from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import type { MediaAsset, MediaUploadContext } from "@/types/admin-tags-media";
import styles from "./settings.module.css";

const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export function CompactMediaPicker({
  id,
  label,
  value,
  onChange,
  uploadContext,
  logo = false,
  disabled = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  uploadContext?: MediaUploadContext;
  logo?: boolean;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const uploadLock = useRef(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const busy = disabled || uploading;
  const trimmed = value.trim();
  const valid = Boolean(trimmed) && IMAGE_URL_REGEX.test(trimmed) && failed !== trimmed;

  const upload = async (file: File) => {
    if (busy || uploadLock.current) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      toast.error(t.media.invalidUpload);
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error(t.media.tooLarge);
      return;
    }
    uploadLock.current = true;
    setProgress(null);
    setUploading(true);
    const body = new FormData();
    body.append("file", file);
    appendUploadContext(body, uploadContext);
    try {
      const response = await api.post<MediaAsset>("/admin/media/upload", body, {
        headers: { "Content-Type": undefined },
        onUploadProgress: ({ loaded, total }) => {
          if (total && total > 0) setProgress(Math.round(loaded * 100 / total));
        },
      });
      setFailed(null);
      onChange(response.data.url);
      toast.success(t.media.uploaded);
    } catch (error) {
      toast.error(mediaError(error, t));
    } finally {
      uploadLock.current = false;
      setProgress(null);
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-2">
      <div className="relative">
        {!logo && (
          <LoadingOverlay
            open={uploading}
            delayMs={0}
            label={t.common.loading.uploading}
            description={<ProgressLoading value={progress} label={t.media.uploadingImage} />}
          />
        )}
        <button
          id={id}
          type="button"
          disabled={busy}
          aria-label={`${t.siteSettings.chooseImage}: ${label}`}
          onClick={() => setOpen(true)}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) void upload(file);
          }}
          className={cn(
            "group relative flex w-full items-center justify-center overflow-hidden rounded-xl border transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-60",
            logo ? "h-16" : "aspect-video",
            valid
              ? "border-border bg-card hover:border-primary/50"
              : "border-dashed border-border/80 bg-muted/25 hover:border-primary/50 hover:bg-primary/[0.03]",
            dragging && "border-primary bg-primary/10 ring-2 ring-primary/20",
            logo && styles.mediaBackdrop,
          )}
        >
          {valid ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaUrl(trimmed)}
                alt={label}
                onError={() => setFailed(trimmed)}
                className={cn(
                  "size-full transition-transform duration-200 group-hover:scale-[1.02]",
                  logo ? "object-contain p-2" : "object-cover",
                )}
              />
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-foreground/0 text-xs font-medium text-background opacity-0 transition-[opacity,background-color] group-hover:bg-foreground/45 group-hover:opacity-100">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-foreground/80 px-2.5 py-1">
                  <Images aria-hidden className="size-3" />
                  {t.siteSettings.chooseImage}
                </span>
              </span>
            </>
          ) : (
            <div className="flex flex-col items-center gap-1 px-3 text-muted-foreground transition-colors group-hover:text-primary">
              {logo && uploading ? (
                <Spinner className="size-5" />
              ) : (
                <ImagePlus aria-hidden className="size-5" />
              )}
              <span className="text-[11px] font-medium">
                {logo && uploading ? t.media.uploadingImage : t.siteSettings.chooseImage}
              </span>
            </div>
          )}
          {logo && uploading && valid ? (
            <span className="absolute inset-0 flex items-center justify-center bg-background/70">
              <Spinner className="size-5" />
            </span>
          ) : null}
        </button>
      </div>

      <div className="flex items-center justify-end gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          className="flex-1 rounded-lg"
          onClick={() => setOpen(true)}
        >
          <Images aria-hidden className="size-3.5" />
          {t.siteSettings.chooseImage}
        </Button>
        <ButtonLoading
          type="button"
          variant="outline"
          size="xs"
          loading={uploading}
          loadingText={t.common.loading.uploading}
          aria-label={`${t.media.uploadImage}: ${label}`}
          disabled={busy}
          className="flex-1 rounded-lg"
          onClick={() => inputRef.current?.click()}
        >
          <Upload aria-hidden className="size-3.5" />
          {t.media.upload}
        </ButtonLoading>
        {trimmed ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label={`${t.common.admin.delete}: ${label}`}
            title={t.common.admin.delete}
            disabled={busy}
            className="size-7 shrink-0 rounded-lg text-destructive hover:bg-destructive-soft"
            onClick={() => {
              setFailed(null);
              onChange("");
            }}
          >
            <Trash2 aria-hidden className="size-3.5" />
          </Button>
        ) : null}
      </div>
      {logo && uploading ? (
        <ProgressLoading value={progress} label={t.media.uploadingImage} />
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        aria-label={`${t.media.uploadImage}: ${label}`}
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />

      <MediaPickerModal
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        accept={["image/*"]}
        onSelect={(asset) => {
          setFailed(null);
          onChange(asset.url);
          setOpen(false);
        }}
      />
    </div>
  );
}
