"use client";
import { useState } from "react";
import { Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import { useLocale } from "@/lib/i18n/use-locale";
import type { MediaAsset } from "@/types/admin-tags-media";
export function ChapterMediaFields({
  primary,
  attachments,
  onPrimary,
  onAttachments,
}: {
  primary: MediaAsset | null;
  attachments: MediaAsset[];
  onPrimary: (asset: MediaAsset | null) => void;
  onAttachments: (assets: MediaAsset[]) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const [picker, setPicker] = useState<"primary" | "attachments" | null>(null);
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{b.primaryMedia}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setPicker("primary")}
          >
            {t.media.pickerTitle}
          </Button>
          {primary ? (
            <>
              <span className="min-w-0 break-all text-sm">
                {primary.originalName}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={b.removeMedia}
                onClick={() => onPrimary(null)}
              >
                <X aria-hidden />
              </Button>
            </>
          ) : null}
        </div>
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-medium">{b.attachments}</h3>
        <ul className="space-y-2">
          {attachments.map((asset) => (
            <li
              key={asset.id}
              className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm"
            >
              <Paperclip aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 break-all">
                {asset.originalName}
              </span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={b.removeMedia}
                onClick={() =>
                  onAttachments(attachments.filter((a) => a.id !== asset.id))
                }
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          onClick={() => setPicker("attachments")}
        >
          {b.addAttachment}
        </Button>
      </div>
      <MediaPickerModal
        open={picker !== null}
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
