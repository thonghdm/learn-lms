"use client";
import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { useAdminResource } from "@/hooks/useAdminResource";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type { CourseBuilderItem } from "@/types/admin-course-builder";
import { FormActions } from "./builder/BuilderUI";

function OrderForm({
  mutation,
  courses,
  onSaved,
}: {
  courses: CourseBuilderItem[];
  mutation: ReturnType<typeof useBuilderMutation>;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const { busy, run } = mutation;
  const [items, setItems] = useState(courses);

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
      {items.length > 0 ? (
        <AdminSortableList
          items={items}
          getKey={(item) => item.id}
          disabled={busy}
          getLabel={(item) => item.title}
          onReorder={(from, to) => setItems((prev) => moveItem(prev, from, to))}
          className="max-h-[55dvh] space-y-2 overflow-y-auto pr-1"
          itemClassName="flex items-center gap-3 rounded-xl border bg-card p-3 hover:border-primary/35"
          renderItem={(item, _index, { handle }) => (
            <>
              {handle}
              <span className="min-w-0 flex-1 break-words text-sm font-medium text-foreground">
                {item.title}
              </span>
            </>
          )}
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t.common.admin.empty}</p>
      )}
      {items.length > 0 ? <FormActions busy={busy} /> : null}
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
  const mutation = useBuilderMutation();
  const resource = useAdminResource<CourseBuilderItem[]>("/admin/courses?sort=display_order");
  return (
    <Dialog open onOpenChange={(open) => !open && !mutation.busy && onClose()}>
      <DialogContent
        onEscapeKeyDown={(event) => { if (mutation.busy) event.preventDefault(); }}
        onPointerDownOutside={(event) => { if (mutation.busy) event.preventDefault(); }}
        closeLabel={t.common.admin.close}
        className="admin-console-theme sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t.courseBuilder.learnerOrder}</DialogTitle>
          <DialogDescription>{t.courseBuilder.orderHint}</DialogDescription>
        </DialogHeader>
        <EnterpriseState
          skeletonVariant="list"
          loading={resource.loading}
          error={resource.error}
          retry={resource.reload}
        >
          {resource.data ? (
            <OrderForm mutation={mutation} courses={resource.data} onSaved={onSaved} />
          ) : null}
        </EnterpriseState>
      </DialogContent>
    </Dialog>
  );
}
