'use client';
import { useState } from 'react';
import Link from 'next/link';
import { LockKeyhole, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { AdminPageHeader } from '@/components/admin/admin-ui';
import {
  DragHandleBadge,
  useDragReorder,
} from '@/components/admin/shared/AdminSortable';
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
import { moveItem } from '@/lib/admin-course-builder';
import { useLocale } from '@/lib/i18n/use-locale';
import { enterpriseError } from '@/lib/admin-enterprise';
import { cn } from '@/lib/utils';
import api from '@/lib/api';
import type { EnterpriseRole, RolesResponse } from '@/types/admin-org-rbac';

export default function RolesPage() {
  const { locale, intlTag, t } = useLocale();
  const c = t.common.admin,
    d = t.roles;
  const resource = useAdminResource<RolesResponse>('/admin/roles');
  const [optimistic, setOptimistic] = useState<EnterpriseRole[] | null>(null);
  const roles = optimistic ?? resource.data?.items ?? [];
  const movable = roles.filter((role) => !role.isSystemAdmin);
  const [action, setAction] = useState<{
    role: EnterpriseRole;
    type: 'delete' | 'default';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const reorderMovable = async (fromIndex: number, toIndex: number) => {
    if (
      busy ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      toIndex >= movable.length
    ) {
      return;
    }
    const nextMovable = moveItem(movable, fromIndex, toIndex);
    const systemAdmins = roles.filter((role) => role.isSystemAdmin);
    const reindexed = [
      ...systemAdmins,
      ...nextMovable.map((role, idx) => ({
        ...role,
        level: systemAdmins.length + idx + 1,
      })),
    ];
    setOptimistic(reindexed);
    setBusy(true);
    try {
      await api.patch('/admin/roles/reorder', {
        orderedIds: nextMovable.map((role) => role.id),
      });
      resource.reload();
    } catch (cause) {
      setOptimistic(null);
      toast.error(enterpriseError(cause, t));
    } finally {
      setBusy(false);
    }
  };

  const { getDragProps } = useDragReorder({
    onReorder: reorderMovable,
    disabled: busy || movable.length <= 1,
  });

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={d.title}
        description={d.description}
        action={
          <Button asChild>
            <Link href="/admin/roles/new">
              <Plus aria-hidden />
              {d.add}
            </Link>
          </Button>
        }
      />
      <EnterpriseState
        loading={resource.loading && !roles.length}
        error={resource.error}
        empty={!roles.length}
        retry={resource.reload}
      >
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                {[d.level, d.name, d.userCount, d.default, c.actions].map(
                  (label) => (
                    <TableHead key={label}>{label}</TableHead>
                  ),
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {roles.map((role) => {
                const movableIndex = movable.findIndex(
                  (item) => item.id === role.id,
                );
                const isMovable = !role.isSystemAdmin && movableIndex >= 0;
                const drag = isMovable
                  ? getDragProps(movableIndex, { dataId: role.id })
                  : null;

                return (
                  <TableRow
                    key={role.id}
                    {...(drag ? drag.dragProps : {})}
                    className={cn(
                      drag?.isDragging && 'opacity-45',
                      drag?.isDropTarget &&
                        'bg-primary/5 shadow-[inset_0_2px_0_0_var(--primary)]',
                    )}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {role.isSystemAdmin ? (
                          <>
                            <span className="inline-flex size-6 items-center justify-center">
                              <LockKeyhole
                                className="size-4 text-purple-600"
                                aria-label={d.locked}
                              />
                            </span>
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-purple-500/12 text-xs font-semibold text-purple-600 tabular-nums dark:text-purple-300">
                              {role.level.toLocaleString(intlTag)}
                            </span>
                          </>
                        ) : (
                          <DragHandleBadge
                            index={role.level - 1}
                            disabled={busy || movable.length <= 1}
                            label={resolveMultiLang(role.nameI18n, locale)}
                            onMoveDelta={(delta) =>
                              void reorderMovable(
                                movableIndex,
                                movableIndex + delta,
                              )
                            }
                          />
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      {resolveMultiLang(role.nameI18n, locale)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {(role.userCount ?? 0).toLocaleString(intlTag)}
                    </TableCell>
                    <TableCell>
                      {role.isDefault ? (
                        <Badge variant="info">{d.default}</Badge>
                      ) : !role.isSystemAdmin ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setAction({ role, type: 'default' })}
                        >
                          {d.setDefault}
                        </Button>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/admin/roles/${role.id}`}>{c.edit}</Link>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={
                            busy ||
                            role.isSystemAdmin ||
                            role.isDefault ||
                            Boolean(role.userCount)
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
      <p className="text-sm text-muted-foreground">{d.hierarchyHint}</p>
      <ConfirmActionDialog
        open={Boolean(action)}
        onOpenChange={(open) => !open && setAction(null)}
        title={action?.type === 'delete' ? d.deleteTitle : d.defaultTitle}
        description={`${action ? resolveMultiLang(action.role.nameI18n, locale) : ''}. ${action?.type === 'delete' ? d.deleteHint : d.defaultHint}`}
        destructive={action?.type === 'delete'}
        confirmLabel={action?.type === 'delete' ? c.delete : c.confirm}
        cancelLabel={c.cancel}
        onConfirm={async () => {
          if (!action) return;
          try {
            if (action.type === 'delete')
              await api.delete(`/admin/roles/${action.role.id}`);
            else
              await api.patch(`/admin/roles/${action.role.id}/set-default`, {});
            toast.success(c.saved);
            setOptimistic(null);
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
