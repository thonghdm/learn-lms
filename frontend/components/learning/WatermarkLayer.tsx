"use client";
import { useState } from "react";
import { IMAGE_URL_REGEX, mediaUrl } from "@/lib/admin-media";
import type {
  WatermarkField,
  WatermarkOpacity,
  WatermarkStyle,
} from "@/types/admin-settings";
import styles from "./watermark.module.css";

export function WatermarkLayer({
  style,
  opacity,
  fields,
  text,
  imageUrl,
  tone = "adaptive",
}: {
  style: WatermarkStyle;
  opacity: WatermarkOpacity;
  fields: WatermarkField[];
  text: string;
  imageUrl: string | null;
  tone?: "adaptive" | "on-dark";
}) {
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const rawImage =
    imageUrl &&
    IMAGE_URL_REGEX.test(imageUrl) &&
    (style === "IMAGE" || fields.includes("image"))
      ? mediaUrl(imageUrl)
      : null;
  const image = rawImage && failedImageUrl !== rawImage ? rawImage : null;
  if (!text && !image) return null;
  const content = (
    <>
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          onError={() => setFailedImageUrl(image)}
          className={
            style === "DIAGONAL_TILE"
              ? "h-7 max-w-24 object-contain"
              : "max-h-20 max-w-44 object-contain"
          }
        />
      ) : null}
      {text ? (
        <span className="max-w-full break-words text-center text-xs font-semibold">
          {text}
        </span>
      ) : null}
    </>
  );
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-10 overflow-hidden select-none ${
        tone === "on-dark" ? styles.onDark : styles.layer
      }`}
      style={{ opacity: { LIGHT: 0.15, MEDIUM: 0.3, DARK: 0.5 }[opacity] }}
    >
      {style === "DIAGONAL_TILE" ? (
        <div className="absolute -inset-12 grid h-[calc(100%+6rem)] grid-cols-2 grid-rows-4 place-items-center gap-6 -rotate-24">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="flex max-w-full flex-col items-center gap-2"
            >
              {content}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-3 p-4">
          {content}
        </div>
      )}
    </div>
  );
}
