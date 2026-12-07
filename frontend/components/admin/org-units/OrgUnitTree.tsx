'use client';
import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ActiveBadge } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { useLocale } from '@/lib/i18n/use-locale';
import { userName } from '@/lib/admin-enterprise';
import type { OrgUnit } from '@/types/admin-org-rbac';

export function OrgUnitTree({
  tree,
  busy,
  onEdit,
  onDelete,
  onReorder,
}: {
  tree: OrgUnit[];
  busy: boolean;
  onEdit: (unit: OrgUnit) => void;
  onDelete: (unit: OrgUnit) => void;
  onReorder: (unit: OrgUnit, direction: 'up' | 'down') => void;
}) {
  const { locale, intlTag, t } = useLocale();
  const d = t.orgUnits,
    c = t.common.admin;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const rows: { unit: OrgUnit; depth: number; first: boolean; last: boolean }[] = [];
  const walk = (units: OrgUnit[], depth: number) =>
    units.forEach((unit, index) => {
      rows.push({ unit, depth, first: index === 0, last: index === units.length - 1 });
      if (!collapsed.has(unit.id)) walk(unit.children ?? [], depth + 1);
    });
  walk(tree, 0);
  return (
    <div className='overflow-hidden rounded-xl border bg-card'>
      <Table>
        <TableHeader className='bg-muted/40'>
          <TableRow>
            {[d.name, d.code, d.type, d.members, d.manager, c.status, c.actions].map(label => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ unit, depth, first, last }) => (
            <TableRow key={unit.id}>
              <TableCell>
                <div
                  className='flex min-w-48 items-center gap-2'
                  style={{ paddingInlineStart: Math.min(depth, 12) * 20 }}
                >
                  {unit.children?.length ? (
                    <Button
                      size='icon-sm'
                      variant='ghost'
                      aria-label={collapsed.has(unit.id) ? c.expand : c.collapse}
                      aria-expanded={!collapsed.has(unit.id)}
                      onClick={() =>
                        setCollapsed(previous => {
                          const next = new Set(previous);
                          if (next.has(unit.id)) next.delete(unit.id);
                          else next.add(unit.id);
                          return next;
                        })
                      }
                    >
                      {collapsed.has(unit.id) ? (
                        <ChevronRight aria-hidden />
                      ) : (
                        <ChevronDown aria-hidden />
                      )}
                    </Button>
                  ) : (
                    <span className='w-8' />
                  )}
                  <span
                    className='max-w-64 truncate font-medium'
                    title={resolveMultiLang(unit.nameI18n, locale)}
                  >
                    {resolveMultiLang(unit.nameI18n, locale)}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant='outline' className='font-mono'>
                  {unit.code}
                </Badge>
              </TableCell>
              <TableCell>
                <Badge variant='secondary'>
                  {unit.type === 'BRANCH' ? d.branch : d.department}
                </Badge>
              </TableCell>
              <TableCell className='tabular-nums'>
                {unit.memberCount.toLocaleString(intlTag)}
              </TableCell>
              <TableCell>
                {unit.manager ? (
                  <div>
                    <p>{userName(unit.manager)}</p>
                    <p className='text-xs text-muted-foreground'>{unit.manager.jobTitle}</p>
                  </div>
                ) : (
                  <span className='text-muted-foreground'>{d.unassigned}</span>
                )}
              </TableCell>
              <TableCell>
                <ActiveBadge active={unit.active} />
              </TableCell>
              <TableCell>
                <div className='flex justify-end gap-1'>
                  {[
                    {
                      icon: ArrowUp,
                      label: c.up,
                      disabled: first,
                      action: () => onReorder(unit, 'up'),
                    },
                    {
                      icon: ArrowDown,
                      label: c.down,
                      disabled: last,
                      action: () => onReorder(unit, 'down'),
                    },
                    { icon: Pencil, label: c.edit, disabled: false, action: () => onEdit(unit) },
                    {
                      icon: Trash2,
                      label: c.delete,
                      disabled: false,
                      action: () => onDelete(unit),
                    },
                  ].map(({ icon: Icon, label, disabled, action }) => (
                    <Button
                      key={label}
                      size='icon-sm'
                      variant='outline'
                      className='rounded-full'
                      aria-label={`${label}: ${resolveMultiLang(unit.nameI18n, locale)}`}
                      disabled={busy || disabled}
                      onClick={action}
                    >
                      <Icon aria-hidden />
                    </Button>
                  ))}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
