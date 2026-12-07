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
import { moveItem } from '@/lib/admin-course-builder';
import api from '@/lib/api';
import type { OrgUnit, OrgUnitsResponse } from '@/types/admin-org-rbac';

function reorderTreeNode(
  nodes: OrgUnit[],
  unitId: string,
  delta: number,
): OrgUnit[] {
  const idx = nodes.findIndex((n) => n.id === unitId);
  if (idx >= 0) {
    const target = Math.max(0, Math.min(nodes.length - 1, idx + delta));
    return moveItem(nodes, idx, target);
  }
  return nodes.map((node) =>
    node.children?.length
      ? { ...node, children: reorderTreeNode(node.children, unitId, delta) }
      : node,
  );
}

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
  const [optimisticTree, setOptimisticTree] = useState<OrgUnit[] | null>(null);
  const tree = optimisticTree ?? resource.data?.tree ?? [];
  const reload = () => {
    setOptimisticTree(null);
    resource.reload();
    all.reload();
  };
  const reorder = async (unit: OrgUnit, delta: number) => {
    const steps = Math.abs(delta);
    if (!steps) return;
    const direction = delta < 0 ? 'up' : 'down';
    setOptimisticTree(reorderTreeNode(tree, unit.id, delta));
    setBusy(true);
    try {
      for (let i = 0; i < steps; i++) {
        await api.patch(`/admin/org-units/${unit.id}/reorder`, { direction });
      }
      resource.reload();
      all.reload();
    } catch (error) {
      setOptimisticTree(null);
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
        onChange={e => {
          setOptimisticTree(null);
          setSearch(e.target.value);
        }}
        placeholder={d.search}
        aria-label={d.search}
        className='max-w-md'
      />
      <EnterpriseState
        loading={resource.loading && !tree.length}
        error={resource.error}
        empty={!tree.length}
        retry={resource.reload}
      >
        <OrgUnitTree
          tree={tree}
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
