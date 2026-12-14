"use client";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TeamTable } from "./team-shared";
import {
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type { UnitTreeRow } from "@/types/team-center";

export function TeamUnitTreeTable({ tree }: { tree: UnitTreeRow[] }) {
  const { t, locale } = useLocale();
  const d = t.teamCenter;
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) =>
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const visible: { row: UnitTreeRow; level: number }[] = [];
  const walk = (rows: UnitTreeRow[], level: number) => {
    for (const row of rows) {
      visible.push({ row, level });
      if (expandedIds.has(row.id)) walk(row.children, level + 1);
    }
  };
  walk(tree, 0);
  const headings = [
    d.unit,
    d.distinctEmployees,
    d.totalEnrollments,
    d.completedEnrollments,
    d.notCompletedEnrollments,
    d.completionRate,
    d.overdueEnrollments,
    d.averageProgress,
  ];
  return (
    <TeamTable>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {headings.map((h) => (
            <TableHead key={h}>{h}</TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {visible.map(({ row, level }) => (
          <TableRow
            className="interactive-row hover:bg-surface-hover"
            key={row.id}
          >
            <TableCell>
              <div
                className="flex min-w-52 items-center gap-2"
                style={{ paddingInlineStart: level * 20 }}
              >
                {row.children.length ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-expanded={expandedIds.has(row.id)}
                    aria-label={`${expandedIds.has(row.id) ? d.collapse : d.expand}: ${resolveMultiLang(row.nameI18n, locale) || row.code}`}
                    onClick={() => toggle(row.id)}
                  >
                    {expandedIds.has(row.id) ? (
                      <ChevronDown aria-hidden />
                    ) : (
                      <ChevronRight aria-hidden />
                    )}
                  </Button>
                ) : (
                  <span className="w-9 [@media(pointer:coarse)]:w-11" />
                )}
                <span
                  className={
                    row.isDirectRow ? "text-muted-foreground" : "font-medium"
                  }
                >
                  {resolveMultiLang(row.nameI18n, locale) || row.code}{" "}
                  {row.isDirectRow ? d.direct : null}
                </span>
              </div>
            </TableCell>
            <TableCell>{row.employeeCount}</TableCell>
            <TableCell>{row.requiredEnrollments}</TableCell>
            <TableCell>{row.completedEnrollments}</TableCell>
            <TableCell>{row.notCompletedEnrollments}</TableCell>
            <TableCell
              className={
                row.completionRate === 100
                  ? "text-success"
                  : row.completionRate < 50
                    ? "text-warning"
                    : ""
              }
            >
              {row.completionRate}%
            </TableCell>
            <TableCell
              className={row.overdueEnrollments ? "text-destructive" : ""}
            >
              {row.overdueEnrollments}
            </TableCell>
            <TableCell>{row.averageProgress}%</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </TeamTable>
  );
}
