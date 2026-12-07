"use client";
import { useState } from "react";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import { hasUnsavedChanges } from "@/lib/admin-course-builder";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import type { Chapter, ChapterPayload } from "@/types/admin-course-builder";
import { ChapterMediaFields } from "./ChapterMediaFields";
import { GlossaryEditor } from "./GlossaryEditor";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import { FormActions, panelClass, TextAreaField } from "./BuilderUI";
export function ChapterEditor({
  courseId,
  chapter,
  onSaved,
  onDirtyChange,
}: {
  courseId: string;
  chapter: Chapter | null;
  onSaved: (id: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const { busy, run } = useBuilderMutation();
  const [initial] = useState<ChapterPayload>(() => ({
    title: chapter?.title ?? "",
    description: chapter?.description ?? "",
    content: chapter?.content ?? "",
    minReadMinutes: chapter?.minReadMinutes ?? 0,
    videoCompletionPercent: chapter?.videoCompletionPercent ?? 100,
    glossaryJson: chapter?.glossaryJson ?? [],
    primaryMediaId: chapter?.primaryMediaId ?? null,
    attachmentMediaIds: chapter?.attachmentMediaIds ?? [],
  }));
  const [value, setValue] = useState(initial);
  const [primary, setPrimary] = useState(chapter?.primaryMedia ?? null);
  const [attachments, setAttachments] = useState(chapter?.attachments ?? []);
  useDirtyForm(hasUnsavedChanges(initial, value), onDirtyChange);
  const set = <K extends keyof ChapterPayload>(
    key: K,
    next: ChapterPayload[K],
  ) => setValue({ ...value, [key]: next });
  return (
    <form
      className={`${panelClass} min-w-0 space-y-5`}
      onSubmit={async (e) => {
        e.preventDefault();
        await run(async () => {
          const response = chapter
            ? await api.patch<Chapter>(
                `/admin/courses/${courseId}/chapters/${chapter.id}`,
                value,
              )
            : await api.post<Chapter>(
                `/admin/courses/${courseId}/chapters`,
                value,
              );
          onSaved(response.data.id);
        });
      }}
    >
      <fieldset disabled={busy} className="space-y-5">
        <TextField
          id="chapter-title"
          label={b.chapterTitle}
          required
          maxLength={200}
          value={value.title}
          onChange={(e) => set("title", e.target.value)}
        />
        <TextAreaField
          label={b.chapterDescription}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField
            id="chapter-hours"
            label={b.hours}
            type="number"
            min={0}
            step={1}
            required
            value={Math.floor(value.minReadMinutes / 60)}
            onChange={(e) =>
              set(
                "minReadMinutes",
                Number(e.target.value) * 60 + (value.minReadMinutes % 60),
              )
            }
          />
          <TextField
            id="chapter-minutes"
            label={b.minutes}
            type="number"
            min={0}
            max={59}
            step={1}
            required
            value={value.minReadMinutes % 60}
            onChange={(e) =>
              set(
                "minReadMinutes",
                Math.floor(value.minReadMinutes / 60) * 60 +
                  Number(e.target.value),
              )
            }
          />
          <TextField
            id="chapter-video"
            label={b.videoPercent}
            type="number"
            min={0}
            max={100}
            step={1}
            required
            value={value.videoCompletionPercent}
            onChange={(e) =>
              set("videoCompletionPercent", Number(e.target.value))
            }
          />
        </div>
        <GlossaryEditor
          value={value.glossaryJson}
          onChange={(v) => set("glossaryJson", v)}
        />
        <ChapterMediaFields
          primary={primary}
          attachments={attachments}
          onPrimary={(asset) => {
            setPrimary(asset);
            set("primaryMediaId", asset?.id ?? null);
          }}
          onAttachments={(assets) => {
            setAttachments(assets);
            set(
              "attachmentMediaIds",
              assets.map((a) => a.id),
            );
          }}
        />
        <AdminRichTextEditor
          id="chapter-content"
          label={b.content}
          disabled={busy}
          editorClassName="min-h-48 max-h-96"
          value={value.content}
          onChange={(html) => set("content", html)}
        />
        <FormActions busy={busy} />
      </fieldset>
    </form>
  );
}
