"use client";
import { useRef, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, ButtonLoading } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  EnterpriseSelect,
  TextField,
} from "@/components/admin/shared/EnterpriseUI";
import { ConfirmActionDialog } from "@/components/admin/shared/ConfirmActionDialog";
import { AdminSortableList } from "@/components/admin/shared/AdminSortable";
import { moveItem } from "@/lib/admin-course-builder";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  choiceQuestion,
  normalizeSurveyQuestions,
  surveyStarter,
  SURVEY_EDITOR_TYPES,
  validSurveyQuestions,
  type SurveyDraftQuestion,
  type SurveyPreset,
} from "@/lib/survey-builder";
import { enterpriseError } from "@/lib/admin-enterprise";
import api from "@/lib/api";
import type { SurveyTemplate } from "@/types/admin-settings";
import { SurveyPreview } from "./SurveyPreview";

export function SurveyEditor({
  template,
  onClose,
  onSaved,
}: {
  template?: SurveyTemplate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useLocale();
  const d = t.certificateStudio,
    s = t.certificatesAdmin.surveys;
  const [name, setName] = useState(template?.nameI18n.vi ?? "");
  const [questions, setQuestions] = useState(() =>
    normalizeSurveyQuestions(template?.questionsJson),
  );
  const [preset, setPreset] = useState<SurveyPreset | null>(null);
  const busyLock = useRef(false);
  const [busy, setBusy] = useState(false);
  const change = (id: string, patch: Partial<SurveyDraftQuestion>) =>
    setQuestions((previous) =>
      previous.map((question) =>
        question.id === id ? { ...question, ...patch } : question,
      ),
    );
  const applyStarter = (value: SurveyPreset) =>
    setQuestions(
      surveyStarter(value, d.surveyPresetQuestions, d.optionSamples),
    );
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (
      !name.trim() ||
      !questions.length ||
      questions.some((question) => !question.prompt.trim())
    ) {
      toast.error(d.questionsRequired);
      return;
    }
    if (!validSurveyQuestions(questions)) {
      toast.error(d.optionsRequired);
      return;
    }
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    try {
      const payload = {
        nameI18n: { ...template?.nameI18n, vi: name.trim() },
        questionsJson: questions.map((question) => ({
          ...question,
          prompt: question.prompt.trim(),
          ...(question.options?.length
            ? { options: question.options.map((option) => option.trim()) }
            : {}),
        })),
      };
      if (template)
        await api.patch(`/admin/surveys/templates/${template.id}`, payload);
      else await api.post("/admin/surveys/templates", payload);
      toast.success(t.common.admin.saved);
      onSaved();
    } catch (error) {
      toast.error(enterpriseError(error, t));
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open && !busyLock.current) onClose();
        }}
      >
        <DialogContent
        onEscapeKeyDown={event => { if (busyLock.current) event.preventDefault(); }}
        onPointerDownOutside={event => { if (busyLock.current) event.preventDefault(); }}
          closeLabel={t.common.admin.close}
          className="max-h-[95dvh] overflow-y-auto sm:max-w-7xl"
        >
          <DialogHeader>
            <DialogTitle>
              {template ? s.editTemplate : s.addTemplate}
            </DialogTitle>
            <DialogDescription>
              {template ? d.templateStructureLockedHint : d.surveyPreview}
            </DialogDescription>
          </DialogHeader>
          <div className="grid items-start gap-5 lg:grid-cols-12">
            <form onSubmit={save} className="min-w-0 space-y-4 lg:col-span-7">
              <fieldset disabled={busy} className="min-w-0 space-y-4">
                <TextField
                  id="survey-name"
                  label={d.nameVi}
                  maxLength={200}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
                <div className="space-y-2 rounded-xl border bg-muted/30 p-3">
                  <h3 className="text-sm font-medium">{d.surveyPresets}</h3>
                  <div className="flex flex-wrap gap-2">
                    {(["afterCourse", "instructor", "quick"] as const).map(
                      (value) => (
                        <Button
                          key={value}
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() =>
                            questions.length
                              ? setPreset(value)
                              : applyStarter(value)
                          }
                        >
                          {d.surveyPresetNames[value]}
                        </Button>
                      ),
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{s.questionsLabel}</h3>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={questions.length >= 100}
                    onClick={() =>
                      setQuestions([
                        ...questions,
                        {
                          id: crypto.randomUUID(),
                          prompt: "",
                          type: "RATING",
                          required: true,
                        },
                      ])
                    }
                  >
                    <Plus aria-hidden />
                    {s.addQuestion}
                  </Button>
                </div>
                <AdminSortableList
                  items={questions}
                  getKey={(question) => question.id}
                  getLabel={(question) =>
                    question.prompt || s.questionPromptLabel
                  }
                  disabled={busy}
                  onReorder={(from, to) =>
                    setQuestions(moveItem(questions, from, to))
                  }
                  renderItem={(question, index, { handle }) => (
                    <div className="space-y-3 rounded-xl border bg-card p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {handle}
                        <Badge
                          variant={
                            question.type === "RATING"
                              ? "warning"
                              : question.type === "TEXT"
                                ? "success"
                                : "info"
                          }
                        >
                          {s.questionTypes[question.type]}
                        </Badge>
                        <div className="ms-auto flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            disabled={questions.length >= 100}
                            aria-label={d.duplicateQuestion}
                            onClick={() =>
                              setQuestions([
                                ...questions.slice(0, index + 1),
                                {
                                  ...question,
                                  id: crypto.randomUUID(),
                                  options: question.options
                                    ? [...question.options]
                                    : undefined,
                                },
                                ...questions.slice(index + 1),
                              ])
                            }
                          >
                            <Copy aria-hidden />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={s.removeQuestion}
                            className="text-destructive"
                            onClick={() =>
                              setQuestions(
                                questions.filter(
                                  (item) => item.id !== question.id,
                                ),
                              )
                            }
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                      </div>
                      <TextField
                        id={`question-${question.id}`}
                        label={s.questionPromptLabel}
                        maxLength={2000}
                        value={question.prompt}
                        onChange={(event) =>
                          change(question.id, { prompt: event.target.value })
                        }
                      />
                      <EnterpriseSelect
                        label={s.questionTypeLabel}
                        disabled={busy}
                        value={question.type}
                        onValueChange={(value) =>
                          change(question.id, {
                            type: value as SurveyDraftQuestion["type"],
                            ...(choiceQuestion(
                              value as SurveyDraftQuestion["type"],
                            ) && !question.options?.length
                              ? { options: [...d.optionSamples] }
                              : {}),
                          })
                        }
                        options={SURVEY_EDITOR_TYPES.map((value) => ({
                          value,
                          label: s.questionTypes[value],
                        }))}
                      />
                      {choiceQuestion(question.type) ? (
                        <div className="space-y-2">
                          <p className="text-xs font-medium">{d.options}</p>
                          {question.options?.map((option, optionIndex) => (
                            <div key={optionIndex} className="flex gap-2">
                              <Input
                                aria-label={d.newOption(optionIndex + 1)}
                                maxLength={200}
                                value={option}
                                onChange={(event) =>
                                  change(question.id, {
                                    options: question.options?.map(
                                      (value, i) =>
                                        i === optionIndex
                                          ? event.target.value
                                          : value,
                                    ),
                                  })
                                }
                              />
                              <Button
                                type="button"
                                size="icon-sm"
                                variant="ghost"
                                aria-label={d.removeOption}
                                onClick={() =>
                                  change(question.id, {
                                    options: question.options?.filter(
                                      (_, i) => i !== optionIndex,
                                    ),
                                  })
                                }
                              >
                                <Trash2 aria-hidden />
                              </Button>
                            </div>
                          ))}
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={(question.options?.length ?? 0) >= 20}
                            onClick={() =>
                              change(question.id, {
                                options: [
                                  ...(question.options ?? []),
                                  d.newOption(
                                    (question.options?.length ?? 0) + 1,
                                  ),
                                ],
                              })
                            }
                          >
                            {d.addOption}
                          </Button>
                        </div>
                      ) : null}
                      <Label className="flex items-center justify-between gap-3 text-xs">
                        {s.requiredLabel}
                        <Switch
                          checked={question.required}
                          onCheckedChange={(required) =>
                            change(question.id, { required })
                          }
                        />
                      </Label>
                    </div>
                  )}
                />
              </fieldset>
              <div className="flex justify-end gap-2 border-t pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={onClose}
                >
                  {t.common.admin.cancel}
                </Button>
                <ButtonLoading type="submit" disabled={busy} loading={busy} loadingText={t.common.admin.saving}>
                  {t.common.admin.save}
                </ButtonLoading>
              </div>
            </form>
            <aside className="min-w-0 lg:sticky lg:top-0 lg:col-span-5">
              <SurveyPreview questions={questions} />
            </aside>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmActionDialog
        open={preset !== null}
        onOpenChange={(open) => {
          if (!open) setPreset(null);
        }}
        title={d.surveyReplace}
        description={d.surveyReplace}
        confirmLabel={t.common.admin.confirm}
        cancelLabel={t.common.admin.cancel}
        onConfirm={async () => {
          if (preset) applyStarter(preset);
        }}
      />
    </>
  );
}
