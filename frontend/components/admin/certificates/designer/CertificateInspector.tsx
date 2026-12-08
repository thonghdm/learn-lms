"use client";
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { EnterpriseSelect } from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  CERTIFICATE_FIELDS,
  type CertificateElement,
} from "@/lib/certificate-layout";

const COLORS = {
  black: "#111111",
  gray: "#374151",
  navy: "#172554",
  gold: "#b18a35",
  red: "#b42318",
  white: "#ffffff",
} as const;

export function CertificateInspector({
  element,
  patch,
  pickImage,
  action,
}: {
  element?: CertificateElement;
  patch: (patch: Partial<CertificateElement>) => void;
  pickImage: () => void;
  action: (
    value: "centerX" | "centerY" | "front" | "back" | "duplicate",
  ) => void;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  if (!element)
    return (
      <div className="rounded-xl border bg-card p-4">
        <h3 className="font-semibold">{d.inspector}</h3>
        <p className="mt-2 text-sm text-muted-foreground">{d.selectHint}</p>
      </div>
    );
  const numeric = (
    key: "x" | "y" | "width" | "height" | "fontSize" | "rotation" | "opacity",
    label: string,
    min: number,
    max: number,
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`element-${key}`} className="text-xs">
        {label}
      </Label>
      <Input
        id={`element-${key}`}
        type="number"
        min={min}
        max={max}
        step={
          key === "rotation" || key === "fontSize" || key === "opacity"
            ? 1
            : 0.25
        }
        value={Math.round(element[key] * 100) / 100}
        onChange={(event) => {
          const value = Number(event.target.value);
          if (Number.isFinite(value))
            patch({ [key]: Math.max(min, Math.min(max, value)) });
        }}
      />
    </div>
  );
  const typeBadge =
    element.type === "field"
      ? "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
      : element.type === "text"
        ? "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300"
        : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{d.inspector}</h3>
        <Badge variant="outline" className={typeBadge}>
          {d.elementTypes[element.type]}
        </Badge>
      </div>
      <fieldset disabled={element.locked} className="min-w-0 space-y-3">
        {element.type === "field" ? (
          <EnterpriseSelect
            label={d.addField}
            value={element.field}
            onValueChange={(field) =>
              patch({ field: field as CertificateElement["field"] })
            }
            options={CERTIFICATE_FIELDS.map((value) => ({
              value,
              label: d.fieldNames[value],
            }))}
          />
        ) : null}
        {element.type === "text" ? (
          <div className="space-y-1">
            <Label htmlFor="element-text">{d.text}</Label>
            <Textarea
              id="element-text"
              maxLength={2000}
              value={element.text}
              onChange={(event) => patch({ text: event.target.value })}
            />
          </div>
        ) : null}
        {element.type === "image" ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={pickImage}
            >
              {d.changeImage}
            </Button>
            <Label className="flex items-center justify-between gap-2">
              {d.keepAspect}
              <Switch
                checked={element.keepAspect}
                onCheckedChange={(keepAspect) => patch({ keepAspect })}
              />
            </Label>
          </>
        ) : (
          <>
            {numeric("fontSize", d.fontSize, 8, 200)}
            <EnterpriseSelect
              label={d.fontFamily}
              value={element.fontFamily}
              onValueChange={(fontFamily) =>
                patch({
                  fontFamily: fontFamily as CertificateElement["fontFamily"],
                })
              }
              options={(["sans", "serif", "mono"] as const).map((value) => ({
                value,
                label: d.fonts[value],
              }))}
            />
            <div className="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant={element.bold ? "secondary" : "outline"}
                size="icon-sm"
                aria-label={d.bold}
                aria-pressed={element.bold}
                onClick={() => patch({ bold: !element.bold })}
              >
                <Bold aria-hidden />
              </Button>
              <Button
                type="button"
                variant={element.italic ? "secondary" : "outline"}
                size="icon-sm"
                aria-label={d.italic}
                aria-pressed={element.italic}
                onClick={() => patch({ italic: !element.italic })}
              >
                <Italic aria-hidden />
              </Button>
              {(["left", "center", "right"] as const).map((align) => {
                const Icon = {
                  left: AlignLeft,
                  center: AlignCenter,
                  right: AlignRight,
                }[align];
                return (
                  <Button
                    key={align}
                    type="button"
                    variant={element.align === align ? "secondary" : "outline"}
                    size="icon-sm"
                    aria-label={d.alignments[align]}
                    aria-pressed={element.align === align}
                    onClick={() => patch({ align })}
                  >
                    <Icon aria-hidden />
                  </Button>
                );
              })}
            </div>
            <div className="space-y-2">
              <Label htmlFor="element-color">{d.color}</Label>
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(COLORS) as (keyof typeof COLORS)[]).map(
                  (color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`${d.color}: ${d.colorNames[color]}`}
                      aria-pressed={element.color === COLORS[color]}
                      className={`size-6 rounded-full border-2 outline-none transition-transform hover:scale-110 focus-visible:ring-2 focus-visible:ring-ring ${
                        element.color.toLowerCase() === COLORS[color]
                          ? "border-primary ring-2 ring-primary/40 ring-offset-1"
                          : "border-border"
                      }`}
                      style={{ backgroundColor: COLORS[color] }}
                      onClick={() => patch({ color: COLORS[color] })}
                    />
                  ),
                )}
                <Input
                  id="element-color"
                  type="color"
                  value={element.color.slice(0, 7)}
                  onChange={(event) => patch({ color: event.target.value })}
                  className="h-8 w-12 p-1"
                />
              </div>
            </div>
          </>
        )}
        <div className="grid grid-cols-2 gap-2">
          {numeric("x", d.positionX, 0, 100 - element.width)}
          {numeric("y", d.positionY, 0, 100 - element.height)}
          {numeric("width", d.width, 0.5, 100)}
          {numeric("height", d.height, 0.5, 100)}
          {numeric("rotation", d.rotation, -180, 180)}
          {numeric("opacity", d.opacity, 0, 100)}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["centerX", d.centerHorizontal],
              ["centerY", d.centerVertical],
              ["front", d.bringFront],
              ["back", d.sendBack],
              ["duplicate", d.duplicateElement],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              variant="outline"
              size="xs"
              onClick={() => action(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </fieldset>
    </section>
  );
}
