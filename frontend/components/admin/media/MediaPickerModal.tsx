"use client";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MediaBrowser } from "./MediaBrowser";
import { useLocale } from "@/lib/i18n/use-locale";
import type { MediaAsset } from "@/types/admin-tags-media";

export interface MediaPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect?: (asset: MediaAsset) => void;
  accept?: string[];
  initialFolderId?: string | null;
  title?: string;
  description?: string;
}

export function MediaPickerModal({
  open,
  onClose,
  onSelect,
  accept,
  initialFolderId = null,
  title,
  description,
}: MediaPickerModalProps) {
  const { t } = useLocale();
  return (
    <Dialog open={open} onOpenChange={(value) => !value && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[90dvh] overflow-y-auto sm:max-w-5xl"
      >
        <DialogHeader>
          <DialogTitle>{title ?? t.media.pickerTitle}</DialogTitle>
          <DialogDescription>
            {description ?? t.media.pickerHint}
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <MediaBrowser
            key={initialFolderId ?? "root"}
            accept={accept}
            initialFolderId={initialFolderId}
            onSelect={
              onSelect
                ? (asset) => {
                    onSelect(asset);
                    onClose();
                  }
                : undefined
            }
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
