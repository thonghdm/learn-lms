"use client";
import { useMemo, useRef, useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AdminTextarea } from "@/components/admin/shared/AdminTextarea";
import { AdminRichTextEditor } from "@/components/admin/shared/AdminRichTextEditor";
import { useBuilderMutation, useDirtyForm } from "@/hooks/useCourseBuilder";
import { hasUnsavedChanges } from "@/lib/admin-course-builder";
import api from "@/lib/api";
import { mediaUrl } from "@/lib/admin-media";
import {
  formatVideoDuration,
  parseVideoDuration,
  readVideoFileDuration,
} from "@/lib/video-duration";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  Chapter,
  ChapterPayload,
  GlossaryEntry,
} from "@/types/admin-course-builder";
import { ChapterMediaFields } from "./ChapterMediaFields";
import { GlossaryEditor } from "./GlossaryEditor";

function normalizeGlossary(entries: GlossaryEntry[]): GlossaryEntry[] {
  return entries
    .map((entry) => ({
      term: entry.term.trim(),
      definition: entry.definition.trim(),
    }))
    .filter((entry) => entry.term !== "" || entry.definition !== "");
}

function clampInt(raw: string, min: number, max: number): number {
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) return min;
  return Math.min(max, Math.max(min, parsed));
}

export function ChapterEditor({
  courseId,
  chapter,
  chapterNumber,
  insertIndex,
  existingIds,
  structureProtected = false,
  onClearInsertIndex,
  onCancelEdit,
  onSaved,
  onDirtyChange,
}: {
  courseId: string;
  chapter: Chapter | null;
  chapterNumber?: number;
  insertIndex: number | null;
  existingIds: string[];
  structureProtected?: boolean;
  onClearInsertIndex: () => void;
  onCancelEdit: () => void;
  onSaved: (result: { id: string; isNew: boolean }) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t } = useLocale();
  const b = t.courseBuilder;
  const { busy, run } = useBuilderMutation();

  const [initial] = useState<ChapterPayload>(() => ({
    title: chapter?.title ?? "",
    description: chapter?.description ?? "",
    content: chapter?.content ?? "",
    videoUrl: chapter?.videoUrl ?? "",
    minReadMinutes: chapter?.minReadMinutes ?? 0,
    videoCompletionPercent: chapter?.videoCompletionPercent ?? 100,
    videoDurationSeconds: chapter?.videoDurationSeconds ?? null,
    glossaryJson: normalizeGlossary(chapter?.glossaryJson ?? []),
    primaryMediaId: chapter?.primaryMediaId ?? null,
    attachmentMediaIds: chapter?.attachmentMediaIds ?? [],
  }));

  const [value, setValue] = useState<ChapterPayload>(() => ({
    ...initial,
    glossaryJson:
      initial.glossaryJson.length > 0
        ? initial.glossaryJson
        : [{ term: "", definition: "" }],
  }));
  const [videoInput, setVideoInput] = useState<string>(
    String(initial.videoCompletionPercent),
  );
  const [durationInput, setDurationInput] = useState<string>(() =>
    initial.videoDurationSeconds !== null
      ? formatVideoDuration(initial.videoDurationSeconds)
      : "",
  );
  const [detectingDuration, setDetectingDuration] = useState(false);
  const [autoDetectedDuration, setAutoDetectedDuration] = useState(false);
  const durationProbeIdRef = useRef(0);
  const [primary, setPrimary] = useState(chapter?.primaryMedia ?? null);
  const [attachments, setAttachments] = useState(chapter?.attachments ?? []);

  const hasVideoAsset = Boolean(primary?.mimeType.startsWith("video/"));
  const hasEmbeddedVideo = value.videoUrl.trim() !== "";
  const hasAnyVideo = hasVideoAsset || hasEmbeddedVideo;

  const parsedDuration = useMemo(
    () => parseVideoDuration(durationInput),
    [durationInput],
  );
  const durationError =
    parsedDuration.error === "format"
      ? b.videoDurationInvalidFormat
      : parsedDuration.error === "range"
        ? b.videoDurationOutOfRange
        : null;

  const normalizedValue = useMemo<ChapterPayload>(() => {
    const videoCompletionPercent =
      videoInput.trim() === "" ? 100 : clampInt(videoInput, 0, 100);
    return {
      ...value,
      videoUrl: value.videoUrl.trim(),
      videoCompletionPercent,
      videoDurationSeconds: hasAnyVideo ? parsedDuration.seconds : null,
      glossaryJson: normalizeGlossary(value.glossaryJson),
    };
  }, [value, videoInput, hasAnyVideo, parsedDuration.seconds]);

  useDirtyForm(hasUnsavedChanges(initial, normalizedValue), onDirtyChange);

  const set = <K extends keyof ChapterPayload>(
    key: K,
    next: ChapterPayload[K],
  ) => setValue((prev) => ({ ...prev, [key]: next }));

  const hours = Math.floor(value.minReadMinutes / 60);
  const minutes = value.minReadMinutes % 60;

  const resetForm = () => {
    durationProbeIdRef.current++;
    setValue({
      title: "",
      description: "",
      content: "",
      videoUrl: "",
      minReadMinutes: 0,
      videoCompletionPercent: 100,
      videoDurationSeconds: null,
      glossaryJson: [{ term: "", definition: "" }],
      primaryMediaId: null,
      attachmentMediaIds: [],
    });
    setVideoInput("100");
    setDurationInput("");
    setDetectingDuration(false);
    setAutoDetectedDuration(false);
    setPrimary(null);
    setAttachments([]);
    onClearInsertIndex();
  };

  return (
    <form
      className="min-w-0 space-y-5 rounded-xl border bg-muted/25 p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (hasAnyVideo && durationError) {
          toast.error(durationError);
          return;
        }
        if (
          normalizedValue.glossaryJson.some(
            (entry) => entry.term === "" && entry.definition !== "",
          )
        ) {
          toast.error(b.termRequiredHint);
          return;
        }
        await run(async () => {
          if (chapter) {
            const response = await api.patch<Chapter>(
              `/admin/courses/${courseId}/chapters/${chapter.id}`,
              normalizedValue,
            );
            onSaved({ id: response.data.id, isNew: false });
            return;
          }
          const response = await api.post<Chapter>(
            `/admin/courses/${courseId}/chapters`,
            normalizedValue,
          );
          const createdId = response.data.id;
          if (
            insertIndex !== null &&
            insertIndex >= 0 &&
            insertIndex < existingIds.length
          ) {
            const orderedIds = [...existingIds];
            orderedIds.splice(insertIndex, 0, createdId);
            try {
              await api.put(`/admin/courses/${courseId}/chapters/reorder`, {
                orderedIds,
              });
            } catch {
              toast.warning(b.insertReorderPartialWarning);
            }
          }
          onSaved({ id: createdId, isNew: true });
        });
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold text-foreground">
            {chapter
              ? `${b.editChapterHeading}${chapterNumber ? ` #${chapterNumber}` : ""}`
              : b.addChapterHeading}
          </h3>
          {!chapter && insertIndex !== null ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
              {b.insertingAt(insertIndex + 1)}
              <button
                type="button"
                disabled={busy}
                aria-label={b.cancelInsert}
                onClick={onClearInsertIndex}
                className="rounded-full p-0.5 hover:bg-primary/20 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50"
              >
                <X aria-hidden="true" className="size-3" />
              </button>
            </span>
          ) : null}
        </div>
        {chapter ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onCancelEdit}
            className="h-8 rounded-lg bg-card text-xs"
          >
            <Plus aria-hidden="true" className="size-3.5" />
            {b.switchToAdd}
          </Button>
        ) : null}
      </div>

      <fieldset disabled={busy || structureProtected} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="chapter-title">
            <span aria-hidden="true" className="mr-0.5 text-destructive">
              *
            </span>
            {b.chapterTitle}
          </Label>
          <Input
            id="chapter-title"
            required
            maxLength={200}
            placeholder={b.chapterTitlePlaceholder}
            value={value.title}
            onChange={(e) => set("title", e.target.value)}
            className="bg-card"
          />
        </div>

        <AdminTextarea
          id="chapter-description"
          label={b.chapterDescription}
          rows={3}
          placeholder={b.chapterDescPlaceholder}
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
          className="bg-card"
        />

        <div className="space-y-1.5">
          <Label htmlFor="chapter-hours">
            <span aria-hidden="true" className="mr-0.5 text-destructive">
              *
            </span>
            {b.minReadTimeLabel}
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <Input
                id="chapter-hours"
                aria-label={b.hours}
                type="number"
                min={0}
                max={999}
                step={1}
                required
                value={hours}
                onChange={(e) =>
                  set(
                    "minReadMinutes",
                    clampInt(e.target.value, 0, 999) * 60 + minutes,
                  )
                }
                className="bg-card tabular-nums"
              />
              <span className="shrink-0 text-sm text-muted-foreground">
                {b.hourUnit}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Input
                id="chapter-minutes"
                aria-label={b.minutes}
                type="number"
                min={0}
                max={59}
                step={1}
                required
                value={minutes}
                onChange={(e) =>
                  set(
                    "minReadMinutes",
                    hours * 60 + clampInt(e.target.value, 0, 59),
                  )
                }
                className="bg-card tabular-nums"
              />
              <span className="shrink-0 text-sm text-muted-foreground">
                {b.minuteUnit}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="chapter-video">{b.videoThresholdLabel}</Label>
          <div className="flex items-center gap-2">
            <Input
              id="chapter-video"
              type="number"
              min={0}
              max={100}
              step={1}
              placeholder="100"
              value={videoInput}
              onChange={(e) => setVideoInput(e.target.value)}
              className="bg-card tabular-nums"
            />
            <span className="shrink-0 text-sm text-muted-foreground">%</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {b.videoThresholdHint}
          </p>
        </div>

        <GlossaryEditor
          disabled={busy}
          value={value.glossaryJson}
          onChange={(v) => set("glossaryJson", v)}
        />

        <ChapterMediaFields
          disabled={busy}
          primary={primary}
          attachments={attachments}
          onPrimary={(asset) => {
            const probeId = ++durationProbeIdRef.current;
            setPrimary(asset);
            set("primaryMediaId", asset?.id ?? null);
            setAutoDetectedDuration(false);
            if (asset?.mimeType.startsWith("video/")) {
              setDetectingDuration(true);
              void readVideoFileDuration(mediaUrl(asset.url)).then(
                (detected) => {
                  if (durationProbeIdRef.current !== probeId) return;
                  setDetectingDuration(false);
                  if (detected !== null) {
                    setDurationInput(formatVideoDuration(detected));
                    setAutoDetectedDuration(true);
                  }
                },
              );
            } else {
              setDetectingDuration(false);
              if (!hasEmbeddedVideo) {
                setDurationInput("");
              }
            }
          }}
          onAttachments={(assets) => {
            setAttachments(assets);
            set(
              "attachmentMediaIds",
              assets.map((a) => a.id),
            );
          }}
        />

        <div className="space-y-1.5">
          <Label htmlFor="chapter-video-url">{b.videoUrlLabel}</Label>
          <Input
            id="chapter-video-url"
            type="url"
            maxLength={2000}
            placeholder={b.videoUrlPlaceholder}
            value={value.videoUrl}
            onChange={(e) => {
              const nextUrl = e.target.value;
              set("videoUrl", nextUrl);
              if (!hasVideoAsset && nextUrl.trim() === "") {
                setDurationInput("");
                setAutoDetectedDuration(false);
              }
            }}
            className="bg-card"
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {b.videoUrlHint}
          </p>
        </div>

        {hasAnyVideo || durationInput.trim() !== "" ? (
          <div className="space-y-1.5">
            <Label htmlFor="chapter-video-duration">
              {b.videoDurationLabel}
            </Label>
            <Input
              id="chapter-video-duration"
              type="text"
              inputMode="numeric"
              placeholder={b.videoDurationPlaceholder}
              value={durationInput}
              aria-invalid={Boolean(durationError)}
              onChange={(e) => {
                durationProbeIdRef.current++;
                setDetectingDuration(false);
                setAutoDetectedDuration(false);
                setDurationInput(e.target.value);
              }}
              className="bg-card tabular-nums"
            />
            {durationError ? (
              <p role="alert" className="text-xs font-medium text-destructive">
                {durationError}
              </p>
            ) : detectingDuration ? (
              <p className="text-xs text-muted-foreground">
                {b.videoDurationAutoDetecting}
              </p>
            ) : autoDetectedDuration ? (
              <p className="text-xs text-primary">
                {b.videoDurationAutoDetected}
              </p>
            ) : null}
            <p className="text-xs leading-relaxed text-muted-foreground">
              {b.videoDurationHint}
            </p>
          </div>
        ) : null}

        <AdminRichTextEditor
          id="chapter-content"
          label={b.chapterContentLabel}
          placeholder={b.chapterContentPlaceholder}
          disabled={busy}
          maxLength={50000}
          hint={!primary ? b.chapterContentFallbackHint : undefined}
          editorClassName="min-h-48 max-h-96"
          uploadContext={{
            purpose: "LESSON_IMAGE",
            courseId,
            lessonId: chapter?.id,
          }}
          value={value.content}
          onChange={(html) => set("content", html)}
        />

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          {chapter ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onCancelEdit}
              className="rounded-xl bg-card px-4"
            >
              {t.common.admin.cancel}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={resetForm}
              className="rounded-xl bg-card px-4"
            >
              {b.clearForm}
            </Button>
          )}
          <ButtonLoading
            loading={busy}
            loadingText={t.common.loading.saving}
            type="submit"
            disabled={busy}
            className="rounded-xl px-5 font-medium"
          >
            {chapter ? (
              <Check aria-hidden="true" className="size-4" />
            ) : (
              <Plus aria-hidden="true" className="size-4" />
            )}
            {chapter ? b.saveChanges : b.addAndContinue}
          </ButtonLoading>
        </div>
      </fieldset>
    </form>
  );
}
