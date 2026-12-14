"use client";

import { LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

export function CatalogFilterSheet<
  TEnrollment extends string,
  TSort extends string,
>({
  open,
  onOpenChange,
  isAuthenticated,
  enrollmentFilter,
  onEnrollmentChange,
  enrollmentOptions,
  sortBy,
  onSortChange,
  sortOptions,
  viewMode,
  onViewModeChange,
  resultCount,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAuthenticated: boolean;
  enrollmentFilter: TEnrollment;
  onEnrollmentChange: (value: TEnrollment) => void;
  enrollmentOptions: ReadonlyArray<{ value: TEnrollment; label: string }>;
  sortBy: TSort;
  onSortChange: (value: TSort) => void;
  sortOptions: Array<{ value: string; label: string }>;
  viewMode: "list" | "grid";
  onViewModeChange: (value: "list" | "grid") => void;
  resultCount: number;
  onReset: () => void;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const viewOptions = [
    {
      value: "list" as const,
      label: d.courseHistory.viewList,
      icon: List,
    },
    {
      value: "grid" as const,
      label: d.courseHistory.viewGrid,
      icon: LayoutGrid,
    },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        closeLabel={t.learningUi.closeMenu}
        className="p-0"
      >
        <SheetHeader className="px-5 py-4 pr-14">
          <SheetTitle className="text-base">{c.filterSheetTitle}</SheetTitle>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          {isAuthenticated ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">
                {c.filterByEnrollment}
              </p>
              <div
                role="group"
                aria-label={c.filterByEnrollment}
                className="flex flex-wrap gap-2"
              >
                {enrollmentOptions.map((option) => {
                  const active = enrollmentFilter === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onEnrollmentChange(option.value)}
                      className={cn(
                        "inline-flex min-h-11 items-center justify-center rounded-lg border px-3.5 text-sm font-medium transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                        active
                          ? "border-accent-foreground/65 bg-accent font-semibold text-accent-foreground"
                          : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground hover:shadow-control-hover",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <label
              htmlFor="mobile-catalog-sort"
              className="block text-xs font-semibold text-foreground"
            >
              {c.sortLabel}
            </label>
            <SelectField
              id="mobile-catalog-sort"
              value={sortBy}
              onValueChange={(value) => onSortChange(value as TSort)}
              options={sortOptions}
              className="w-full"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">
              {c.viewMode}
            </p>
            <div
              role="group"
              aria-label={c.viewMode}
              className="grid grid-cols-2 gap-2"
            >
              {viewOptions.map(({ value, label, icon: Icon }) => {
                const active = viewMode === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onViewModeChange(value)}
                    className={cn(
                      "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2",
                      active
                        ? "border-accent-foreground/65 bg-accent font-semibold text-accent-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground hover:shadow-control-hover",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <SheetFooter className="grid grid-cols-2 gap-2 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onReset();
              onOpenChange(false);
            }}
            className="w-full"
          >
            {c.resetFilters}
          </Button>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="w-full font-semibold"
          >
            {c.applyFilters(resultCount)}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
