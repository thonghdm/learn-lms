"use client";
import { useState } from "react";
import { Images } from "lucide-react";
import { Input, type InputProps } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CourseThumbnail } from "@/components/admin/courses/CourseThumbnail";
import { MediaPickerModal } from "./MediaPickerModal";
import { useLocale } from "@/lib/i18n/use-locale";
import { IMAGE_URL_REGEX } from "@/lib/admin-media";

export function CourseCoverInput({
  value,
  onValueChange,
  ...props
}: Omit<InputProps, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          {...props}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          className="min-w-40 flex-1"
        />
        <Button
          type="button"
          variant="outline"
          disabled={props.disabled}
          onClick={() => setOpen(true)}
        >
          <Images aria-hidden />
          {t.media.pickerTitle}
        </Button>
      </div>
      {value && IMAGE_URL_REGEX.test(value) ? (
        <CourseThumbnail
          src={value}
          alt={t.media.coverPreview}
          size="lg"
          className="max-w-sm"
        />
      ) : null}
      <MediaPickerModal
        open={open}
        onClose={() => setOpen(false)}
        accept={["image/*"]}
        onSelect={(asset) => {
          onValueChange(asset.url);
          setOpen(false);
        }}
      />
    </div>
  );
}
