"use client";
import { useId } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TextField } from "@/components/admin/shared/EnterpriseUI";
import {
  panelClass,
  TextAreaField,
} from "@/components/admin/courses/builder/BuilderUI";
import { useLocale } from "@/lib/i18n/use-locale";
import {
  AI_WIZARD_MAX_QUESTIONS,
  AI_WIZARD_MIN_QUESTIONS,
  type DraftQuizQuestion,
} from "@/types/admin-ai-wizard";
import { clampInt, newClientId } from "./wizard-helpers";

export function QuizStep({
  questionCount,
  questions,
  configured,
  busy,
  onQuestionCountChange,
  onQuestionsChange,
  onGenerateQuiz,
  onBack,
  onNext,
}: {
  questionCount: number;
  questions: DraftQuizQuestion[];
  configured: boolean;
  busy: boolean;
  onQuestionCountChange: (count: number) => void;
  onQuestionsChange: (next: DraftQuizQuestion[]) => void;
  onGenerateQuiz: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { t } = useLocale();
  const q = t.aiWizard.quiz;
  const id = useId();

  const updateQuestion = (
    clientId: string,
    patch: Partial<DraftQuizQuestion>,
  ) => {
    onQuestionsChange(
      questions.map((item) =>
        item.clientId === clientId ? { ...item, ...patch } : item,
      ),
    );
  };

  const addQuestion = () => {
    onQuestionsChange([
      ...questions,
      {
        clientId: newClientId(),
        question: "",
        options: ["", "", "", ""],
        correctIndex: 0,
        explanation: "",
      },
    ]);
  };

  return (
    <section className={`${panelClass} space-y-6`}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{q.heading}</h2>
        <p className="text-sm text-muted-foreground">{q.subtitle}</p>
      </div>

      <fieldset disabled={busy} className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border bg-muted/30 p-4">
          <div className="w-full space-y-1 sm:w-52">
            <TextField
              id={`${id}-question-count`}
              label={q.questionCountLabel}
              type="number"
              min={AI_WIZARD_MIN_QUESTIONS}
              max={AI_WIZARD_MAX_QUESTIONS}
              value={questionCount}
              onChange={(e) =>
                onQuestionCountChange(
                  clampInt(
                    e.target.value,
                    AI_WIZARD_MIN_QUESTIONS,
                    AI_WIZARD_MAX_QUESTIONS,
                    questionCount,
                  ),
                )
              }
            />
            <p className="text-xs text-muted-foreground">
              {q.questionCountHint}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={addQuestion}>
              <Plus aria-hidden="true" />
              {q.addQuestion}
            </Button>
            <Button
              type="button"
              disabled={!configured || busy}
              onClick={onGenerateQuiz}
            >
              {busy ? (
                <Spinner />
              ) : (
                <Sparkles aria-hidden="true" className="size-4" />
              )}
              {busy ? q.generatingQuiz : q.generateQuiz}
            </Button>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-muted/30 px-6 py-10 text-center">
            <p className="font-medium">{q.emptyTitle}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {q.emptyDescription}
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {questions.map((item, index) => (
              <article
                key={item.clientId}
                className="space-y-4 rounded-xl border bg-card p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="secondary">{q.questionIndex(index + 1)}</Badge>
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive-soft hover:text-destructive"
                    aria-label={q.removeQuestion}
                    onClick={() =>
                      onQuestionsChange(
                        questions.filter((row) => row.clientId !== item.clientId),
                      )
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>

                <TextAreaField
                  label={q.questionTextLabel}
                  required
                  rows={2}
                  placeholder={q.questionTextPlaceholder}
                  value={item.question}
                  onChange={(e) =>
                    updateQuestion(item.clientId, { question: e.target.value })
                  }
                />

                <fieldset className="space-y-2.5">
                  <legend className="text-sm font-medium">
                    {q.optionsLabel}
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {item.options.map((optionText, optIndex) => {
                      const letter = String.fromCharCode(65 + optIndex);
                      const inputId = `${id}-q-${item.clientId}-opt-${optIndex}`;
                      const isCorrect = item.correctIndex === optIndex;
                      return (
                        <div
                          key={optIndex}
                          className={`flex items-center gap-2.5 rounded-lg border p-2.5 transition-colors ${
                            isCorrect
                              ? "border-primary bg-primary/5"
                              : "bg-muted/30"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`correct-${id}-${item.clientId}`}
                            checked={isCorrect}
                            aria-label={q.correctAnswerAria(letter)}
                            onChange={() =>
                              updateQuestion(item.clientId, {
                                correctIndex: optIndex,
                              })
                            }
                            className="size-4 shrink-0 cursor-pointer accent-primary"
                          />
                          <Label
                            htmlFor={inputId}
                            className="w-5 shrink-0 font-semibold text-muted-foreground"
                          >
                            {letter}
                          </Label>
                          <Input
                            id={inputId}
                            value={optionText}
                            placeholder={q.optionPlaceholder(letter)}
                            onChange={(e) =>
                              updateQuestion(item.clientId, {
                                options: item.options.map((val, i) =>
                                  i === optIndex ? e.target.value : val,
                                ),
                              })
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </fieldset>

                <TextAreaField
                  label={q.explanationLabel}
                  rows={2}
                  placeholder={q.explanationPlaceholder}
                  value={item.explanation}
                  onChange={(e) =>
                    updateQuestion(item.clientId, {
                      explanation: e.target.value,
                    })
                  }
                />
              </article>
            ))}
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <Button type="button" variant="outline" disabled={busy} onClick={onBack}>
          {t.common.admin.back}
        </Button>
        <Button type="button" disabled={busy} onClick={onNext}>
          {q.skipOrNext(questions.length)}
        </Button>
      </div>
    </section>
  );
}
