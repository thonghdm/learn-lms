'use client';
import { useState } from 'react';
import { ChevronDown, ChevronRight, Pencil, Trash2 } from 'lucide-react';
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
import {
  DragHandleBadge,
  useDragReorder,
} from '@/components/admin/shared/AdminSortable';
import { ActiveBadge } from '@/components/admin/shared/EnterpriseUI';
import { resolveMultiLang } from '@/components/admin/shared/MultiLangInput';
import { useLocale } from '@/lib/i18n/use-locale';
import { userName } from '@/lib/admin-enterprise';
import { cn } from '@/lib/utils';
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
  onReorder: (unit: OrgUnit, delta: number) => void;
}) {
  const { locale, intlTag, t } = useLocale();
  const d = t.orgUnits,
    c = t.common.admin;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const rows: {
    unit: OrgUnit;
    depth: number;
    siblingIndex: number;
    siblingCount: number;
  }[] = [];
  const walk = (units: OrgUnit[], depth: number) =>
    units.forEach((unit, index) => {
      rows.push({
        unit,
        depth,
        siblingIndex: index,
        siblingCount: units.length,
      });
      if (!collapsed.has(unit.id)) walk(unit.children ?? [], depth + 1);
    });
  walk(tree, 0);

  const { getDragProps } = useDragReorder({
    disabled: busy,
    onReorder: (fromRowIdx, toRowIdx) => {
      const fromRow = rows[fromRowIdx];
      const toRow = rows[toRowIdx];
      if (
        !fromRow ||
        !toRow ||
        fromRow.unit.parentId !== toRow.unit.parentId
      ) {
        return;
      }
      const delta = toRow.siblingIndex - fromRow.siblingIndex;
      if (delta !== 0) onReorder(fromRow.unit, delta);
    },
  });

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            {[
              d.name,
              d.code,
              d.type,
              d.members,
              d.manager,
              c.status,
              c.actions,
            ].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ unit, depth, siblingIndex, siblingCount }, rowIndex) => {
            const canMove = !busy && siblingCount > 1;
            const { dragProps, isDragging, isDropTarget } = getDragProps(
              rowIndex,
              {
                itemDisabled: !canMove,
                canDropFrom: (fromIdx) =>
                  rows[fromIdx]?.unit.parentId === unit.parentId,
                dataId: unit.id,
              },
            );
            const name = resolveMultiLang(unit.nameI18n, locale);

            return (
              <TableRow
                key={unit.id}
                {...dragProps}
                className={cn(
                  isDragging && 'opacity-45',
                  isDropTarget &&
                    'bg-primary/5 shadow-[inset_0_2px_0_0_var(--primary)]',
                )}
              >
                <TableCell>
                  <div
                    className="flex min-w-48 items-center gap-2"
                    style={{ paddingInlineStart: Math.min(depth, 12) * 20 }}
                  >
                    <DragHandleBadge
                      index={siblingIndex}
                      showIndex={false}
                      disabled={!canMove}
                      label={name}
                      onMoveDelta={(delta) => {
                        const target = siblingIndex + delta;
                        if (target >= 0 && target < siblingCount) {
                          onReorder(unit, delta);
                        }
                      }}
                    />
                    {unit.children?.length ? (
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={
                          collapsed.has(unit.id) ? c.expand : c.collapse
                        }
                        aria-expanded={!collapsed.has(unit.id)}
                        onClick={() =>
                          setCollapsed((previous) => {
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
                      <span className="w-6 shrink-0" />
                    )}
                    <span className="max-w-64 truncate font-medium" title={name}>
                      {name}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="font-mono">
                    {unit.code}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">
                    {unit.type === 'BRANCH' ? d.branch : d.department}
                  </Badge>
                </TableCell>
                <TableCell className="tabular-nums">
                  {unit.memberCount.toLocaleString(intlTag)}
                </TableCell>
                <TableCell>
                  {unit.manager ? (
                    <div>
                      <p>{userName(unit.manager)}</p>
                      <p className="text-xs text-muted-foreground">
                        {unit.manager.jobTitle}
                      </p>
                    </div>
                  ) : (
                    <span className="text-muted-foreground">
                      {d.unassigned}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <ActiveBadge active={unit.active} />
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1.5">
                    <Button
                      size="icon-sm"
                      variant="outline"
                      className="size-8 rounded-full text-muted-foreground hover:border-primary/40 hover:text-primary"
                      aria-label={`${c.edit}: ${name}`}
                      disabled={busy}
                      onClick={() => onEdit(unit)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="outline"
                      className="size-8 rounded-full text-destructive/80 hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                      aria-label={`${c.delete}: ${name}`}
                      disabled={busy}
                      onClick={() => onDelete(unit)}
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
