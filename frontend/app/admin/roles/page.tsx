'use client';
import { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUp, LockKeyhole, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import { ConfirmActionDialog } from '@/components/admin/shared/ConfirmActionDialog';
import { EnterpriseState } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAdminResource } from '@/hooks/useAdminResource';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError } from '@/lib/admin-enterprise';
import api from '@/lib/api';
import type { EnterpriseRole, RolesResponse } from '@/types/admin-org-rbac';

export default function RolesPage() {
  const { locale, intlTag, t } = useLocale();
  const c = t.common.admin,
    d = t.roles;
  const resource = useAdminResource<RolesResponse>('/admin/roles');
  const roles = resource.data?.items ?? [];
  const [action, setAction] = useState<{ role: EnterpriseRole; type: 'delete' | 'default' } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const reorder = async (index: number, direction: number) => {
    const movable = roles.filter(role => !role.isSystemAdmin);
    const next = index + direction;
    if (!movable[next]) return;
    [movable[index], movable[next]] = [movable[next], movable[index]];
    setBusy(true);
    try {
      await api.patch('/admin/roles/reorder', { orderedIds: movable.map(role => role.id) });
      resource.reload();
    } catch (cause) {
      toast.error(enterpriseError(cause, t));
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
          <Button asChild>
            <Link href='/admin/roles/new'>
              <Plus aria-hidden />
              {d.add}
            </Link>
          </Button>
        }
      />
      <EnterpriseState
        loading={resource.loading}
        error={resource.error}
        empty={!roles.length}
        retry={resource.reload}
      >
        <div className='overflow-hidden rounded-xl border bg-card'>
          <Table>
            <TableHeader className='bg-muted/40'>
              <TableRow>
                {[d.level, d.name, d.userCount, d.default, c.actions].map(label => (
                  <TableHead key={label}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map(role => {
                const index = roles
                  .filter(item => !item.isSystemAdmin)
                  .findIndex(item => item.id === role.id);
                return (
                  <TableRow key={role.id}>
                    <TableCell>
                      <div className='flex items-center gap-2'>
                        <span className='w-6 font-semibold tabular-nums'>
                          {role.level.toLocaleString(intlTag)}
                        </span>
                        {role.isSystemAdmin ? (
                          <LockKeyhole className='size-4 text-purple-600' aria-label={d.locked} />
                        ) : (
                          <div className='flex gap-1'>
                            <Button
                              size='icon-sm'
                              variant='outline'
                              className='rounded-full'
                              disabled={busy || index === 0}
                              aria-label={`${c.up}: ${resolveMultiLang(role.nameI18n, locale)}`}
                              onClick={() => void reorder(index, -1)}
                            >
                              <ArrowUp aria-hidden />
                            </Button>
                            <Button
                              size='icon-sm'
                              variant='outline'
                              className='rounded-full'
                              disabled={
                                busy ||
                                index === roles.filter(item => !item.isSystemAdmin).length - 1
                              }
                              aria-label={`${c.down}: ${resolveMultiLang(role.nameI18n, locale)}`}
                              onClick={() => void reorder(index, 1)}
                            >
                              <ArrowDown aria-hidden />
                            </Button>
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className='font-medium'>
                      {resolveMultiLang(role.nameI18n, locale)}
                    </TableCell>
                    <TableCell className='tabular-nums'>
                      {(role.userCount ?? 0).toLocaleString(intlTag)}
                    </TableCell>
                    <TableCell>
                      {role.isDefault ? (
                        <Badge variant='info'>{d.default}</Badge>
                      ) : !role.isSystemAdmin ? (
                        <Button
                          size='sm'
                          variant='ghost'
                          disabled={busy}
                          onClick={() => setAction({ role, type: 'default' })}
                        >
                          {d.setDefault}
                        </Button>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className='flex justify-end gap-2'>
                        <Button asChild variant='outline' size='sm'>
                          <Link href={`/admin/roles/${role.id}`}>{c.edit}</Link>
                        </Button>
                        <Button
                          size='sm'
                          variant='ghost'
                          disabled={
                            busy || role.isSystemAdmin || role.isDefault || Boolean(role.userCount)
                          }
                          onClick={() => setAction({ role, type: 'delete' })}
                        >
                          {c.delete}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </EnterpriseState>
      <p className='text-sm text-muted-foreground'>{d.hierarchyHint}</p>
      <ConfirmActionDialog
        open={Boolean(action)}
        onOpenChange={open => !open && setAction(null)}
        title={action?.type === 'delete' ? d.deleteTitle : d.defaultTitle}
        description={`${action ? resolveMultiLang(action.role.nameI18n, locale) : ''}. ${action?.type === 'delete' ? d.deleteHint : d.defaultHint}`}
        destructive={action?.type === 'delete'}
        confirmLabel={action?.type === 'delete' ? c.delete : c.confirm}
        cancelLabel={c.cancel}
        onConfirm={async () => {
          if (!action) return;
          try {
            if (action.type === 'delete') await api.delete(`/admin/roles/${action.role.id}`);
            else await api.patch(`/admin/roles/${action.role.id}/set-default`, {});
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
