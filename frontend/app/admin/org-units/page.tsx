'use client';
import { useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import { OrgUnitModal } from '@/components/admin/org-units/OrgUnitModal';
import { OrgUnitTree } from '@/components/admin/org-units/OrgUnitTree';
import { CsvImportModal } from '@/components/admin/shared/CsvImportModal';
import { ConfirmActionDialog } from '@/components/admin/shared/ConfirmActionDialog';
import { EnterpriseState } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useAdminResource, useDebouncedValue } from '@/hooks/useAdminResource';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError, flattenUnits } from '@/lib/admin-enterprise';
import api from '@/lib/api';
import type { OrgUnit, OrgUnitsResponse } from '@/types/admin-org-rbac';

export default function OrgUnitsPage() {
  const { locale, t } = useLocale();
  const c = t.common.admin,
    d = t.orgUnits;
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search);
  const resource = useAdminResource<OrgUnitsResponse>(
    `/admin/org-units?search=${encodeURIComponent(debounced)}&pageSize=100`,
  );
  const all = useAdminResource<OrgUnitsResponse>('/admin/org-units?pageSize=100');
  const [editing, setEditing] = useState<OrgUnit | 'new' | null>(null);
  const [deleting, setDeleting] = useState<OrgUnit | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const reload = () => {
    resource.reload();
    all.reload();
  };
  const reorder = async (unit: OrgUnit, delta: number) => {
    const steps = Math.abs(delta);
    if (!steps) return;
    const direction = delta < 0 ? 'up' : 'down';
    setBusy(true);
    try {
      for (let i = 0; i < steps; i++) {
        await api.patch(`/admin/org-units/${unit.id}/reorder`, { direction });
      }
      reload();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className='space-y-5'>
      <AdminPageHeader
        title={d.title}
        description={d.description}
        action={
          <div className='flex flex-wrap gap-2'>
            <Button variant='outline' onClick={() => setImporting(true)}>
              <Upload aria-hidden />
              {c.importCsv}
            </Button>
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              {d.add}
            </Button>
          </div>
        }
      />
      <Input
        value={search}
        onChange={e => setSearch(e.target.value)}
        placeholder={d.search}
        aria-label={d.search}
        className='max-w-md'
      />
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        empty={!resource.data?.tree.length}
        retry={resource.reload}
      >
        <OrgUnitTree
          tree={resource.data?.tree ?? []}
          busy={busy}
          onEdit={setEditing}
          onDelete={setDeleting}
          onReorder={(unit, delta) => void reorder(unit, delta)}
        />
      </EnterpriseState>
      {editing ? (
        <OrgUnitModal
          unit={editing === 'new' ? undefined : editing}
          units={flattenUnits(all.data?.tree ?? [])}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      ) : null}
      {importing ? (
        <CsvImportModal
          endpoint='/admin/org-units/import'
          hint={d.importHint}
          onClose={() => setImporting(false)}
          onImported={reload}
        />
      ) : null}
      <ConfirmActionDialog
        open={Boolean(deleting)}
        onOpenChange={open => !open && setDeleting(null)}
        title={d.deleteTitle}
        description={`${deleting ? resolveMultiLang(deleting.nameI18n, locale) : ''}. ${d.deleteHint}`}
        confirmLabel={c.delete}
        cancelLabel={c.cancel}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api.delete(`/admin/org-units/${deleting.id}`);
            toast.success(c.deleted);
            reload();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </div>
  );
}
