"use client";
import { useRef, useId, useState } from "react";
import { AlertTriangle, Check, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { pillStyles } from "@/components/ui/pill-styles";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import {
  MultiPicker,
  OptionsState,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { useCourseOptions } from "@/hooks/useCourseBuilder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  QUESTION_TYPES,
  type Question,
  type QuestionPayload,
  type QuestionType,
} from "@/types/admin-assessments";
import type { Tag } from "@/types/admin-tags-media";

function normalizeOption(text: string) {
  return text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

export function QuestionFormModal({
  question,
  onClose,
  onSaved,
}: {
  question?: Question;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useLocale();
  const m = t.assessments.bank.modal;
  const id = useId();
  const tags = useCourseOptions<Tag>("/admin/tags");

  const [type, setType] = useState<QuestionType>(
    question?.type ?? "SINGLE_CHOICE",
  );
  const [prompt, setPrompt] = useState(question?.prompt ?? "");
  const [options, setOptions] = useState<string[]>(
    question?.options.length ? [...question.options] : ["", "", "", ""],
  );
  const [correctIndices, setCorrectIndices] = useState<number[]>(
    question?.correctIndices.length ? [...question.correctIndices] : [0],
  );
  const [explanation, setExplanation] = useState(question?.explanation ?? "");
  const [tagIds, setTagIds] = useState<string[]>(
    question?.tags.map((tag) => tag.id) ?? [],
  );
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);

  const handleTypeChange = (next: QuestionType) => {
    setType(next);
    if (next === "BOOLEAN") {
      setOptions([m.defaultTrue, m.defaultFalse]);
      setCorrectIndices([0]);
      return;
    }
    if (options.length < 2) {
      setOptions(["", "", "", ""]);
    }
    if (next === "SINGLE_CHOICE") {
      setCorrectIndices([correctIndices[0] ?? 0]);
    } else if (next === "MULTIPLE_CHOICE" && correctIndices.length < 2) {
      setCorrectIndices(options.length >= 2 ? [0, 1] : [0]);
    }
  };

  const toggleCorrect = (index: number) => {
    if (type === "MULTIPLE_CHOICE") {
      setCorrectIndices((prev) =>
        prev.includes(index)
          ? prev.filter((item) => item !== index)
          : [...prev, index].sort((a, b) => a - b),
      );
      return;
    }
    setCorrectIndices([index]);
  };

  const removeOption = (index: number) => {
    if (type === "BOOLEAN" || options.length <= 2) return;
    setOptions((prev) => prev.filter((_, i) => i !== index));
    setCorrectIndices((prev) =>
      prev
        .filter((item) => item !== index)
        .map((item) => (item > index ? item - 1 : item)),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPrompt = prompt.trim();
    const cleanOptions = options.map((opt) => opt.trim());
    if (!cleanPrompt) {
      toast.error(m.validationPrompt);
      return;
    }
    if (cleanOptions.some((opt) => !opt)) {
      toast.error(m.validationOptions);
      return;
    }
    if (
      new Set(cleanOptions.map(normalizeOption)).size !== cleanOptions.length
    ) {
      toast.error(m.validationDistinct);
      return;
    }
    if (type === "MULTIPLE_CHOICE") {
      if (correctIndices.length < 2) {
        toast.error(m.validationCorrectMultiple);
        return;
      }
    } else if (correctIndices.length !== 1) {
      toast.error(m.validationCorrectSingle);
      return;
    }

    const payload: QuestionPayload = {
      type,
      prompt: cleanPrompt,
      options: cleanOptions,
      correctIndices,
      explanation: explanation.trim() || null,
      language: question?.language ?? "vi",
      tagIds,
    };

    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      if (question) {
        await api.patch(`/admin/questions/${question.id}`, payload);
      } else {
        await api.post("/admin/questions", payload);
      }
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };

  const typeHint =
    type === "MULTIPLE_CHOICE"
      ? m.multipleHint
      : type === "BOOLEAN"
        ? m.booleanHint
        : m.singleHint;

  return (
    <Dialog open onOpenChange={(open) => !open && !busyLock.current && onClose()}>
      <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }}
        closeLabel={t.common.admin.close}
        className="max-h-[90dvh] gap-0 overflow-hidden p-0 sm:max-w-2xl"
      >
        <DialogHeader className="shrink-0 border-b px-6 py-4">
          <DialogTitle>{question ? m.editTitle : m.createTitle}</DialogTitle>
          <DialogDescription>{m.description}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <fieldset
            disabled={busy}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5"
          >
            {question && question.assessmentCount > 0 ? (
              <div
                role="note"
                className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs leading-relaxed text-warning"
              >
                <AlertTriangle
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0"
                />
                <span>{m.sharedQuestionWarning(question.assessmentCount)}</span>
              </div>
            ) : null}
            <div className="space-y-2">
              <p className="text-sm font-medium">{m.typeLabel}</p>
              <div
                role="radiogroup"
                aria-label={m.typeLabel}
                className="grid grid-cols-3 gap-2 rounded-xl bg-muted p-1"
              >
                {QUESTION_TYPES.map((value) => {
                  const active = type === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => handleTypeChange(value)}
                      className={`rounded-lg px-3 py-2 text-sm font-medium ${pillStyles(active)}`}
                    >
                      {t.assessments.questionTypes[value]}
                    </button>
                  );
                })}
              </div>
            </div>

            <TextAreaField
              label={m.promptLabel}
              required
              rows={3}
              maxLength={10000}
              placeholder={m.promptPlaceholder}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">{m.optionsLabel}</p>
                <span className="text-xs text-muted-foreground">{typeHint}</span>
              </div>

              <div className="space-y-2">
                {options.map((opt, index) => {
                  const letter = String.fromCharCode(65 + index);
                  const isCorrect = correctIndices.includes(index);
                  return (
                    <div
                      key={index}
                      className={`flex items-center gap-2.5 rounded-lg border p-2 transition-colors ${
                        isCorrect
                          ? "border-success/40 bg-success-soft/50"
                          : "bg-muted/30"
                      }`}
                    >
                      <button
                        type="button"
                        aria-pressed={isCorrect}
                        aria-label={m.markCorrectAria(letter)}
                        onClick={() => toggleCorrect(index)}
                        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors ${
                          isCorrect
                            ? "border-success bg-success text-success-foreground"
                            : "border-border bg-card text-muted-foreground hover:border-primary"
                        }`}
                      >
                        {isCorrect ? (
                          <Check aria-hidden="true" className="size-3.5" />
                        ) : (
                          letter
                        )}
                      </button>
                      <Input
                        id={`${id}-opt-${index}`}
                        aria-label={m.optionPlaceholder(letter)}
                        placeholder={m.optionPlaceholder(letter)}
                        maxLength={10000}
                        value={opt}
                        onChange={(e) =>
                          setOptions((prev) =>
                            prev.map((row, i) =>
                              i === index ? e.target.value : row,
                            ),
                          )
                        }
                      />
                      {type !== "BOOLEAN" && options.length > 2 ? (
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={m.removeOptionAria(letter)}
                          onClick={() => removeOption(index)}
                        >
                          <X aria-hidden="true" className="size-4" />
                        </Button>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {type !== "BOOLEAN" && options.length < 20 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOptions((prev) => [...prev, ""])}
                >
                  <Plus aria-hidden="true" />
                  {m.addOption}
                </Button>
              ) : null}
            </div>

            <TextAreaField
              label={m.explanationLabel}
              rows={2}
              maxLength={10000}
              placeholder={m.explanationPlaceholder}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
            />

            <OptionsState resource={tags}>
              <MultiPicker
                label={m.tagsLabel}
                disabled={busy}
                value={tagIds}
                onChange={setTagIds}
                options={tags.data.map((tag) => ({
                  value: tag.id,
                  label: resolveMultiLang(tag.nameI18n, locale),
                }))}
              />
            </OptionsState>
          </fieldset>

          <div className="shrink-0 border-t bg-card px-6 py-3.5">
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={onClose}
                className="rounded-xl"
              >
                {t.common.admin.cancel}
              </Button>
              <ButtonLoading type="submit" disabled={busy} className="rounded-xl" loading={busy} loadingText={t.common.admin.saving}>
                {t.common.admin.save}
              </ButtonLoading>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
