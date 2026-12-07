"use client";
import { Shield } from "lucide-react";
import { IMAGE_URL_REGEX, mediaUrl } from "@/lib/admin-media";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  WatermarkField,
  WatermarkOpacity,
  WatermarkStyle,
} from "@/types/admin-settings";

const OPACITY_CLASS: Record<WatermarkOpacity, string> = {
  LIGHT: "opacity-15",
  MEDIUM: "opacity-30",
  DARK: "opacity-50",
};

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

  const parts: string[] = [];
  if (fields.includes("employeeCode")) parts.push(s.previewSampleCode);
  if (fields.includes("fullName")) parts.push(s.previewSampleName);
  if (fields.includes("viewDate")) parts.push(s.previewSampleDate);
  if (customText.trim()) parts.push(customText.trim());
  const watermarkText = parts.join(" · ") || s.previewSampleCustom;

  const cleanImageUrl = imageUrl.trim();
  const hasValidImage =
    Boolean(cleanImageUrl) && IMAGE_URL_REGEX.test(cleanImageUrl);
  const showImage =
    hasValidImage && (style === "IMAGE" || fields.includes("image"));
  const resolvedImage = showImage ? mediaUrl(cleanImageUrl) : "";
  const opacityClass = OPACITY_CLASS[opacity];

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">{s.previewLabel}</p>
      <div
        aria-label={s.previewCanvasLabel}
        className="relative flex min-h-52 flex-col justify-between overflow-hidden rounded-xl border bg-muted/50 p-5 select-none"
      >
        <div className="relative z-0 space-y-2">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Shield aria-hidden="true" className="size-3.5 text-primary" />
            <span>{s.previewContentTitle}</span>
          </div>
          <p className="max-w-md text-xs leading-5 text-muted-foreground">
            {s.previewContentSubtitle}
          </p>
          <div className="space-y-2 pt-3">
            <div className="h-2.5 w-3/4 rounded bg-border/80" />
            <div className="h-2.5 w-full rounded bg-border/60" />
            <div className="h-2.5 w-5/6 rounded bg-border/60" />
          </div>
        </div>

        {!enabled ? (
          <div className="relative z-10 mt-4 rounded-lg border bg-card/90 px-3 py-2 text-center text-xs text-muted-foreground">
            {s.previewDisabled}
          </div>
        ) : style === "DIAGONAL_TILE" ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-12 z-10 grid grid-cols-2 place-items-center gap-x-8 gap-y-10 -rotate-24 text-foreground ${opacityClass}`}
          >
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className="flex flex-col items-center gap-1 text-center"
              >
                {showImage ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={resolvedImage}
                    alt=""
                    className="h-6 max-w-24 object-contain"
                  />
                ) : null}
                <span className="whitespace-nowrap text-xs font-semibold tracking-wide">
                  {watermarkText}
                </span>
              </div>
            ))}
          </div>
        ) : style === "IMAGE" ? (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 p-4 text-center text-foreground ${opacityClass}`}
          >
            {hasValidImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={mediaUrl(cleanImageUrl)}
                alt=""
                className="max-h-24 max-w-44 object-contain"
              />
            ) : (
              <span className="text-sm font-semibold tracking-wide">
                {watermarkText}
              </span>
            )}
          </div>
        ) : (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 p-4 text-center text-foreground ${opacityClass}`}
          >
            {showImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedImage}
                alt=""
                className="max-h-12 max-w-32 object-contain"
              />
            ) : null}
            <span className="text-sm font-semibold tracking-wide">
              {watermarkText}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
