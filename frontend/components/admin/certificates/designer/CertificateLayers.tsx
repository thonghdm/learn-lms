"use client";
import {
  Eye,
  EyeOff,
  ImageIcon,
  LockKeyhole,
  Trash2,
  Type,
  Unlock,
  Variable,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  CertificateElement,
  CertificateLayout,
} from "@/lib/certificate-layout";

const TYPE_ICON_COLOR: Record<CertificateElement["type"], string> = {
  field: "text-indigo-600 dark:text-indigo-400",
  text: "text-sky-600 dark:text-sky-400",
  image: "text-amber-600 dark:text-amber-400",
};

export function CertificateLayers({
  layout,
  selectedId,
  select,
  commit,
}: {
  layout: CertificateLayout;
  selectedId: string | null;
  select: (id: string) => void;
  commit: (layout: CertificateLayout) => void;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const layers = [...layout.elements].reverse();
  const label = (element: CertificateElement) =>
    element.type === "field" && element.field
      ? `{${d.fieldNames[element.field]}}`
      : element.type === "text"
        ? element.text || d.elementTypes.text
        : d.elementTypes.image;
  const toggle = (id: string, patch: Partial<CertificateElement>) =>
    commit({
      ...layout,
      elements: layout.elements.map((item) =>
        item.id === id ? { ...item, ...patch } : item,
      ),
    });

  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{d.layers}</h3>
        <Badge
          variant="secondary"
          className="h-5 px-2 text-[11px] font-medium tabular-nums"
        >
          {layers.length}
        </Badge>
      </div>
      {!layers.length ? (
        <p className="py-2 text-xs text-muted-foreground">{d.emptyLayers}</p>
      ) : (
        <div className="max-h-80 overflow-y-auto pe-0.5">
          <AdminSortableList
            items={layers}
            getKey={(item) => item.id}
            getLabel={label}
            showIndex={false}
            className="space-y-1.5"
            onReorder={(from, to) =>
              commit({
                ...layout,
                elements: moveItem(layers, from, to).reverse(),
              })
            }
            renderItem={(item, index, { handle }) => {
              const Icon = { field: Variable, text: Type, image: ImageIcon }[
                item.type
              ];
              const isSelected = selectedId === item.id;
              return (
                <div
                  data-layer-index={index}
                  className={cn(
                    "group flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors",
                    isSelected
                      ? "border-sky-500/50 bg-sky-500/8 shadow-2xs"
                      : "border-border/80 bg-card hover:border-border hover:bg-muted/30",
                    item.hidden && "opacity-55",
                  )}
                >
                  <span className="shrink-0 opacity-45 transition-opacity group-hover:opacity-100">
                    {handle}
                  </span>
                  <Icon
                    aria-hidden
                    className={cn("size-3.5 shrink-0", TYPE_ICON_COLOR[item.type])}
                  />
                  <button
                    type="button"
                    title={label(item)}
                    className="min-w-0 flex-1 truncate text-left text-xs font-medium text-foreground focus-visible:outline-none"
                    aria-pressed={isSelected}
                    onClick={() => select(item.id)}
                  >
                    {label(item)}
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      title={item.locked ? d.unlock : d.lock}
                      aria-label={`${item.locked ? d.unlock : d.lock}: ${label(item)}`}
                      onClick={() => toggle(item.id, { locked: !item.locked })}
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-md transition-opacity hover:bg-muted",
                        item.locked
                          ? "text-amber-600 opacity-100 dark:text-amber-400"
                          : "text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      )}
                    >
                      {item.locked ? (
                        <LockKeyhole aria-hidden className="size-3.5" />
                      ) : (
                        <Unlock aria-hidden className="size-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      title={item.hidden ? d.show : d.hide}
                      aria-label={`${item.hidden ? d.show : d.hide}: ${label(item)}`}
                      onClick={() => toggle(item.id, { hidden: !item.hidden })}
                      className={cn(
                        "inline-flex size-6 items-center justify-center rounded-md transition-opacity hover:bg-muted",
                        item.hidden
                          ? "text-foreground opacity-100"
                          : "text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
                      )}
                    >
                      {item.hidden ? (
                        <EyeOff aria-hidden className="size-3.5" />
                      ) : (
                        <Eye aria-hidden className="size-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={item.locked}
                      title={t.common.admin.delete}
                      aria-label={`${t.common.admin.delete}: ${label(item)}`}
                      onClick={() =>
                        commit({
                          ...layout,
                          elements: layout.elements.filter(
                            (element) => element.id !== item.id,
                          ),
                        })
                      }
                      className="inline-flex size-6 items-center justify-center rounded-md text-destructive/75 transition-colors hover:bg-destructive-soft hover:text-destructive disabled:pointer-events-none disabled:opacity-30"
                    >
                      <Trash2 aria-hidden className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            }}
          />
        </div>
      )}
    </section>
  );
}
