'use client';
import type { ComponentProps } from 'react';
import { AdminPagination } from './AdminPagination';
import { TableSkeleton } from '@/components/admin/admin-ui';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { SelectField } from '@/components/ui/select-field';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { enterpriseError } from '@/lib/admin-enterprise';
import { useLocale } from '@/lib/i18n/use-locale';
import type { Pagination } from '@/types/admin-org-rbac';

export function EnterpriseSelect(props: ComponentProps<typeof SelectField>) {
  const { t } = useLocale();
  const c = t.common.admin;
  return (
    <SelectField
      searchable={false}
      placeholder={c.select}
      emptyMessage={c.noOptions}
      requiredMessage={c.required}
      {...props}
    />
  );
}
export function EnterpriseState({
  loading,
  error,
  empty,
  retry,
  children,
}: {
  loading: boolean;
  error: unknown;
  empty?: boolean;
  retry: () => void;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const c = t.common.admin;
  if (loading) return <TableSkeleton label={c.loading} columns={5} />;
  if (error)
    return (
      <ErrorState
        title={c.errorTitle}
        message={enterpriseError(error, t)}
        retryLabel={c.retry}
        onRetry={retry}
      />
    );
  if (empty) return <EmptyState title={c.empty} description={c.emptyHint} />;
  return children;
}
export function EnterprisePagination({
  pagination,
  onPage,
  onSize,
}: {
  pagination: Pagination;
  onPage: (page: number) => void;
  onSize: (size: number) => void;
}) {
  const { t } = useLocale();
  const p = pagination;
  const from = p.total ? (p.page - 1) * p.pageSize + 1 : 0;
  return (
    <AdminPagination
      {...p}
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
      variant='outline'
      className={
        active
          ? 'border-emerald-100 bg-emerald-50 text-emerald-700'
          : 'border-slate-200 bg-slate-100 text-slate-600'
      }
    >
      <span
        aria-hidden
        className={`size-1.5 rounded-full ${active ? 'bg-emerald-500' : 'bg-slate-400'}`}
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
    <div className='space-y-2'>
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
    <div className='flex items-center justify-between gap-4 rounded-lg border bg-muted/40 p-3'>
      <Label htmlFor={id} className='leading-5'>
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}
