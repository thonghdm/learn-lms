"use client";
import { useCallback, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { moveItem } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  Chapter,
  CourseBuilderDetail,
} from "@/types/admin-course-builder";
import { ChapterEditor } from "./ChapterEditor";
import { ReorderButtons, panelClass } from "./BuilderUI";
export function ChaptersTab({
  course,
  onSaved,
  onDirtyChange,
}: {
  course: CourseBuilderDetail;
  onSaved: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const [selected, setSelected] = useState<string | null>(
    course.lessons[0]?.id ?? null,
  );
  const [adding, setAdding] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [deleting, setDeleting] = useState<Chapter | null>(null);
  const { busy, run } = useBuilderMutation();
  const chapter = course.lessons.find((item) => item.id === selected) ?? null;
  const reportDirty = useCallback(
    (value: boolean) => {
      setDirty(value);
      onDirtyChange(value);
    },
    [onDirtyChange],
  );
  const choose = (work: () => void) => {
    if (dirty) setPending(() => work);
    else work();
  };
  return (
    <div className="space-y-4">
      {course.unvectorizedCount > 0 ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-warning-soft p-4 text-warning"
        >
          <span>
            {b.needsAnalysis}: {course.unvectorizedCount}
          </span>
          <Button
            disabled={busy || dirty}
            onClick={async () => {
              if (
                await run(
                  () => api.post(`/admin/courses/${course.id}/vectorize`),
                  b.analysisDone,
                )
              )
                onSaved();
            }}
          >
            {b.analyze}
          </Button>
        </div>
      ) : null}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
        <section className={`${panelClass} min-w-0 space-y-3`}>
          <Button
            className="w-full"
            disabled={busy || adding}
            onClick={() =>
              choose(() => {
                setAdding(true);
                setSelected(null);
              })
            }
          >
            <Plus aria-hidden />
            {b.addChapter}
          </Button>
          <ol className="space-y-2">
            {course.lessons.map((item, index) => (
              <li
                key={item.id}
                className={`space-y-2 rounded-lg border p-3 ${selected === item.id ? "border-primary bg-primary/5" : "bg-background"}`}
              >
                <div className="flex items-start gap-2">
                  <span className="rounded bg-muted px-2 py-1 text-xs tabular-nums">
                    {index + 1}
                  </span>
                  <button
                    type="button"
                    className="min-w-0 flex-1 break-words text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() =>
                      selected !== item.id &&
                      choose(() => {
                        setAdding(false);
                        setSelected(item.id);
                      })
                    }
                  >
                    {item.title}
                  </button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={busy || dirty}
                    aria-label={t.common.admin.delete}
                    onClick={() => setDeleting(item)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge variant="secondary">
                    {b.readTime}: {item.minReadMinutes}
                  </Badge>
                  <Badge variant="outline">
                    {item.vectorizedAt ? b.analyzed : b.needsAnalysis}
                  </Badge>
                </div>
                <ReorderButtons
                  first={index === 0}
                  last={index === course.lessons.length - 1}
                  disabled={busy || dirty}
                  onMove={async (delta) => {
                    const orderedIds = moveItem(
                      course.lessons,
                      index,
                      index + delta,
                    ).map((row) => row.id);
                    if (
                      await run(() =>
                        api.put(
                          `/admin/courses/${course.id}/chapters/reorder`,
                          { orderedIds },
                        ),
                      )
                    )
                      onSaved();
                  }}
                />
              </li>
            ))}
          </ol>
        </section>
        {chapter || adding ? (
          <ChapterEditor
            key={chapter ? `${chapter.id}-${chapter.updatedAt}` : "new"}
            courseId={course.id}
            chapter={chapter}
            onDirtyChange={reportDirty}
            onSaved={(id) => {
              setSelected(id);
              setAdding(false);
              setDirty(false);
              onDirtyChange(false);
              onSaved();
            }}
          />
        ) : (
          <p className={`${panelClass} text-sm text-muted-foreground`}>
            {b.selectChapter}
          </p>
        )}
      </div>
      <ConfirmActionDialog
        open={pending !== null}
        onOpenChange={(open) => !open && setPending(null)}
        title={b.unsavedTitle}
        description={b.unsavedHint}
        confirmLabel={b.discard}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          pending?.();
          setDirty(false);
          onDirtyChange(false);
        }}
      />
      <ConfirmActionDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={b.deleteChapter}
        description={b.deleteChapterHint}
        destructive
        confirmLabel={t.common.admin.delete}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (
            deleting &&
            (await run(
              () =>
                api.delete(
                  `/admin/courses/${course.id}/chapters/${deleting.id}`,
                ),
              t.common.admin.deleted,
            ))
          ) {
            if (selected === deleting.id)
              setSelected(
                course.lessons.find((item) => item.id !== deleting.id)?.id ??
                  null,
              );
            onSaved();
          } else throw new Error();
        }}
      />
    </div>
  );
}
