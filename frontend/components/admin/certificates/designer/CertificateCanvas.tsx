"use client";
import { useRef, useState, type PointerEvent } from "react";
import { RotateCw } from "lucide-react";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  patchElement,
  type CertificateElement,
  type CertificateLayout,
  type CertificateValues,
} from "@/lib/certificate-layout";
import {
  resizeRotated,
  snapMove,
  type ResizeCorner,
  type SnapGuides,
} from "@/lib/certificate-geometry";
import { CertificateRenderer, elementPosition } from "./CertificateRenderer";

type Gesture = {
  base: CertificateLayout;
  draft: CertificateLayout;
  element: CertificateElement;
  rect: DOMRect;
  startX: number;
  startY: number;
  angle: number;
  mode: "move" | "resize" | "rotate";
  corner: ResizeCorner;
};

export function CertificateCanvas({
  layout,
  values,
  selectedId,
  select,
  preview,
  commit,
}: {
  layout: CertificateLayout;
  values: CertificateValues;
  selectedId: string | null;
  select: (id: string | null) => void;
  preview: (layout: CertificateLayout) => void;
  commit: (layout: CertificateLayout, before?: CertificateLayout) => void;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const paper = useRef<HTMLDivElement>(null);
  const region = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [guides, setGuides] = useState<SnapGuides>({});
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(
    null,
  );
  const selected = layout.elements.find((item) => item.id === selectedId);
  const start = (
    event: PointerEvent<HTMLElement>,
    element: CertificateElement,
    mode: Gesture["mode"] = "move",
    corner: ResizeCorner = "se",
  ) => {
    if (event.button !== 0 || editing) return;
    event.stopPropagation();
    select(element.id);
    if (element.locked || !paper.current) return;
    event.preventDefault();
    region.current?.focus();
    const rect = paper.current.getBoundingClientRect();
    const centerX =
      rect.left + ((element.x + element.width / 2) * rect.width) / 100;
    const centerY =
      rect.top + ((element.y + element.height / 2) * rect.height) / 100;
    gesture.current = {
      base: layout,
      draft: layout,
      element,
      rect,
      startX: event.clientX,
      startY: event.clientY,
      mode,
      corner,
      angle:
        (Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180) /
        Math.PI,
    };
    paper.current.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const session = gesture.current;
    if (!session) return;
    const { element, rect } = session;
    const dx = event.clientX - session.startX,
      dy = event.clientY - session.startY;
    let patch: Partial<CertificateElement>;
    if (session.mode === "move") {
      const snapped = snapMove(
        element,
        element.x + (dx / rect.width) * 100,
        element.y + (dy / rect.height) * 100,
        session.base.elements,
        { x: 600 / rect.width, y: 600 / rect.height },
        event.altKey,
      );
      patch = { x: snapped.x, y: snapped.y };
      setGuides(snapped.guides);
    } else if (session.mode === "resize")
      patch = resizeRotated(
        element,
        session.corner,
        dx,
        dy,
        rect.width,
        rect.height,
      );
    else {
      const centerX =
        rect.left + ((element.x + element.width / 2) * rect.width) / 100;
      const centerY =
        rect.top + ((element.y + element.height / 2) * rect.height) / 100;
      let rotation =
        element.rotation +
        (Math.atan2(event.clientY - centerY, event.clientX - centerX) * 180) /
          Math.PI -
        session.angle;
      rotation = ((rotation + 540) % 360) - 180;
      if (event.shiftKey) rotation = Math.round(rotation / 15) * 15;
      patch = { rotation };
    }
    session.draft = patchElement(session.base, element.id, patch);
    preview(session.draft);
  };
  const finish = (cancel = false) => {
    const session = gesture.current;
    if (!session) return;
    gesture.current = null;
    setGuides({});
    if (cancel) preview(session.base);
    else commit(session.draft, session.base);
  };
  const finishText = () => {
    if (editing)
      commit(patchElement(layout, editing.id, { text: editing.text }));
    setEditing(null);
  };
  return (
    <div className="space-y-3">
      <div
        ref={region}
        role="region"
        tabIndex={0}
        aria-label={d.canvas}
        className="rounded-lg border bg-muted p-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onPointerMove={move}
        onPointerUp={() => finish()}
        onPointerCancel={() => finish(true)}
        onLostPointerCapture={() => finish()}
        onPointerDown={(event) => {
          if (
            !(event.target as HTMLElement).closest(
              "[data-element-id], [data-canvas-control]",
            )
          )
            select(null);
        }}
      >
        <CertificateRenderer
          paperRef={paper}
          layout={layout}
          showTokens
          backgroundUrl={
            typeof layout.backgroundUrl === "string"
              ? layout.backgroundUrl
              : null
          }
          values={values}
          selectedId={selectedId}
          onPointerDown={start}
          onSelectElement={(element) => select(element.id)}
          onDoubleClick={(element) => {
            if (element.type === "text" && !element.locked)
              setEditing({ id: element.id, text: element.text });
          }}
        >
          {guides.x !== undefined ? (
            <div
              className="pointer-events-none absolute inset-y-0 z-30 border-s border-dashed border-info"
              style={{ left: `${guides.x}%` }}
            />
          ) : null}
          {guides.y !== undefined ? (
            <div
              className="pointer-events-none absolute inset-x-0 z-30 border-t border-dashed border-destructive"
              style={{ top: `${guides.y}%` }}
            />
          ) : null}
          {selected && !selected.hidden && !editing ? (
            <div
              className="pointer-events-none z-20 ring-[1.5px] ring-sky-500"
              style={elementPosition(selected)}
            >
              {!selected.locked ? (
                <>
                  {(["nw", "ne", "sw", "se"] as const).map((corner) => (
                    <button
                      key={corner}
                      type="button"
                      data-canvas-control
                      aria-label={d.resizeHandle}
                      className="pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-500 bg-white shadow-xs transition-transform hover:scale-125 focus-visible:ring-2 focus-visible:ring-sky-500"
                      style={{
                        left: corner.includes("e") ? "100%" : 0,
                        top: corner.includes("s") ? "100%" : 0,
                        cursor: ["nw", "se"].includes(corner)
                          ? "nwse-resize"
                          : "nesw-resize",
                      }}
                      onPointerDown={(event) =>
                        start(event, selected, "resize", corner)
                      }
                    />
                  ))}
                  <button
                    type="button"
                    data-canvas-control
                    aria-label={d.rotateHandle}
                    className="pointer-events-auto absolute left-1/2 flex size-5 -translate-x-1/2 items-center justify-center rounded-full border border-sky-500 bg-white text-sky-600 shadow-xs transition-transform hover:scale-110"
                    style={{ top: selected.y < 5 ? "0.25rem" : "-1.75rem" }}
                    onPointerDown={(event) => start(event, selected, "rotate")}
                  >
                    <RotateCw aria-hidden className="size-3" />
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          {editing && selected ? (
            <textarea
              autoFocus
              data-canvas-control
              aria-label={d.text}
              maxLength={2000}
              className="absolute z-40 resize-none border-2 border-primary bg-white p-1 text-black outline-none"
              style={{
                ...elementPosition(selected),
                fontSize: `${(selected.fontSize / 1122.52) * 100}cqw`,
                fontFamily: {
                  sans: "Arial, sans-serif",
                  serif: "Georgia, serif",
                  mono: "monospace",
                }[selected.fontFamily],
              }}
              value={editing.text}
              onChange={(event) =>
                setEditing({ ...editing, text: event.target.value })
              }
              onBlur={finishText}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setEditing(null);
                } else if (
                  event.key === "Enter" &&
                  (event.ctrlKey || event.metaKey)
                ) {
                  event.preventDefault();
                  finishText();
                }
              }}
            />
          ) : null}
        </CertificateRenderer>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {d.canvasHint}
      </p>
    </div>
  );
}
