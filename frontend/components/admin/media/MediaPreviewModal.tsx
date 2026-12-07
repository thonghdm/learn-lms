"use client";
import { useState } from "react";
import Image from "next/image";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n/use-locale";
import { formatMediaSize, mediaUrl } from "@/lib/admin-media";
import type { MediaAsset } from "@/types/admin-tags-media";

export function MediaPreviewModal({
  asset,
  onClose,
}: {
  asset: MediaAsset;
  onClose: () => void;
}) {
  const { t, intlTag } = useLocale();
  const [failed, setFailed] = useState(false);
  const url = mediaUrl(asset.url);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle className="break-all pr-6">
            {asset.originalName}
          </DialogTitle>
          <DialogDescription>
            {t.media.categories[asset.category]} ·{" "}
            {formatMediaSize(asset.sizeBytes, intlTag, t.media.units)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-40 items-center justify-center rounded-lg bg-muted/40">
          {failed ? (
            <p role="alert" className="p-6 text-sm text-muted-foreground">
              {t.media.loadFailed}
            </p>
          ) : asset.mimeType.startsWith("image/") ? (
            <Image
              src={url}
              alt={asset.originalName}
              width={1000}
              height={650}
              unoptimized
              onError={() => setFailed(true)}
              className="max-h-[60dvh] w-full object-contain"
            />
          ) : asset.mimeType.startsWith("video/") ? (
            <video
              src={url}
              controls
              preload="metadata"
              aria-label={asset.originalName}
              onError={() => setFailed(true)}
              className="max-h-[60dvh] w-full"
            />
          ) : asset.mimeType === "application/pdf" ? (
            <iframe
              src={url}
              title={asset.originalName}
              className="h-[60dvh] w-full rounded-lg"
            />
          ) : asset.mimeType.startsWith("audio/") ? (
            <audio
              src={url}
              controls
              aria-label={asset.originalName}
              onError={() => setFailed(true)}
            />
          ) : (
            <p className="p-6 text-sm text-muted-foreground">
              {t.media.noPreview}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {t.common.admin.close}
          </Button>
          <Button asChild>
            <a href={url} target="_blank" rel="noopener noreferrer">
              {t.media.download}
            </a>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
