"use client";
import { useId } from "react";
import { Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import {
  panelClass,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import type { DraftOutlineChapter } from "@/types/admin-ai-wizard";
import { clampInt, newClientId } from "./wizard-helpers";

export function OutlineStep({
  title,
  description,
  chapters,
  configured,
  busy,
  onTitleChange,
  onDescriptionChange,
  onChaptersChange,
  onRegenerate,
  onBack,
  onNext,
}: {
  title: string;
  description: string;
  chapters: DraftOutlineChapter[];
  configured: boolean;
  busy: boolean;
  onTitleChange: (next: string) => void;
  onDescriptionChange: (next: string) => void;
  onChaptersChange: (next: DraftOutlineChapter[]) => void;
  onRegenerate: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useLocale();
  const o = t.aiWizard.outline;
  const id = useId();

  const updateChapter = (
    clientId: string,
    patch: Partial<DraftOutlineChapter>,
  ) => {
    onChaptersChange(
      chapters.map((chapter) =>
        chapter.clientId === clientId ? { ...chapter, ...patch } : chapter,
      ),
    );
  };

  const addChapter = () => {
    onChaptersChange([
      ...chapters,
      {
        clientId: newClientId(),
        title: "",
        summary: "",
        estimatedMinutes: 15,
      },
    ]);
  };

  return (
    <section className={`${panelClass} space-y-6`}>
      <h2 className="text-lg font-semibold">{o.heading}</h2>

      <fieldset disabled={busy} className="space-y-5">
        <TextField
          id={`${id}-course-title`}
          label={o.courseTitleLabel}
          required
          maxLength={200}
          placeholder={o.courseTitlePlaceholder}
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
        />

        <TextAreaField
          label={o.courseDescriptionLabel}
          required
          rows={3}
          placeholder={o.courseDescriptionPlaceholder}
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
        />

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              {o.chaptersHeading(chapters.length)}
            </h3>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={addChapter}
            >
              <Plus aria-hidden="true" />
              {o.addChapter}
            </Button>
          </div>

          {chapters.length === 0 ? (
            <p className="rounded-xl border border-dashed bg-muted/30 p-6 text-center text-sm text-muted-foreground">
              {o.emptyChapters}
            </p>
          ) : (
            <AdminSortableList
              items={chapters}
              getKey={(chapter) => chapter.clientId}
              disabled={busy}
              getLabel={(chapter) => chapter.title || o.chapterTitleLabel}
              onReorder={(from, to) =>
                onChaptersChange(moveItem(chapters, from, to))
              }
              className="space-y-3"
              itemClassName="space-y-3 rounded-xl border bg-muted/30 p-4"
              renderItem={(chapter, _index, { handle }) => (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {handle}
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                      aria-label={o.removeChapter}
                      onClick={() =>
                        onChaptersChange(
                          chapters.filter(
                            (item) => item.clientId !== chapter.clientId,
                          ),
                        )
                      }
                    >
                      <Trash2 aria-hidden="true" className="size-4" />
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
                    <TextField
                      id={`${id}-ch-title-${chapter.clientId}`}
                      label={o.chapterTitleLabel}
                      required
                      maxLength={200}
                      value={chapter.title}
                      onChange={(e) =>
                        updateChapter(chapter.clientId, {
                          title: e.target.value,
                        })
                      }
                    />
                    <TextField
                      id={`${id}-ch-minutes-${chapter.clientId}`}
                      label={o.estimatedMinutesLabel}
                      type="number"
                      min={1}
                      max={600}
                      value={chapter.estimatedMinutes}
                      onChange={(e) =>
                        updateChapter(chapter.clientId, {
                          estimatedMinutes: clampInt(
                            e.target.value,
                            1,
                            600,
                            chapter.estimatedMinutes,
                          ),
                        })
                      }
                    />
                  </div>

                  <TextAreaField
                    label={o.chapterSummaryLabel}
                    rows={2}
                    value={chapter.summary}
                    onChange={(e) =>
                      updateChapter(chapter.clientId, {
                        summary: e.target.value,
                      })
                    }
                  />
                </>
              )}
            />
          )}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          {t.common.admin.back}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!configured || busy}
            onClick={onRegenerate}
          >
            {busy ? (
              <Spinner />
            ) : (
              <RefreshCw aria-hidden="true" className="size-4" />
            )}
            {busy ? o.regeneratingOutline : o.regenerateOutline}
          </Button>
          <Button type="button" disabled={busy} onClick={onNext}>
            {o.next}
          </Button>
        </div>
      </div>
    </section>
  );
}
