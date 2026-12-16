import { useState } from "react";
import { Check, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

interface StatusFilterProps<T extends string> {
  title: string;
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
}

export function StatusFilter<T extends string>({
  title,
  options,
  value,
  onChange,
}: StatusFilterProps<T>) {
  const { t } = useLocale();
  const c = t.learningCenter.catalog;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const selected = options.find((option) => option.value === value);
  const pending = options.find((option) => option.value === draft);
  return (
    <>
      <SegmentedControl
        className="hidden lg:inline-flex"
        wrap
        size="sm"
        ariaLabel={title}
        options={options}
        value={value}
        onValueChange={onChange}
      />
      <Sheet
        open={open}
        onOpenChange={(next) => {
          setDraft(value);
          setOpen(next);
        }}
      >
        <SheetTrigger asChild>
          <Button
            variant="outline"
            className="order-last h-auto min-h-11 max-w-[52%] whitespace-normal text-[13px] font-semibold lg:hidden"
          >
            <SlidersHorizontal aria-hidden />
            <span className="sr-only">{c.filtersButton}</span>
            {selected?.label}
            {selected?.count !== undefined ? ` · ${selected.count}` : ""}
          </Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          closeLabel={t.common.admin.close}
          className="max-h-[85dvh]"
        >
          <SheetHeader>
            <SheetTitle>
              {title} · {c.filtersButton}
            </SheetTitle>
          </SheetHeader>
          <div className="min-h-0 space-y-2 overflow-y-auto px-4">
            {options.map((option) => (
              <button
                type="button"
                key={option.value}
                aria-pressed={draft === option.value}
                className={cn(
                  "flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-sm font-semibold hover:bg-muted",
                  draft === option.value && "text-primary",
                )}
                onClick={() => setDraft(option.value)}
              >
                {option.label}
                {option.count !== undefined ? ` · ${option.count}` : ""}
                {draft === option.value && (
                  <Check aria-hidden className="size-4" />
                )}
              </button>
            ))}
          </div>
          <SheetFooter className="shrink-0 px-4">
            <Button
              variant="outline"
              onClick={() => setDraft(options[0].value)}
            >
              {c.resetFilters}
            </Button>
            <Button
              onClick={() => {
                onChange(draft);
                setOpen(false);
              }}
            >
              {c.applyFilters(pending?.count ?? 0)}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
