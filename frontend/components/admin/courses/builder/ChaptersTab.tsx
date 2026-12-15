"use client";
import { useCallback, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ListPlus,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { enterpriseError } from "@/lib/admin-enterprise";
import { Button } from "@/components/ui/button";
import {
  DragHandleBadge,
  useDragReorder,
} from "@/components/admin/shared/AdminSortable";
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

function chapterTypeKey(
  chapter: Chapter,
): "article" | "video" | "pdf" | "audio" {
  const mime = chapter.primaryMedia?.mimeType ?? "";
  if (mime.startsWith("video/") || Boolean(chapter.videoUrl?.trim()))
    return "video";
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
  const [reorderAnnouncement, setReorderAnnouncement] = useState("");
  const { busy, run } = useBuilderMutation();

  const selectedIndex = course.lessons.findIndex(
    (item) => item.id === selectedId,
  );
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
      const moved = course.lessons[fromIndex];
      if (moved) {
        setReorderAnnouncement(
          b.reorderedAnnouncement(
            moved.title,
            toIndex + 1,
            course.lessons.length,
          ),
        );
      }
      onSaved();
    }
  };

  const structureProtected = Boolean(course.structureProtected);
  const { getDragProps } = useDragReorder({
    onReorder: commitReorder,
    disabled:
      busy || dirty || structureProtected || course.lessons.length <= 1,
  });

  const editorKey = chapter
    ? `${chapter.id}-${chapter.updatedAt}`
    : `new-${formResetKey}`;

  return (
    <div className="space-y-5 rounded-xl border bg-card p-5 sm:p-6">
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
            disabled={busy || structureProtected}
            title={
              structureProtected ? b.structureProtectedActionDisabled : undefined
            }
            onClick={() => setBatchOpen(true)}
            className="h-9 rounded-xl px-3.5 text-xs font-medium sm:text-sm"
          >
            <ListPlus aria-hidden="true" className="size-4" />
            {b.batchAddChapters}
          </Button>
        </div>
      </div>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {reorderAnnouncement}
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
                const { dragProps, isDragging, isDropTarget } = getDragProps(
                  index,
                  { dataId: item.id },
                );
                const hours = Math.floor(item.minReadMinutes / 60);
                const minutes = item.minReadMinutes % 60;
                const summary = item.description
                  ? stripHtmlToText(item.description)
                  : "";
                const typeLabel = b.chapterTypes[chapterTypeKey(item)];
                const canReorder =
                  !busy &&
                  !dirty &&
                  !structureProtected &&
                  course.lessons.length > 1;

                return (
                  <li key={item.id}>
                    <div
                      {...dragProps}
                      className={cn(
                        "group flex items-start gap-3 rounded-xl border bg-card p-3.5 transition-colors",
                        isSelected
                          ? "border-primary bg-primary/[0.03] ring-2 ring-primary/15"
                          : "hover:border-primary/35",
                        isDragging && "opacity-50",
                        isDropTarget && "border-t-2 border-t-primary",
                      )}
                    >
                      <DragHandleBadge
                        index={index}
                        disabled={!canReorder}
                        label={b.dragHandleLabel(item.title)}
                        onMoveDelta={(delta) =>
                          void commitReorder(index, index + delta)
                        }
                        className="pt-0.5"
                      />

                      <button
                        type="button"
                        onClick={() => {
                          if (selectedId === item.id) return;
                          choose(() => {
                            setSelectedId(item.id);
                            setInsertIndex(null);
                          });
                        }}
                        className="min-w-0 flex-1 space-y-1.5 text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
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
                              <Paperclip
                                aria-hidden="true"
                                className="size-3"
                              />
                              {item.attachments.length}
                            </span>
                          ) : null}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1 pt-0.5">
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={!canReorder || index === 0}
                          aria-label={b.moveUpLabel(item.title)}
                          onClick={() => void commitReorder(index, index - 1)}
                          className="size-8 rounded-full text-muted-foreground hover:text-foreground"
                        >
                          <ArrowUp aria-hidden="true" className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          disabled={
                            !canReorder || index === course.lessons.length - 1
                          }
                          aria-label={b.moveDownLabel(item.title)}
                          onClick={() => void commitReorder(index, index + 1)}
                          className="size-8 rounded-full text-muted-foreground hover:text-foreground"
                        >
                          <ArrowDown aria-hidden="true" className="size-3.5" />
                        </Button>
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
                          disabled={busy || dirty || structureProtected}
                          title={
                            structureProtected
                              ? b.structureProtectedActionDisabled
                              : undefined
                          }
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
                          disabled={busy || structureProtected}
                          title={
                            structureProtected
                              ? b.structureProtectedActionDisabled
                              : undefined
                          }
                          onClick={() =>
                            choose(() => {
                              setSelectedId(null);
                              setInsertIndex(index + 1);
                              setFormResetKey((k) => k + 1);
                            })
                          }
                          className="absolute inline-flex items-center gap-1 rounded-full border border-primary/40 bg-card px-2.5 py-0.5 text-[11px] font-medium text-primary opacity-0 transition-opacity group-hover/insert:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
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
          structureProtected={structureProtected}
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
          if (!deleting) return;
          try {
            await api.delete(
              `/admin/courses/${course.id}/chapters/${deleting.id}`,
            );
            toast.success(t.common.admin.deleted);
            if (selectedId === deleting.id) {
              setSelectedId(null);
              setFormResetKey((k) => k + 1);
            }
            onSaved();
          } catch (error) {
            toast.error(enterpriseError(error, t));
            throw error;
          }
        }}
      />
    </div>
  );
}
