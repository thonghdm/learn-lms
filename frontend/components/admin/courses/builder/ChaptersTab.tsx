"use client";
import { useCallback, useState } from "react";
import {
  GripVertical,
  ListPlus,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { useBuilderMutation } from "@/hooks/useCourseBuilder";
import { moveItem } from "@/lib/admin-course-builder";
import { stripHtmlToText } from "@/lib/html-text";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  Chapter,
  CourseBuilderDetail,
} from "@/types/admin-course-builder";
import { BatchChaptersModal } from "./BatchChaptersModal";
import { ChapterEditor } from "./ChapterEditor";

function chapterTypeKey(chapter: Chapter): "article" | "video" | "pdf" | "audio" {
  const mime = chapter.primaryMedia?.mimeType ?? "";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("audio/")) return "audio";
  return "article";
}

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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [insertIndex, setInsertIndex] = useState<number | null>(null);
  const [formResetKey, setFormResetKey] = useState(0);
  const [batchOpen, setBatchOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState<(() => void) | null>(null);
  const [deleting, setDeleting] = useState<Chapter | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const { busy, run } = useBuilderMutation();

  const selectedIndex = course.lessons.findIndex((item) => item.id === selectedId);
  const chapter = selectedIndex >= 0 ? course.lessons[selectedIndex] : null;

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

  const commitReorder = async (fromIndex: number, toIndex: number) => {
    if (
      busy ||
      dirty ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      toIndex >= course.lessons.length
    ) {
      return;
    }
    const orderedIds = moveItem(course.lessons, fromIndex, toIndex).map(
      (row) => row.id,
    );
    if (
      await run(() =>
        api.put(`/admin/courses/${course.id}/chapters/reorder`, { orderedIds }),
      )
    ) {
      onSaved();
    }
  };

  const editorKey = chapter
    ? `${chapter.id}-${chapter.updatedAt}`
    : `new-${formResetKey}`;

  return (
    <div className="space-y-5 rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">
            {b.outlineTitle}
          </h2>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {b.outlineSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-muted-foreground tabular-nums sm:text-sm">
            {b.chaptersCreatedCount(course.lessons.length)}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => setBatchOpen(true)}
            className="h-9 rounded-xl px-3.5 text-xs font-medium sm:text-sm"
          >
            <ListPlus aria-hidden="true" className="size-4" />
            {b.batchAddChapters}
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
        <section className="min-w-0 space-y-3">
          {course.lessons.length === 0 ? (
            <div className="rounded-xl border border-dashed bg-muted/20 px-5 py-10 text-center text-sm text-muted-foreground">
              {b.emptyChaptersHint}
            </div>
          ) : (
            <ol className="space-y-1">
              {course.lessons.map((item, index) => {
                const isSelected = selectedId === item.id;
                const isDragging = dragIndex === index;
                const isDropTarget =
                  dropIndex === index && dragIndex !== null && dragIndex !== index;
                const hours = Math.floor(item.minReadMinutes / 60);
                const minutes = item.minReadMinutes % 60;
                const summary = item.description
                  ? stripHtmlToText(item.description)
                  : "";
                const typeLabel = b.chapterTypes[chapterTypeKey(item)];
                const canReorder = !busy && !dirty && course.lessons.length > 1;

                return (
                  <li key={item.id}>
                    <div
                      draggable={canReorder}
                      onDragStart={(e) => {
                        if (!canReorder) return;
                        setDragIndex(index);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", item.id);
                      }}
                      onDragOver={(e) => {
                        if (dragIndex === null || dragIndex === index) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dropIndex !== index) setDropIndex(index);
                      }}
                      onDrop={async (e) => {
                        e.preventDefault();
                        const from = dragIndex;
                        setDragIndex(null);
                        setDropIndex(null);
                        if (from !== null && from !== index) {
                          await commitReorder(from, index);
                        }
                      }}
                      onDragEnd={() => {
                        setDragIndex(null);
                        setDropIndex(null);
                      }}
                      className={cn(
                        "group flex items-start gap-3 rounded-xl border bg-card p-3.5 transition-all",
                        isSelected
                          ? "border-primary bg-primary/[0.03] ring-2 ring-primary/15"
                          : "hover:border-primary/35 hover:shadow-xs",
                        isDragging && "opacity-50",
                        isDropTarget && "border-t-2 border-t-primary",
                      )}
                    >
                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={!canReorder}
                          aria-label={b.dragHandleLabel(item.title)}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowUp" && index > 0) {
                              e.preventDefault();
                              void commitReorder(index, index - 1);
                            } else if (
                              e.key === "ArrowDown" &&
                              index < course.lessons.length - 1
                            ) {
                              e.preventDefault();
                              void commitReorder(index, index + 1);
                            }
                          }}
                          className="inline-flex size-6 cursor-grab items-center justify-center rounded text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:cursor-default disabled:opacity-40"
                        >
                          <GripVertical aria-hidden="true" className="size-4" />
                        </button>
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary tabular-nums">
                          {index + 1}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (selectedId === item.id) return;
                          choose(() => {
                            setSelectedId(item.id);
                            setInsertIndex(null);
                          });
                        }}
                        className="min-w-0 flex-1 space-y-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <p className="line-clamp-1 text-sm font-semibold leading-snug text-foreground">
                          {item.title}
                        </p>
                        {summary ? (
                          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {summary}
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                            {b.minReadSummary(hours, minutes)}
                          </span>
                          <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {typeLabel}
                          </span>
                          {item.attachments.length > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                              <Paperclip aria-hidden="true" className="size-3" />
                              {item.attachments.length}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          disabled={busy}
                          aria-label={`${b.editChapterHeading}: ${item.title}`}
                          onClick={() => {
                            if (selectedId === item.id) return;
                            choose(() => {
                              setSelectedId(item.id);
                              setInsertIndex(null);
                            });
                          }}
                          className={cn(
                            "size-8 rounded-full bg-card text-muted-foreground hover:border-primary/40 hover:text-primary",
                            isSelected && "border-primary/50 text-primary",
                          )}
                        >
                          <Pencil aria-hidden="true" className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="outline"
                          disabled={busy || dirty}
                          aria-label={`${t.common.admin.delete}: ${item.title}`}
                          onClick={() => setDeleting(item)}
                          className="size-8 rounded-full bg-card text-destructive/80 hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive"
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    {index < course.lessons.length - 1 ? (
                      <div className="group/insert relative flex h-3.5 items-center justify-center">
                        <div className="h-px w-full bg-transparent transition-colors group-hover/insert:bg-primary/40 group-focus-within/insert:bg-primary/40" />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            choose(() => {
                              setSelectedId(null);
                              setInsertIndex(index + 1);
                              setFormResetKey((k) => k + 1);
                            })
                          }
                          className="absolute inline-flex items-center gap-1 rounded-full border border-primary/40 bg-card px-2.5 py-0.5 text-[11px] font-medium text-primary opacity-0 shadow-xs transition-opacity group-hover/insert:opacity-100 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Plus aria-hidden="true" className="size-3" />
                          {b.insertHere}
                        </button>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}

          {course.lessons.length > 0 ? (
            <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
              {b.dragReorderHint}
            </p>
          ) : null}
        </section>

        <ChapterEditor
          key={editorKey}
          courseId={course.id}
          chapter={chapter}
          chapterNumber={selectedIndex >= 0 ? selectedIndex + 1 : undefined}
          insertIndex={insertIndex}
          existingIds={course.lessons.map((item) => item.id)}
          onClearInsertIndex={() => setInsertIndex(null)}
          onCancelEdit={() =>
            choose(() => {
              setSelectedId(null);
              setInsertIndex(null);
              setFormResetKey((k) => k + 1);
            })
          }
          onDirtyChange={reportDirty}
          onSaved={({ id, isNew }) => {
            if (isNew) {
              setSelectedId(null);
              setInsertIndex(null);
              setFormResetKey((k) => k + 1);
            } else {
              setSelectedId(id);
            }
            setDirty(false);
            onDirtyChange(false);
            onSaved();
          }}
        />
      </div>

      <BatchChaptersModal
        open={batchOpen}
        courseId={course.id}
        onOpenChange={setBatchOpen}
        onCreated={onSaved}
      />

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
            if (selectedId === deleting.id) {
              setSelectedId(null);
              setFormResetKey((k) => k + 1);
            }
            onSaved();
          } else throw new Error();
        }}
      />
    </div>
  );
}
