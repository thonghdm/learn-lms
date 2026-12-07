"use client";
import { useId, useState } from "react";
import { ChevronDown, ChevronRight, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import {
  panelClass,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { GlossaryEditor } from "@/components/admin/courses/builder/GlossaryEditor";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AI_WIZARD_DETAIL_LEVELS,
  type AiWizardDetailLevel,
  type DraftGeneratedChapter,
} from "@/types/admin-ai-wizard";
import { clampInt } from "./wizard-helpers";

export function ContentStep({
  stylePrompt,
  detailLevel,
  chapters,
  configured,
  busy,
  onStylePromptChange,
  onDetailLevelChange,
  onChaptersChange,
  onGenerateContent,
  onBack,
  onNext,
}: {
  stylePrompt: string;
  detailLevel: AiWizardDetailLevel;
  chapters: DraftGeneratedChapter[];
  configured: boolean;
  busy: boolean;
  onStylePromptChange: (next: string) => void;
  onDetailLevelChange: (next: AiWizardDetailLevel) => void;
  onChaptersChange: (next: DraftGeneratedChapter[]) => void;
  onGenerateContent: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t, intlTag } = useLocale();
  const c = t.aiWizard.content;
  const o = t.aiWizard.outline;
  const id = useId();
  const [expandedId, setExpandedId] = useState<string | null | undefined>(
    undefined,
  );

  const activeExpandedId =
    expandedId === undefined
      ? (chapters[0]?.clientId ?? null)
      : expandedId && chapters.some((ch) => ch.clientId === expandedId)
        ? expandedId
        : null;

  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);

  const updateChapter = (
    clientId: string,
    patch: Partial<DraftGeneratedChapter>,
  ) => {
    onChaptersChange(
      chapters.map((chapter) =>
        chapter.clientId === clientId ? { ...chapter, ...patch } : chapter,
      ),
    );
  };

  return (
    <section className={`${panelClass} space-y-6`}>
      <h2 className="text-lg font-semibold">{c.heading}</h2>

      <fieldset disabled={busy} className="space-y-6">
        <div className="space-y-4 rounded-xl border bg-muted/30 p-4">
          <h3 className="text-sm font-semibold">{c.promptSectionTitle}</h3>
          <TextAreaField
            label={c.stylePromptLabel}
            rows={3}
            placeholder={c.stylePromptPlaceholder}
            value={stylePrompt}
            onChange={(e) => onStylePromptChange(e.target.value)}
          />
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="w-full sm:w-64">
              <EnterpriseSelect
                label={c.detailLevelLabel}
                value={detailLevel}
                onValueChange={(next) =>
                  onDetailLevelChange(next as AiWizardDetailLevel)
                }
                options={AI_WIZARD_DETAIL_LEVELS.map((level) => ({
                  value: level,
                  label: c.detailLevels[level],
                }))}
              />
            </div>
            <Button
              type="button"
              disabled={!configured || busy || chapters.length === 0}
              onClick={onGenerateContent}
            >
              {busy ? (
                <Spinner />
              ) : (
                <Sparkles aria-hidden="true" className="size-4" />
              )}
              {busy ? c.generatingContent : c.generateContent}
            </Button>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold">
            {c.chaptersHeading(chapters.length)}
          </h3>
          {chapters.map((chapter, index) => {
            const isOpen = activeExpandedId === chapter.clientId;
            const hasContent = chapter.content.trim().length > 0;
            return (
              <article
                key={chapter.clientId}
                className="overflow-hidden rounded-xl border bg-card"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setExpandedId(isOpen ? null : chapter.clientId)
                  }
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/40"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    {isOpen ? (
                      <ChevronDown
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    ) : (
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                    )}
                    <Badge variant="secondary" className="shrink-0">
                      {o.chapterIndex(index + 1)}
                    </Badge>
                    <span className="truncate font-medium">
                      {chapter.title || o.chapterTitleLabel}
                    </span>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
                      {c.contentLength(formatNum(chapter.content.length))} ·{" "}
                      {c.glossaryCount(chapter.glossaryJson.length)}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        hasContent
                          ? "border-success/30 bg-success-soft text-success"
                          : "border-warning/30 bg-warning-soft text-warning"
                      }
                    >
                      {hasContent ? c.readyBadge : c.missingContentBadge}
                    </Badge>
                  </div>
                </button>

                {isOpen ? (
                  <div className="space-y-4 border-t p-4">
                    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                      <TextField
                        id={`${id}-title-${chapter.clientId}`}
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
                        id={`${id}-read-${chapter.clientId}`}
                        label={c.minReadMinutesLabel}
                        type="number"
                        min={1}
                        max={600}
                        value={chapter.minReadMinutes}
                        onChange={(e) =>
                          updateChapter(chapter.clientId, {
                            minReadMinutes: clampInt(
                              e.target.value,
                              1,
                              600,
                              chapter.minReadMinutes,
                            ),
                          })
                        }
                      />
                    </div>

                    <TextField
                      id={`${id}-desc-${chapter.clientId}`}
                      label={c.chapterDescriptionLabel}
                      maxLength={500}
                      value={chapter.description}
                      onChange={(e) =>
                        updateChapter(chapter.clientId, {
                          description: e.target.value,
                        })
                      }
                    />

                    <TextAreaField
                      label={c.chapterContentLabel}
                      required
                      rows={8}
                      placeholder={c.chapterContentPlaceholder}
                      value={chapter.content}
                      onChange={(e) =>
                        updateChapter(chapter.clientId, {
                          content: e.target.value,
                        })
                      }
                    />

                    <GlossaryEditor
                      value={chapter.glossaryJson}
                      onChange={(glossaryJson) =>
                        updateChapter(chapter.clientId, { glossaryJson })
                      }
                    />
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          {t.common.admin.back}
        </Button>
        <Button type="button" disabled={busy} onClick={onNext}>
          {c.next}
        </Button>
      </div>
    </section>
  );
}
