"use client";
import { Fragment, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ExpandToggleButton } from "@/components/ui/expand-toggle";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DragHandleBadge,
  useDragReorder,
} from "@/components/admin/shared/AdminSortable";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { OrgUnitMembers } from "./OrgUnitMembers";
import { useLocale } from "@/lib/i18n/use-locale";
import { userName } from "@/lib/admin-enterprise";
import { cn } from "@/lib/utils";
import type { OrgUnit, OrgUnitMember } from "@/types/admin-org-rbac";

export function OrgUnitTree({
  tree,
  busy,
  page,
  pageSize,
  membersRevision,
  onEdit,
  onDelete,
  onReorder,
  onTransfer,
}: {
  tree: OrgUnit[];
  busy: boolean;
  page: number;
  pageSize: number;
  membersRevision: number;
  onEdit: (unit: OrgUnit) => void;
  onDelete: (unit: OrgUnit) => void;
  onReorder: (unit: OrgUnit, delta: number) => void;
  onTransfer: (member: OrgUnitMember, unit: OrgUnit) => void;
}) {
  const { locale, t } = useLocale();
  const d = t.orgUnits,
    c = t.common.admin;
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [visited, setVisited] = useState<Set<string>>(new Set());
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
      walk(unit.children ?? [], depth + 1);
    });
  walk(tree, 0);

  const toggleUnit = (unitId: string) => {
    setVisited((previous) => new Set(previous).add(unitId));
    setOpened((previous) => {
      const next = new Set(previous);
      if (next.has(unitId)) next.delete(unitId);
      else next.add(unitId);
      return next;
    });
  };

  const { getDragProps } = useDragReorder({
    disabled: busy,
    onReorder: (fromIndex, toIndex) => {
      const from = rows[fromIndex],
        to = rows[toIndex];
      if (!from || !to || from.unit.parentId !== to.unit.parentId) return;
      const delta = to.siblingIndex - from.siblingIndex;
      if (delta) onReorder(from.unit, delta);
    },
  });
  const offset = (page - 1) * pageSize;

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>{d.name}</TableHead>
            <TableHead>{d.members}</TableHead>
            <TableHead>{d.manager}</TableHead>
            <TableHead>{c.status}</TableHead>
            <TableHead className="text-end">{c.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows
            .slice(offset, offset + pageSize)
            .map(({ unit, depth, siblingIndex, siblingCount }, index) => {
              const canMove = !busy && siblingCount > 1;
              const { dragProps, isDragging, isDropTarget } = getDragProps(
                offset + index,
                {
                  itemDisabled: !canMove,
                  canDropFrom: (from) =>
                    rows[from]?.unit.parentId === unit.parentId,
                  dataId: unit.id,
                },
              );
              const name = resolveMultiLang(unit.nameI18n, locale);
              const expanded = opened.has(unit.id);
              const typeBadge =
                unit.type === "BRANCH"
                  ? {
                      label: d.branch,
                      className:
                        "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                    }
                  : depth === 0
                    ? {
                        label: d.headquarters,
                        className:
                          "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
                      }
                    : {
                        label: d.department,
                        className:
                          "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
                      };

              return (
                <Fragment key={unit.id}>
                  <TableRow
                    {...dragProps}
                    className={cn(
                      expanded && "bg-primary/[0.03]",
                      isDragging && "opacity-45",
                      isDropTarget &&
                        "bg-primary/5 shadow-[inset_0_2px_0_0_var(--primary)]",
                    )}
                  >
                    <TableCell>
                      <div
                        className="flex min-w-52 items-center gap-3"
                        style={{ paddingInlineStart: Math.min(depth, 12) * 20 }}
                      >
                        <ExpandToggleButton
                          expanded={expanded}
                          aria-label={`${expanded ? c.collapse : c.expand}: ${name}`}
                          aria-controls={`members-${unit.id}`}
                          onClick={() => toggleUnit(unit.id)}
                        />
                        <button
                          type="button"
                          onClick={() => toggleUnit(unit.id)}
                          className="min-w-0 flex-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
                        >
                          <p
                            className="max-w-72 truncate font-semibold text-foreground"
                            title={name}
                          >
                            {name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "h-5 px-1.5 text-[11px] font-medium",
                                typeBadge.className,
                              )}
                            >
                              {typeBadge.label}
                            </Badge>
                            <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                              {unit.code}
                            </span>
                          </div>
                        </button>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {unit.memberCount > 0 ? (
                        <Badge
                          variant="outline"
                          className="border-primary/20 bg-primary/8 font-medium text-primary tabular-nums"
                        >
                          {d.memberCount(unit.memberCount)}
                        </Badge>
                      ) : (
                        <span className="text-sm text-muted-foreground tabular-nums">
                          {d.memberCount(unit.memberCount)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {unit.manager ? (
                        <div>
                          <p className="font-medium text-foreground">
                            {userName(unit.manager)}
                          </p>
                          {unit.manager.jobTitle ? (
                            <p className="text-xs text-muted-foreground">
                              {unit.manager.jobTitle}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span
                          className="text-muted-foreground"
                          aria-label={d.unassigned}
                        >
                          —
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant="outline"
                        className={
                          unit.active
                            ? "border-success/25 bg-success-soft text-success"
                            : "bg-muted text-muted-foreground"
                        }
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "size-1.5 rounded-full",
                            unit.active ? "bg-success" : "bg-muted-foreground",
                          )}
                        />
                        {unit.active ? c.active : c.inactive}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1.5">
                        <DragHandleBadge
                          index={siblingIndex}
                          showIndex={false}
                          disabled={!canMove}
                          label={name}
                          onMoveDelta={(delta) => {
                            const target = siblingIndex + delta;
                            if (target >= 0 && target < siblingCount)
                              onReorder(unit, delta);
                          }}
                        />
                        <Button
                          size="icon-sm"
                          variant="outline"
                          className="size-8 rounded-full text-muted-foreground hover:text-primary"
                          aria-label={`${c.edit}: ${name}`}
                          disabled={busy}
                          onClick={() => onEdit(unit)}
                        >
                          <Pencil aria-hidden className="size-3.5" />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="outline"
                          className="size-8 rounded-full text-destructive hover:bg-destructive-soft"
                          aria-label={`${c.delete}: ${name}`}
                          disabled={busy}
                          onClick={() => onDelete(unit)}
                        >
                          <Trash2 aria-hidden className="size-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {visited.has(unit.id) ? (
                    <TableRow
                      hidden={!expanded}
                      className="bg-muted/20 hover:bg-muted/20"
                    >
                      <TableCell
                        colSpan={5}
                        id={`members-${unit.id}`}
                        className="px-4 py-3 sm:px-6"
                      >
                        <OrgUnitMembers
                          unit={unit}
                          revision={membersRevision}
                          onTransfer={onTransfer}
                        />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
        </TableBody>
      </Table>
    </div>
  );
}
