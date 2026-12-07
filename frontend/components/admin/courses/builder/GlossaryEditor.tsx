"use client";
import { useId, useRef } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLocale } from "@/lib/i18n/use-locale";
import type { GlossaryEntry } from "@/types/admin-course-builder";

export function GlossaryEditor({
  value,
  onChange,
  disabled,
}: {
  value: GlossaryEntry[];
  onChange: (value: GlossaryEntry[]) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const id = useId();
  const termRefs = useRef<(HTMLInputElement | null)[]>([]);

  const rows: GlossaryEntry[] =
    value.length > 0 ? value : [{ term: "", definition: "" }];

  const updateRow = (index: number, patch: Partial<GlossaryEntry>) => {
    const next = rows.map((row, i) =>
      i === index ? { ...row, ...patch } : row,
    );
    onChange(next);
  };

  const addRow = (focusNew = false) => {
    if (rows.length >= 1000) return;
    const nextIndex = rows.length;
    onChange([...rows, { term: "", definition: "" }]);
    if (focusNew) {
      requestAnimationFrame(() => {
        termRefs.current[nextIndex]?.focus();
      });
    }
  };

  const removeRow = (index: number) => {
    if (rows.length <= 1) {
      onChange([{ term: "", definition: "" }]);
      return;
    }
    onChange(rows.filter((_, i) => i !== index));
  };

  return (
    <fieldset disabled={disabled} className="space-y-2.5">
      <legend className="text-sm font-medium text-foreground">
        {b.keyTerms}
      </legend>

      <div className="space-y-2">
        {rows.map((entry, index) => {
          const isLast = index === rows.length - 1;
          const canRemove =
            rows.length > 1 ||
            entry.term.trim() !== "" ||
            entry.definition.trim() !== "";
          return (
            <div key={index} className="flex items-center gap-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                {index + 1}
              </span>
              <Input
                ref={(el) => {
                  termRefs.current[index] = el;
                }}
                id={`${id}-term-${index}`}
                aria-label={`${b.term} ${index + 1}`}
                placeholder={b.term}
                maxLength={500}
                value={entry.term}
                onChange={(e) => updateRow(index, { term: e.target.value })}
                className="w-36 shrink-0 bg-card sm:w-44"
              />
              <Input
                id={`${id}-definition-${index}`}
                aria-label={`${b.definition} ${index + 1}`}
                placeholder={b.definition}
                maxLength={10000}
                value={entry.definition}
                onChange={(e) =>
                  updateRow(index, { definition: e.target.value })
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && isLast) {
                    e.preventDefault();
                    addRow(true);
                  }
                }}
                className="min-w-0 flex-1 bg-card"
              />
              {canRemove ? (
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={b.removeTerm}
                  onClick={() => removeRow(index)}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
        <p className="text-xs text-muted-foreground">{b.keyTermsEnterHint}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={disabled || rows.length >= 1000}
          onClick={() => addRow(true)}
          className="h-8 rounded-lg bg-card px-3 text-xs font-medium"
        >
          <Plus aria-hidden="true" className="size-3.5" />
          {b.addTerm}
        </Button>
      </div>
    </fieldset>
  );
}
