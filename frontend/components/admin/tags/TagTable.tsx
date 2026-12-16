"use client";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ExpandChevron } from "@/components/ui/expand-toggle";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Tag } from "@/types/admin-tags-media";

export function TagTable({
  tags,
  onEdit,
  onDelete,
}: {
  tags: Tag[];
  onEdit?: (tag: Tag) => void;
  onDelete?: (tag: Tag) => void;
}) {
  const { locale, intlTag, t } = useLocale();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const d = t.tags,
    c = t.common.admin;

  const toggle = (id: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <ul className="divide-y">
        {tags.map((tag) => {
          const open = expanded.has(tag.id);
          const name = resolveMultiLang(tag.nameI18n, locale);

          return (
            <li key={tag.id}>
              <div className="flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-surface-hover">
                <button
                  type="button"
                  aria-label={`${open ? d.collapse : d.expand}: ${name}`}
                  aria-expanded={open}
                  aria-controls={`tag-usage-${tag.id}`}
                  onClick={() => toggle(tag.id)}
                  className="group flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  <ExpandChevron expanded={open} />
                  <span
                    className="truncate text-sm font-semibold text-foreground"
                    title={name}
                  >
                    {name}
                  </span>
                </button>

                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    className="size-8 rounded-full bg-card text-muted-foreground hover:border-primary/40 hover:text-primary"
                    aria-label={`${c.edit}: ${name}`}
                    disabled={!onEdit}
                    onClick={() => onEdit?.(tag)}
                  >
                    <Pencil aria-hidden="true" className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="outline"
                    className="size-8 rounded-full bg-card text-destructive/80 hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                    aria-label={`${c.delete}: ${name}`}
                    disabled={!onDelete}
                    onClick={() => onDelete?.(tag)}
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                  </Button>
                </div>
              </div>

              {open ? (
                <div
                  id={`tag-usage-${tag.id}`}
                  className="space-y-2 border-t bg-muted/30 px-5 py-3.5 pl-14"
                >
                  <p className="text-xs font-medium text-muted-foreground">
                    {d.usage}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-2xs">
                      <span>{d.courses}</span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {tag.courseCount.toLocaleString(intlTag)}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-2xs">
                      <span>{d.questions}</span>
                      <strong className="font-semibold text-foreground tabular-nums">
                        {tag.questionCount.toLocaleString(intlTag)}
                      </strong>
                    </span>
                  </div>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
