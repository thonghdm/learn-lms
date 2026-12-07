"use client";
import { useId } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
import type { GlossaryEntry } from "@/types/admin-course-builder";
export function GlossaryEditor({
  value,
  onChange,
}: {
  value: GlossaryEntry[];
  onChange: (value: GlossaryEntry[]) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const id = useId();
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm font-medium">{b.glossary}</legend>
      {value.map((entry, index) => (
        <div
          key={index}
          className="grid grid-cols-1 items-end gap-3 rounded-lg border bg-muted/40 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]"
        >
          <TextField
            id={`${id}-term-${index}`}
            label={b.term}
            value={entry.term}
            required
            maxLength={500}
            onChange={(e) =>
              onChange(
                value.map((row, i) =>
                  i === index ? { ...row, term: e.target.value } : row,
                ),
              )
            }
          />
          <TextField
            id={`${id}-definition-${index}`}
            label={b.definition}
            value={entry.definition}
            maxLength={10000}
            onChange={(e) =>
              onChange(
                value.map((row, i) =>
                  i === index ? { ...row, definition: e.target.value } : row,
                ),
              )
            }
          />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={b.removeTerm}
            onClick={() => onChange(value.filter((_, i) => i !== index))}
          >
            <X aria-hidden />
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={value.length >= 1000}
        onClick={() => onChange([...value, { term: "", definition: "" }])}
      >
        {b.addTerm}
      </Button>
    </fieldset>
  );
}
