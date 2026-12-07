"use client";
import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useLocale } from "@/lib/i18n/use-locale";
export const panelClass = "rounded-xl border bg-card p-4 sm:p-6";
export const tabListClass =
  "h-auto w-full justify-start overflow-x-auto rounded-none border-b bg-transparent p-0";
export const tabTriggerClass =
  "flex-none rounded-none border-0 border-b-2 border-transparent px-4 py-3 text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none dark:data-[state=active]:bg-transparent";
export function TextAreaField({
  label,
  ...props
}: ComponentProps<typeof Textarea> & { label: string }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} {...props} />
    </div>
  );
}
export function FormActions({
  busy,
  children,
}: {
  busy: boolean;
  children?: ReactNode;
}) {
  const { t } = useLocale();
  return (
    <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
      {children}
      <Button type="submit" disabled={busy}>
        {busy ? t.common.admin.saving : t.common.admin.save}
      </Button>
    </div>
  );
}
export function ReorderButtons({
  first,
  last,
  disabled,
  onMove,
}: {
  first: boolean;
  last: boolean;
  disabled?: boolean;
  onMove: (delta: number) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        disabled={disabled || first}
        aria-label={t.common.admin.up}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden />
      </Button>
      <Button
        type="button"
        size="icon-sm"
        variant="outline"
        disabled={disabled || last}
        aria-label={t.common.admin.down}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden />
      </Button>
    </div>
  );
}
export function MultiPicker({
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
}) {
  const { t } = useLocale();
  const [search, setSearch] = useState("");
  const id = useId();
  const visible = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  return (
    <fieldset
      disabled={disabled}
      className="min-w-0 space-y-2 rounded-lg border p-3"
    >
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <Input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        aria-label={label}
        placeholder={t.common.admin.search}
      />
      <div className="max-h-44 space-y-1 overflow-y-auto">
        {visible.length ? (
          visible.map((option, index) => (
            <div
              key={option.value}
              className="flex items-center gap-2 rounded px-1 py-1.5 hover:bg-muted/40"
            >
              <Checkbox
                id={`${id}-${index}`}
                checked={value.includes(option.value)}
                onCheckedChange={(checked) =>
                  onChange(
                    checked
                      ? [...value, option.value]
                      : value.filter((v) => v !== option.value),
                  )
                }
              />
              <Label
                className="min-w-0 flex-1 cursor-pointer break-words font-normal"
                htmlFor={`${id}-${index}`}
              >
                {option.label}
              </Label>
            </div>
          ))
        ) : (
          <p className="p-2 text-sm text-muted-foreground">
            {t.common.admin.noOptions}
          </p>
        )}
      </div>
    </fieldset>
  );
}
export function OptionsState({
  resource,
  children,
}: {
  resource: { loading: boolean; error: unknown; reload: () => void };
  children: ReactNode;
}) {
  return (
    <EnterpriseState
      loading={resource.loading}
      error={resource.error}
      retry={resource.reload}
    >
      {children}
    </EnterpriseState>
  );
}
