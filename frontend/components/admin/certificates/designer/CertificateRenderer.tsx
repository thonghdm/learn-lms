"use client";
import type { CSSProperties, ReactNode, PointerEvent, Ref } from "react";
import { IMAGE_URL_REGEX, mediaUrl } from "@/lib/admin-media";
import type {
  CertificateElement,
  CertificateLayout,
  CertificateValues,
} from "@/lib/certificate-layout";
import { PAPER_WIDTH } from "@/lib/certificate-layout";
import { useLocale } from "@/lib/i18n/use-locale";
import styles from "./certificate.module.css";

export function elementPosition(element: CertificateElement): CSSProperties {
  return {
    position: "absolute",
    left: `${element.x}%`,
    top: `${element.y}%`,
    width: `${element.width}%`,
    height: `${element.height}%`,
    transform: `rotate(${element.rotation}deg)`,
  };
}

export function CertificateRenderer({
  layout,
  backgroundUrl,
  values,
  showTokens = false,
  selectedId,
  onPointerDown,
  onDoubleClick,
  onSelectElement,
  children,
  paperRef,
}: {
  layout: CertificateLayout;
  backgroundUrl?: string | null;
  values: CertificateValues;
  showTokens?: boolean;
  selectedId?: string | null;
  onPointerDown?: (
    event: PointerEvent<HTMLDivElement>,
    element: CertificateElement,
  ) => void;
  onDoubleClick?: (element: CertificateElement) => void;
  onSelectElement?: (element: CertificateElement) => void;
  children?: ReactNode;
  paperRef?: Ref<HTMLDivElement>;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const background =
    backgroundUrl && IMAGE_URL_REGEX.test(backgroundUrl)
      ? mediaUrl(backgroundUrl)
      : null;
  return (
    <div ref={paperRef} className={styles.paper} data-certificate-paper>
      {background ? (
        // Dynamic administrator-provided backgrounds must support local media and arbitrary image hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={background}
          alt=""
          className="pointer-events-none absolute inset-0 size-full object-cover"
          draggable={false}
        />
      ) : layout.border !== "none" ? (
        <div
          className={
            layout.border === "classic" ? styles.classic : styles.modern
          }
        />
      ) : null}
      {layout.elements
        .filter((element) => !element.hidden)
        .map((element) => {
          const label =
            element.type === "field" && element.field
              ? d.fieldNames[element.field]
              : element.type === "text"
                ? element.text || d.elementTypes.text
                : d.elementTypes.image;
          const content =
            element.type === "field" && element.field
              ? showTokens
                ? `{${d.fieldNames[element.field]}}`
                : values[element.field] || d.unavailable
              : element.text;
          const isImage =
            element.type === "image" && IMAGE_URL_REGEX.test(element.url);
          const font = {
            sans: "Arial, Helvetica, sans-serif",
            serif: 'Georgia, "Times New Roman", serif',
            mono: '"Courier New", monospace',
          }[element.fontFamily];
          return (
            <div
              key={element.id}
              data-element-id={element.id}
              role={onPointerDown ? "button" : undefined}
              tabIndex={onPointerDown ? 0 : undefined}
              aria-label={onPointerDown ? label : undefined}
              aria-pressed={
                onPointerDown ? selectedId === element.id : undefined
              }
              onPointerDown={
                onPointerDown
                  ? (event) => onPointerDown(event, element)
                  : undefined
              }
              onDoubleClick={
                onDoubleClick ? () => onDoubleClick(element) : undefined
              }
              onKeyDown={
                onPointerDown
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelectElement?.(element);
                      }
                    }
                  : undefined
              }
              className={
                onPointerDown
                  ? "cursor-move touch-none select-none rounded-sm outline-none hover:outline hover:outline-1 hover:outline-dashed hover:outline-sky-500/60 focus-visible:ring-2 focus-visible:ring-sky-500"
                  : "pointer-events-none"
              }
              style={{
                ...elementPosition(element),
                display: "flex",
                alignItems: "center",
                justifyContent: {
                  left: "flex-start",
                  center: "center",
                  right: "flex-end",
                }[element.align],
                color: element.color,
                opacity: element.opacity / 100,
                fontSize: `${(element.fontSize / PAPER_WIDTH) * 100}cqw`,
                fontFamily: font,
                fontWeight: element.bold ? 700 : 400,
                fontStyle: element.italic ? "italic" : "normal",
                textAlign: element.align,
                lineHeight: 1.15,
                overflowWrap: "anywhere",
              }}
            >
              {isImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={mediaUrl(element.url)}
                  alt=""
                  draggable={false}
                  className="pointer-events-none size-full object-contain"
                />
              ) : (
                <span className="pointer-events-none w-full whitespace-pre-wrap">
                  {content}
                </span>
              )}
            </div>
          );
        })}
      {children}
    </div>
  );
}
