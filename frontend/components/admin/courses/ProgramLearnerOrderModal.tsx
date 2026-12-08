"use client";

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { EnterpriseState } from "@/components/admin/shared/EnterpriseUI";
import { CourseStatusBadge } from "./CourseStatusBadge";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import api from "@/lib/api";
import type {
  LearningProgram,
  ProgramListResponse,
} from "@/types/admin-course-builder";

const PAGE_SIZE = 100;

async function fetchAllPrograms(signal: AbortSignal) {
  const firstPage = await api.get<ProgramListResponse>(
    `/admin/programs?page=1&pageSize=${PAGE_SIZE}`,
    { signal },
  );
  const remainingPages = await Promise.all(
    Array.from(
      { length: Math.max(0, firstPage.data.pagination.totalPages - 1) },
      (_, index) =>
        api.get<ProgramListResponse>(
          `/admin/programs?page=${index + 2}&pageSize=${PAGE_SIZE}`,
          { signal },
        ),
    ),
  );

  return [firstPage, ...remainingPages]
    .flatMap((response) => response.data.items)
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        a.learnerOrder - b.learnerOrder ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.id.localeCompare(b.id),
    );
}

function OrderForm({
  programs,
  onSaved,
  onClose,
}: {
  programs: LearningProgram[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const p = t.programs;
  const [items, setItems] = useState(programs);
  const { busy, run } = useBuilderMutation();

  return (
    <form
      className="space-y-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (
          await run(() =>
            api.patch("/admin/programs/reorder", {
              orderedIds: items.map((program) => program.id),
            }),
          )
        ) {
          onSaved();
        }
      }}
    >
      {items.length > 0 ? (
        <section aria-label={p.learnerOrder}>
          <AdminSortableList
            items={items}
            getKey={(program) => program.id}
            disabled={busy}
            getLabel={(program) => p.moveProgram(program.title)}
            onReorder={(from, to) =>
              setItems((current) => moveItem(current, from, to))
            }
            className="space-y-2"
            itemClassName="flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5 hover:border-primary/35"
            renderItem={(program, _index, { handle }) => (
              <>
                {handle}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">
                    {program.title}
                  </p>
                  {program.code ? (
                    <p className="truncate text-xs text-muted-foreground">
                      {program.code}
                    </p>
                  ) : null}
                </div>
                <CourseStatusBadge status={program.status} dict={t.courses} />
              </>
            )}
          />
        </section>
      ) : (
        <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {p.emptyTitle}
        </p>
      )}
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          {t.common.admin.cancel}
        </Button>
        <Button type="submit" disabled={busy || items.length === 0}>
          {p.saveOrder}
        </Button>
      </div>
    </form>
  );
}

export function ProgramLearnerOrderModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const [programs, setPrograms] = useState<LearningProgram[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchAllPrograms(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPrograms(result);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause);
      });
    return () => controller.abort();
  }, [revision]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="admin-console-theme max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>{t.programs.learnerOrder}</DialogTitle>
          <DialogDescription>{t.programs.learnerOrderHint}</DialogDescription>
        </DialogHeader>
        <EnterpriseState
          loading={programs === null && error === null}
          error={error}
          retry={() => {
            setError(null);
            setRevision((value) => value + 1);
          }}
        >
          {programs ? (
            <OrderForm
              programs={programs}
              onClose={onClose}
              onSaved={onSaved}
            />
          ) : null}
        </EnterpriseState>
      </DialogContent>
    </Dialog>
  );
}
