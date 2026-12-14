"use client";
import { useState } from "react";
import {
  FileText,
  Film,
  FolderOpen,
  Headphones,
  Paperclip,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import { formatMediaSize } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";
import type { MediaAsset } from "@/types/admin-tags-media";

const PRIMARY_MEDIA_ACCEPT = [
  "application/pdf",
  "video/mp4",
  "video/webm",
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
];

const ATTACHMENT_MEDIA_ACCEPT = [
  "application/pdf",
  "image/*",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/zip",
  "application/x-zip-compressed",
];

function PrimaryAssetIcon({ mimeType }: { mimeType: string }) {
  if (mimeType.startsWith("video/"))
    return <Film aria-hidden="true" className="size-4 shrink-0 text-primary" />;
  if (mimeType.startsWith("audio/"))
    return (
      <Headphones aria-hidden="true" className="size-4 shrink-0 text-primary" />
    );
  return (
    <FileText aria-hidden="true" className="size-4 shrink-0 text-primary" />
  );
}

export function ChapterMediaFields({
  primary,
  attachments,
  onPrimary,
  onAttachments,
  disabled,
}: {
  primary: MediaAsset | null;
  attachments: MediaAsset[];
  onPrimary: (asset: MediaAsset | null) => void;
  onAttachments: (assets: MediaAsset[]) => void;
  disabled?: boolean;
}) {
  const { t, intlTag } = useLocale();
  const b = t.courseBuilder;
  const [picker, setPicker] = useState<"primary" | "attachments" | null>(null);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div className="flex flex-col space-y-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-medium text-foreground">
            {b.courseMaterial}
          </h3>
          <p className="min-h-8 text-xs leading-relaxed text-muted-foreground">
            {b.courseMaterialHint}
          </p>
        </div>

        {primary ? (
          <div className="flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5">
            <PrimaryAssetIcon mimeType={primary.mimeType} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-foreground">
                {primary.originalName}
              </p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {formatMediaSize(primary.sizeBytes, intlTag, t.media.units)}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => setPicker("primary")}
              className="h-7 shrink-0 px-2 text-xs text-primary hover:text-primary"
            >
              {b.changeMaterial}
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={disabled}
              className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
              aria-label={b.removeMedia}
              onClick={() => onPrimary(null)}
            >
              <X aria-hidden="true" className="size-3.5" />
            </Button>
          </div>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPicker("primary")}
            className="flex min-h-[68px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-input bg-card/70 px-3 py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
          >
            <FolderOpen aria-hidden="true" className="size-4 shrink-0" />
            <span>{b.pickMaterialFromLibrary}</span>
          </button>
        )}
      </div>

      <div className="flex flex-col space-y-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-medium text-foreground">
            {b.courseAttachments}
          </h3>
          <p className="min-h-8 text-xs leading-relaxed text-muted-foreground">
            {b.courseAttachmentsHint}
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => setPicker("attachments")}
          className="flex min-h-[68px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-input bg-card/70 px-3 py-3 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/5 hover:text-primary focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          <FolderOpen aria-hidden="true" className="size-4 shrink-0" />
          <span>{b.pickAttachmentsFromLibrary}</span>
        </button>

        {attachments.length > 0 ? (
          <ul className="space-y-1.5">
            {attachments.map((asset) => (
              <li
                key={asset.id}
                className="flex items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-xs"
              >
                <Paperclip
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-muted-foreground"
                />
                <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                  {asset.originalName}
                </span>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  disabled={disabled}
                  className="size-6 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={b.removeMedia}
                  onClick={() =>
                    onAttachments(attachments.filter((a) => a.id !== asset.id))
                  }
                >
                  <X aria-hidden="true" className="size-3" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <MediaPickerModal
        open={picker !== null}
        title={
          picker === "primary"
            ? b.pickMaterialFromLibrary
            : b.pickAttachmentsFromLibrary
        }
        accept={
          picker === "primary" ? PRIMARY_MEDIA_ACCEPT : ATTACHMENT_MEDIA_ACCEPT
        }
        onClose={() => setPicker(null)}
        onSelect={(asset) => {
          if (picker === "primary") onPrimary(asset);
          else if (!attachments.some((a) => a.id === asset.id))
            onAttachments([...attachments, asset]);
        }}
      />
    </div>
  );
}
