"use client";
import { useId, useState } from "react";
import { FileText, Paperclip, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { MediaPickerModal } from "@/components/admin/media/MediaPickerModal";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { panelClass } from "@/components/admin/courses/builder/BuilderUI";
import { languageOptions } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AI_WIZARD_DIFFICULTIES,
  AI_WIZARD_DOCUMENT_MIMES,
  AI_WIZARD_MAX_ADDITIONAL_LANGUAGES,
  AI_WIZARD_MAX_CHAPTERS,
  AI_WIZARD_MAX_MEDIA,
  AI_WIZARD_MAX_SOURCE_CHARS,
  AI_WIZARD_MIN_CHAPTERS,
  type AiWizardDifficulty,
  type AiWizardLanguage,
} from "@/types/admin-ai-wizard";
import type { MediaAsset } from "@/types/admin-tags-media";
import { clampInt } from "./wizard-helpers";

export interface SourceStepValue {
  topic: string;
  sourceText: string;
  referenceMedia: MediaAsset[];
  difficulty: AiWizardDifficulty;
  primaryLanguage: AiWizardLanguage;
  additionalLanguages: AiWizardLanguage[];
  chapterCount: number;
}

export function SourceStep({
  value,
  onChange,
  configured,
  busy,
  onGenerateOutline,
  onContinueManually,
}: {
  value: SourceStepValue;
  onChange: (next: SourceStepValue) => void;
  configured: boolean;
  busy: boolean;
  onGenerateOutline: () => void;
  onContinueManually: () => void;
}) {
  const { t, intlTag } = useLocale();
  const s = t.aiWizard.source;
  const id = useId();
  const [pickerOpen, setPickerOpen] = useState(false);

  const formatNum = (n: number) => new Intl.NumberFormat(intlTag).format(n);
  const allLangs = languageOptions(t.common.multiLang);
  const additionalChoices = allLangs.filter(
    (item) => item.value !== value.primaryLanguage,
  );

  const handleSelectMedia = (asset: MediaAsset) => {
    if (value.referenceMedia.some((item) => item.id === asset.id)) {
      toast.info(s.mediaDuplicate);
      return;
    }
    if (value.referenceMedia.length >= AI_WIZARD_MAX_MEDIA) {
      toast.error(s.mediaLimitReached(AI_WIZARD_MAX_MEDIA));
      return;
    }
    onChange({
      ...value,
      referenceMedia: [...value.referenceMedia, asset],
    });
  };

  const toggleAdditionalLang = (lang: AiWizardLanguage, checked: boolean) => {
    if (checked) {
      if (value.additionalLanguages.includes(lang)) return;
      if (
        value.additionalLanguages.length >= AI_WIZARD_MAX_ADDITIONAL_LANGUAGES
      ) {
        return;
      }
      onChange({
        ...value,
        additionalLanguages: [...value.additionalLanguages, lang],
      });
      return;
    }
    onChange({
      ...value,
      additionalLanguages: value.additionalLanguages.filter((l) => l !== lang),
    });
  };

  return (
    <section className={`${panelClass} space-y-6`}>
      <h2 className="text-lg font-semibold">{s.heading}</h2>

      <fieldset disabled={busy} className="space-y-5">
        <TextField
          id={`${id}-topic`}
          label={s.topicLabel}
          value={value.topic}
          maxLength={200}
          placeholder={s.topicPlaceholder}
          onChange={(e) => onChange({ ...value, topic: e.target.value })}
        />

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={`${id}-source-text`}>{s.sourceTextLabel}</Label>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              {s.charCounter(
                formatNum(value.sourceText.length),
                formatNum(AI_WIZARD_MAX_SOURCE_CHARS),
              )}
            </span>
          </div>
          <Textarea
            id={`${id}-source-text`}
            rows={7}
            maxLength={AI_WIZARD_MAX_SOURCE_CHARS}
            value={value.sourceText}
            placeholder={s.sourceTextPlaceholder}
            onChange={(e) =>
              onChange({
                ...value,
                sourceText: e.target.value.slice(0, AI_WIZARD_MAX_SOURCE_CHARS),
              })
            }
          />
        </div>

        <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">{s.referenceMediaLabel}</p>
              <p className="text-xs text-muted-foreground">
                {s.referenceMediaHint(
                  value.referenceMedia.length,
                  AI_WIZARD_MAX_MEDIA,
                )}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                busy || value.referenceMedia.length >= AI_WIZARD_MAX_MEDIA
              }
              onClick={() => setPickerOpen(true)}
            >
              <Paperclip aria-hidden="true" />
              {s.addMedia}
            </Button>
          </div>

          {value.referenceMedia.length > 0 ? (
            <ul className="flex flex-wrap gap-2">
              {value.referenceMedia.map((asset) => (
                <li
                  key={asset.id}
                  className="inline-flex max-w-full items-center gap-2 rounded-lg border bg-card px-3 py-1.5 text-sm"
                >
                  <FileText
                    aria-hidden="true"
                    className="size-4 shrink-0 text-primary"
                  />
                  <span className="max-w-56 truncate">{asset.originalName}</span>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="size-6"
                    aria-label={s.removeMedia(asset.originalName)}
                    onClick={() =>
                      onChange({
                        ...value,
                        referenceMedia: value.referenceMedia.filter(
                          (item) => item.id !== asset.id,
                        ),
                      })
                    }
                  >
                    <X aria-hidden="true" className="size-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <EnterpriseSelect
            label={s.difficultyLabel}
            value={value.difficulty}
            onValueChange={(next) =>
              onChange({ ...value, difficulty: next as AiWizardDifficulty })
            }
            options={AI_WIZARD_DIFFICULTIES.map((level) => ({
              value: level,
              label: s.difficulties[level],
            }))}
          />
          <EnterpriseSelect
            label={s.primaryLanguageLabel}
            value={value.primaryLanguage}
            onValueChange={(next) => {
              const nextLang = next as AiWizardLanguage;
              onChange({
                ...value,
                primaryLanguage: nextLang,
                additionalLanguages: value.additionalLanguages.filter(
                  (item) => item !== nextLang,
                ),
              });
            }}
            options={allLangs}
          />
          <div className="space-y-1">
            <TextField
              id={`${id}-chapter-count`}
              label={s.chapterCountLabel}
              type="number"
              min={AI_WIZARD_MIN_CHAPTERS}
              max={AI_WIZARD_MAX_CHAPTERS}
              value={value.chapterCount}
              onChange={(e) =>
                onChange({
                  ...value,
                  chapterCount: clampInt(
                    e.target.value,
                    AI_WIZARD_MIN_CHAPTERS,
                    AI_WIZARD_MAX_CHAPTERS,
                    value.chapterCount,
                  ),
                })
              }
            />
            <p className="text-xs text-muted-foreground">
              {s.chapterCountHint}
            </p>
          </div>
        </div>

        <fieldset className="space-y-2 rounded-xl border p-4">
          <legend className="px-1 text-sm font-medium">
            {s.additionalLanguagesLabel}
          </legend>
          <p className="text-xs text-muted-foreground">
            {s.additionalLanguagesHint(AI_WIZARD_MAX_ADDITIONAL_LANGUAGES)}
          </p>
          <div className="flex flex-wrap gap-4 pt-1">
            {additionalChoices.map((lang) => {
              const checked = value.additionalLanguages.includes(lang.value);
              const boxId = `${id}-lang-${lang.value}`;
              return (
                <div key={lang.value} className="flex items-center gap-2">
                  <Checkbox
                    id={boxId}
                    checked={checked}
                    disabled={
                      !checked &&
                      value.additionalLanguages.length >=
                        AI_WIZARD_MAX_ADDITIONAL_LANGUAGES
                    }
                    onCheckedChange={(state) =>
                      toggleAdditionalLang(lang.value, state === true)
                    }
                  />
                  <Label htmlFor={boxId} className="cursor-pointer font-normal">
                    {lang.label}
                  </Label>
                </div>
              );
            })}
          </div>
        </fieldset>
      </fieldset>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={onContinueManually}
        >
          {s.continueManually}
        </Button>
        <Button
          type="button"
          disabled={!configured || busy}
          onClick={onGenerateOutline}
        >
          {busy ? (
            <Spinner />
          ) : (
            <Sparkles aria-hidden="true" className="size-4" />
          )}
          {busy ? s.generatingOutline : s.generateOutline}
        </Button>
      </div>

      <MediaPickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        accept={AI_WIZARD_DOCUMENT_MIMES}
        title={s.mediaPickerTitle}
        onSelect={handleSelectMedia}
      />
    </section>
  );
}
