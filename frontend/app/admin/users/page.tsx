'use client';
import { useRef, useState } from 'react';
import { Download, Plus, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import { AccountStats } from '@/components/admin/users/AccountStats';
import { EnterpriseUserTable } from '@/components/admin/users/EnterpriseUserTable';
import { CreateAccountModal } from '@/components/admin/users/CreateAccountModal';
import { CsvImportModal } from '@/components/admin/shared/CsvImportModal';
import { ConfirmActionDialog } from '@/components/admin/shared/ConfirmActionDialog';
import {
  EnterprisePagination,
  EnterpriseSelect,
  EnterpriseState,
} from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { Button, ButtonLoading } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAdminResource, useDebouncedValue } from '@/hooks/useAdminResource';
import { useLocale } from '@/lib/i18n/use-locale';
import { useSiteSettings } from '@/lib/site-settings-context';
import { downloadCsv, enterpriseError, flattenUnits, userName } from '@/lib/admin-enterprise';
import api from '@/lib/api';
import type { EnterpriseUser, OrgUnitsResponse, UsersResponse } from '@/types/admin-org-rbac';

export default function UsersPage() {
  const { locale, t } = useLocale();
  const { settings } = useSiteSettings();
  const c = t.common.admin,
    d = t.users;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search);
  const [filters, setFilters] = useState({ orgUnitId: '', status: 'ALL' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const exportingLock = useRef(false);
  const [exporting, setExporting] = useState(false);
  const [changing, setChanging] = useState<EnterpriseUser | null>(null);
  const filterParams = new URLSearchParams();
  if (debounced.trim()) filterParams.set('search', debounced.trim());
  Object.entries(filters).forEach(([key, value]) => {
    if (value) filterParams.set(key, value);
  });
  const params = new URLSearchParams(filterParams);
  params.set('paginated', 'true');
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  const resource = useAdminResource<UsersResponse>(`/admin/users?${params}`, { keepPreviousData: true });
  const units = useAdminResource<OrgUnitsResponse>('/admin/org-units?pageSize=100');
  const filter = (key: keyof typeof filters, value: string) => {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  };
  const exportUsers = async () => {
    if (exportingLock.current) return;
    exportingLock.current = true;
    setExporting(true);
    try {
      const response = await api.get('/admin/users/export.csv', {
        params: Object.fromEntries(filterParams),
        responseType: 'blob',
      });
      downloadCsv(response.data, `${d.title}.csv`);
    } catch (cause) {
      toast.error(enterpriseError(cause, t));
    } finally {
      exportingLock.current = false;
      setExporting(false);
    }
  };
  const full = resource.data ? resource.data.quota.used >= resource.data.quota.limit : true;
  return (
    <div className='space-y-5'>
      <AdminPageHeader
        title={d.title}
        description={d.description}
        action={
          <Button disabled={full} onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            {d.add}
          </Button>
        }
      />
      {resource.data ? (
        <AccountStats quota={resource.data.quota} mbti={resource.data.mbti} />
      ) : null}
      <div className='space-y-4 rounded-xl border bg-card p-4'>
        <div className='flex flex-wrap gap-3'>
          <Input
            className='min-w-48 flex-1'
            value={search}
            aria-label={d.search}
            placeholder={d.search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <ButtonLoading variant='outline' disabled={exporting} loading={exporting} loadingText={t.common.loading.exporting} onClick={() => void exportUsers()}>
            <Download aria-hidden />
            {c.exportCsv}
          </ButtonLoading>
          <Button variant='outline' onClick={() => setImporting(true)}>
            <Upload aria-hidden />
            {c.importCsv}
          </Button>
        </div>
        <div className='grid gap-3 sm:grid-cols-2'>
          <EnterpriseSelect
            label={d.orgUnit}
            value={filters.orgUnitId}
            disabled={units.loading}
            onValueChange={value => filter('orgUnitId', value)}
            options={[
              { value: '', label: d.allUnits },
              ...flattenUnits(units.data?.tree ?? []).map(unit => ({
                value: unit.id,
                label: resolveMultiLang(unit.nameI18n, locale),
              })),
            ]}
          />
          <EnterpriseSelect
            label={d.accountStatus}
            value={filters.status}
            onValueChange={value => filter('status', value)}
            options={[
              { value: 'ALL', label: c.all },
              { value: 'ACTIVE', label: c.active },
              { value: 'SUSPENDED', label: c.inactive },
            ]}
          />
        </div>
      </div>
      <EnterpriseState
        loading={resource.loading}
        isRefreshing={resource.isRefreshing}
        columns={settings.mbtiEnabled ? 7 : 6}
        error={resource.error}
        empty={resource.data?.items.length === 0}
        retry={resource.reload}
      >
        <EnterpriseUserTable users={resource.data?.items ?? []} onStatus={setChanging} />
      </EnterpriseState>
      {resource.data ? (
        <EnterprisePagination
          disabled={resource.loading}
          pagination={resource.data.pagination}
          onPage={setPage}
          onSize={size => {
            setPageSize(size);
            setPage(1);
          }}
        />
      ) : null}
      {creating ? (
        <CreateAccountModal onClose={() => setCreating(false)} onSaved={resource.reload} />
      ) : null}
      {importing ? (
        <CsvImportModal
          endpoint='/admin/users/import'
          hint={d.importHint}
          onClose={() => setImporting(false)}
          onImported={resource.reload}
        />
      ) : null}
      <ConfirmActionDialog
        open={Boolean(changing)}
        onOpenChange={open => !open && setChanging(null)}
        title={changing?.active ? d.suspendTitle : d.activateTitle}
        description={`${changing ? userName(changing) : ''}. ${d.statusHint}`}
        destructive={changing?.active}
        confirmLabel={changing?.active ? d.suspend : d.activate}
        cancelLabel={c.cancel}
        onConfirm={async () => {
          if (!changing) return;
          try {
            await api.patch(`/admin/users/${changing.id}/status`, { active: !changing.active });
            toast.success(c.saved);
            resource.reload();
          } catch (cause) {
            toast.error(enterpriseError(cause, t));
            throw cause;
          }
        }}
      />
    </div>
  );
}
