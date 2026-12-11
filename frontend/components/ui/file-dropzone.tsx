"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import { ProgressLoading } from "./loading";

export function FilePickerInput(
  props: Omit<ComponentPropsWithRef<"input">, "type">,
) {
  return <input {...props} type="file" />;
}

export function FileDropzone({
  accept,
  maxBytes,
  disabled,
  uploading,
  uploadProgress,
  onFileSelect,
  onReject,
  children,
  className,
}: {
  accept?: string;
  maxBytes?: number;
  disabled?: boolean;
  uploading?: boolean;
  uploadProgress?: number | null;
  onFileSelect(file: File): void;
  onReject?(reason: "type" | "size"): void;
  children?: ReactNode;
  className?: string;
}) {
  const { t } = useLocale();
  const id = useId();
  const locked = disabled || uploading;

  function select(file?: File) {
    if (!file || locked) return;
    const matches = accept
      ?.toLowerCase()
      .split(",")
      .some((entry) => {
        const type = entry.trim();
        if (type.startsWith(".")) return file.name.toLowerCase().endsWith(type);
        if (type.endsWith("/*")) return file.type.startsWith(type.slice(0, -1));
        return file.type === type;
      });
    if (accept && !matches) return onReject?.("type");
    if (maxBytes !== undefined && file.size > maxBytes)
      return onReject?.("size");
    onFileSelect(file);
  }

  return (
    <div
      className={cn("rounded-lg border border-dashed p-4", className)}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = locked ? "none" : "copy";
      }}
      onDrop={(event) => {
        event.preventDefault();
        select(event.dataTransfer.files[0]);
      }}
    >
      <FilePickerInput
        id={id}
        accept={accept}
        disabled={locked}
        className="peer sr-only"
        onChange={(event) => {
          select(event.currentTarget.files?.[0]);
          event.currentTarget.value = "";
        }}
      />
      <label
        htmlFor={id}
        className="flex w-full cursor-pointer justify-center rounded-md peer-focus-visible:ring-2 peer-disabled:pointer-events-none"
        aria-disabled={locked || undefined}
      >
        {children ?? t.media.upload}
      </label>
      {uploading && (
        <ProgressLoading
          value={uploadProgress}
          label={t.common.loading.uploading}
        />
      )}
    </div>
  );
}
