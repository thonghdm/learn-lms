"use client";
import { PlayCircle } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import { WatermarkLayer } from "@/components/learning/WatermarkLayer";
import type {
  WatermarkField,
  WatermarkOpacity,
  WatermarkStyle,
} from "@/types/admin-settings";
import styles from "./settings.module.css";

export function WatermarkPreview({
  enabled,
  style,
  opacity,
  fields,
  customText,
  imageUrl,
}: {
  enabled: boolean;
  style: WatermarkStyle;
  opacity: WatermarkOpacity;
  fields: WatermarkField[];
  customText: string;
  imageUrl: string;
}) {
  const { t } = useLocale();
  const s = t.siteSettings;
  const text = [
    fields.includes("employeeCode") ? s.previewSampleCode : null,
    fields.includes("fullName") ? s.previewSampleName : null,
    fields.includes("viewDate") ? s.previewSampleDate : null,
    customText.trim(),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{s.previewLabel}</p>
      <div
        aria-label={s.previewCanvasLabel}
        className={`relative flex aspect-video min-h-44 flex-col items-center justify-center overflow-hidden rounded-xl border p-4 ${styles.stage}`}
      >
        <PlayCircle aria-hidden className="size-10 opacity-40" />
        <p className="mt-2 text-xs opacity-60">{s.previewStage}</p>
        {enabled ? (
          <WatermarkLayer
            style={style}
            opacity={opacity}
            fields={fields}
            text={text}
            imageUrl={imageUrl}
          />
        ) : (
          <p className="absolute inset-x-3 bottom-3 rounded-lg border border-current/15 bg-background/90 px-3 py-2 text-center text-xs text-foreground">
            {s.previewDisabled}
          </p>
        )}
      </div>
    </div>
  );
}
