"use client";
import { useRef } from "react";
import { Button } from "./button";
import { useLocale } from "@/lib/i18n/use-locale";

export function SignatureCanvas({
  onChange,
  disabled = false,
}: {
  onChange: (blob: Blob | null) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const drawn = useRef(false);
  const revision = useRef(0);
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 800) / r.width,
      ((e.clientY - r.top) * 240) / r.height,
    ];
  };
  const publish = () => {
    const version = ++revision.current;
    canvas.current?.toBlob((blob) => {
      if (version === revision.current) onChange(blob);
    }, "image/png");
  };
  return (
    <div className="space-y-2">
      <canvas
        ref={canvas}
        width={800}
        height={240}
        aria-label={t.attendance.drawSignature}
        className="h-40 w-full touch-none rounded-lg border bg-white"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          if (disabled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ctx = e.currentTarget.getContext("2d");
          if (!ctx) return;
          const [x, y] = point(e);
          ctx.strokeStyle = "#111827";
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x, y);
          drawing.current = true;
        }}
        onPointerMove={(e) => {
          if (!drawing.current || disabled) return;
          const ctx = e.currentTarget.getContext("2d");
          if (!ctx) return;
          const [x, y] = point(e);
          ctx.lineTo(x, y);
          ctx.stroke();
          drawn.current = true;
        }}
        onPointerUp={(e) => {
          if (!drawing.current) return;
          drawing.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
          if (drawn.current) publish();
        }}
        onPointerCancel={() => {
          drawing.current = false;
          if (drawn.current) publish();
        }}
      />
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          revision.current++;
          canvas.current?.getContext("2d")?.clearRect(0, 0, 800, 240);
          drawn.current = false;
          onChange(null);
        }}
      >
        {t.attendance.clearSignature}
      </Button>
    </div>
  );
}
