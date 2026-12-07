"use client";
import { Fragment, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import type { Tag } from "@/types/admin-tags-media";

export function TagTable({
  tags,
  onEdit,
  onDelete,
}: {
  tags: Tag[];
  onEdit: (tag: Tag) => void;
  onDelete: (tag: Tag) => void;
}) {
  const { locale, intlTag, t } = useLocale();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const d = t.tags,
    c = t.common.admin;
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            {[d.name, d.languages, d.usage, c.actions].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {tags.map((tag) => {
            const open = expanded.has(tag.id),
              name = resolveMultiLang(tag.nameI18n, locale);
            return (
              <Fragment key={tag.id}>
                <TableRow>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`${open ? d.collapse : d.expand}: ${name}`}
                        aria-expanded={open}
                        aria-controls={`tag-usage-${tag.id}`}
                        onClick={() =>
                          setExpanded((previous) => {
                            const next = new Set(previous);
                            if (open) next.delete(tag.id);
                            else next.add(tag.id);
                            return next;
                          })
                        }
                      >
                        {open ? (
                          <ChevronDown aria-hidden />
                        ) : (
                          <ChevronRight aria-hidden />
                        )}
                      </Button>
                      <span
                        className="max-w-80 truncate font-medium"
                        title={name}
                      >
                        {name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {(["vi", "zh-TW", "en"] as const)
                        .filter((key) => tag.nameI18n[key]?.trim())
                        .map((key) => (
                          <Badge variant="secondary" key={key}>
                            {t.common.multiLang[key]}
                          </Badge>
                        ))}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {d.courses}: {tag.courseCount.toLocaleString(intlTag)} ·{" "}
                    {d.questions}: {tag.questionCount.toLocaleString(intlTag)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-2">
                      <Button
                        size="icon-sm"
                        variant="outline"
                        className="rounded-full"
                        aria-label={`${c.edit}: ${name}`}
                        onClick={() => onEdit(tag)}
                      >
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="icon-sm"
                        variant="outline"
                        className="rounded-full"
                        aria-label={`${c.delete}: ${name}`}
                        onClick={() => onDelete(tag)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {open ? (
                  <TableRow id={`tag-usage-${tag.id}`} className="bg-muted/30">
                    <TableCell colSpan={4}>
                      <div className="flex flex-wrap gap-4 px-10 py-2 text-sm">
                        <span>
                          {d.courses}:{" "}
                          <strong>
                            {tag.courseCount.toLocaleString(intlTag)}
                          </strong>
                        </span>
                        <span>
                          {d.questions}:{" "}
                          <strong>
                            {tag.questionCount.toLocaleString(intlTag)}
                          </strong>
                        </span>
                      </div>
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
