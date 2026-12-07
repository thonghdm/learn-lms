"use client";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { CourseBuilderItem } from "@/types/admin-course-builder";
import { FormActions, ReorderButtons } from "./builder/BuilderUI";
function OrderForm({
  courses,
  onSaved,
}: {
  courses: CourseBuilderItem[];
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [items, setItems] = useState(() =>
    [...courses].sort(
      (a, b) =>
        a.learnerDisplayOrder - b.learnerDisplayOrder ||
        a.title.localeCompare(b.title),
    ),
  );
  const { busy, run } = useBuilderMutation();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await run(() =>
            api.put("/admin/courses/learner-order", {
              orderedIds: items.map((item) => item.id),
            }),
          )
        )
          onSaved();
      }}
    >
      <ol className="max-h-[55dvh] space-y-2 overflow-y-auto">
        {items.map((item, index) => (
          <li
            key={item.id}
            className="flex items-center gap-3 rounded-lg border bg-muted/40 p-3"
          >
            <span className="text-sm tabular-nums">{index + 1}</span>
            <span className="min-w-0 flex-1 break-words text-sm font-medium">
              {item.title}
            </span>
            <ReorderButtons
              first={index === 0}
              last={index === items.length - 1}
              disabled={busy}
              onMove={(delta) =>
                setItems(moveItem(items, index, index + delta))
              }
            />
          </li>
        ))}
      </ol>
      {!items.length ? (
        <p className="text-sm text-muted-foreground">{t.common.admin.empty}</p>
      ) : null}
      <FormActions busy={busy} />
    </form>
  );
}
export function LearnerOrderModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const resource = useAdminResource<CourseBuilderItem[]>("/admin/courses");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t.courseBuilder.learnerOrder}</DialogTitle>
          <DialogDescription>{t.courseBuilder.orderHint}</DialogDescription>
        </DialogHeader>
        <EnterpriseState
          loading={resource.loading}
          error={resource.error}
          retry={resource.reload}
        >
          {resource.data ? (
            <OrderForm courses={resource.data} onSaved={onSaved} />
          ) : null}
        </EnterpriseState>
      </DialogContent>
    </Dialog>
  );
}
