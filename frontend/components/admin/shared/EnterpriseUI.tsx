"use client";
import type { ComponentProps } from "react";
import {
  ResourceState,
  type ResourceStateProps,
} from "@/components/ui/resource-state";
import { AdminPagination } from "./AdminPagination";
import { SelectField } from "@/components/ui/select-field";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { enterpriseError } from "@/lib/admin-enterprise";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Pagination } from "@/types/admin-org-rbac";

export function EnterpriseSelect(props: ComponentProps<typeof SelectField>) {
  const { t } = useLocale();
  const c = t.common.admin;
  return (
    <SelectField
      placeholder={c.select}
      emptyMessage={c.noOptions}
      requiredMessage={c.required}
      {...props}
    />
  );
}
export function EnterpriseState({
  error,
  skeleton,
  skeletonVariant = "table",
  columns = 5,
  errorTitle,
  errorMessage,
  emptyTitle,
  emptyDescription,
  ...props
}: ResourceStateProps) {
  const { t } = useLocale();
  const c = t.common.admin;
  return (
    <ResourceState
      {...props}
      error={error}
      skeleton={skeleton}
      skeletonVariant={skeletonVariant}
      columns={columns}
      errorTitle={errorTitle ?? c.errorTitle}
      errorMessage={errorMessage ?? (error ? enterpriseError(error, t) : undefined)}
      emptyTitle={emptyTitle ?? c.empty}
      emptyDescription={emptyDescription ?? c.emptyHint}
    />
  );
}
export function EnterprisePagination({
  pagination,
  onPage,
  onSize,
  disabled,
}: {
  pagination: Pagination;
  disabled?: boolean;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const { t } = useLocale();
  const p = pagination;
  const from = p.total ? (p.page - 1) * p.pageSize + 1 : 0;
  return (
    <AdminPagination
      {...p}
      disabled={disabled}
      onPageChange={onPage}
      onPageSizeChange={onSize}
      rowsPerPageLabel={t.courses.pagination.rowsPerPage}
      summaryText={t.common.admin.paginationSummary(
        from,
        Math.min(p.page * p.pageSize, p.total),
        p.total,
      )}
      previousLabel={t.courses.pagination.previous}
      nextLabel={t.courses.pagination.next}
    />
  );
}
export function ActiveBadge({ active }: { active: boolean }) {
  const { t } = useLocale();
  return (
    <Badge
      variant="outline"
      className={
        active
          ? "border-emerald-100 bg-emerald-50 text-emerald-700"
          : "border-slate-200 bg-slate-100 text-slate-600"
      }
    >
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-slate-400"}`}
      />
      {active ? t.common.admin.active : t.common.admin.inactive}
    </Badge>
  );
}
export function TextField({
  label,
  id,
  ...props
}: ComponentProps<typeof Input> & { label: string; id: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} {...props} />
    </div>
  );
}
export function ToggleField({
  id,
  label,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border bg-muted/40 p-3">
      <Label htmlFor={id} className="leading-5">
        {label}
      </Label>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </div>
  );
}
