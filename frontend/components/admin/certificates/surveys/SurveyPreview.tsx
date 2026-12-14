"use client";
import { useState } from "react";
import { Star } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { useLocale } from "@/lib/i18n/use-locale";
import { choiceQuestion, type SurveyDraftQuestion } from "@/lib/survey-builder";

export function SurveyPreview({
  questions,
}: {
  questions: SurveyDraftQuestion[];
}) {
  const { t } = useLocale();
  const d = t.certificateStudio;
  const [answers, setAnswers] = useState<
    Record<string, string | number | string[]>
  >({});
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <h3 className="font-semibold">{d.surveyPreview}</h3>
      {!questions.length ? (
        <p className="text-sm text-muted-foreground">
          {t.certificatesAdmin.surveys.emptyQuestions}
        </p>
      ) : null}
      <form onSubmit={(event) => event.preventDefault()} className="space-y-5">
        {questions.map((question, index) => {
          const answer = answers[question.id];
          return (
            <fieldset
              key={question.id}
              className="min-w-0 space-y-3 border-b pb-4 last:border-0"
            >
              <legend className="mb-3 text-sm font-medium">
                {index + 1}. {question.prompt}
                {question.required ? (
                  <span
                    className="text-destructive"
                    aria-label={t.certificatesAdmin.surveys.requiredLabel}
                  >
                    {" "}
                    *
                  </span>
                ) : null}
              </legend>
              {question.type === "TEXT" ? (
                <Textarea
                  aria-label={question.prompt}
                  placeholder={d.surveyAnswer}
                  required={question.required}
                  value={typeof answer === "string" ? answer : ""}
                  onChange={(event) =>
                    setAnswers({
                      ...answers,
                      [question.id]: event.target.value,
                    })
                  }
                />
              ) : choiceQuestion(question.type) ? (
                <div className="space-y-2">
                  {!question.options?.length ? (
                    <p className="text-xs text-muted-foreground">
                      {d.optionsRequired}
                    </p>
                  ) : (
                    question.options.map((option, optionIndex) => (
                      <label
                        key={optionIndex}
                        className="flex items-center gap-2 rounded-lg border p-2 text-sm"
                      >
                        {question.type === "MULTIPLE_CHOICE" ? (
                          <Checkbox
                            checked={
                              Array.isArray(answer) && answer.includes(option)
                            }
                            onCheckedChange={(checked) => {
                              const current = Array.isArray(answer)
                                ? answer
                                : [];
                              setAnswers({
                                ...answers,
                                [question.id]: checked
                                  ? [
                                      ...current.filter(
                                        (value) => value !== option,
                                      ),
                                      option,
                                    ]
                                  : current.filter((value) => value !== option),
                              });
                            }}
                          />
                        ) : (
                          <input
                            type="radio"
                            name={`preview-${question.id}`}
                            value={option}
                            checked={answer === option}
                            onChange={() =>
                              setAnswers({ ...answers, [question.id]: option })
                            }
                            required={question.required}
                          />
                        )}
                        {option}
                      </label>
                    ))
                  )}
                </div>
              ) : (
                <div
                  role="radiogroup"
                  aria-label={question.prompt}
                  className="flex flex-wrap gap-1.5"
                >
                  {Array.from(
                    { length: question.type === "RATING" ? 5 : 10 },
                    (_, score) => score + 1,
                  ).map((score) => (
                    <button
                      key={score}
                      type="button"
                      role="radio"
                      aria-checked={answer === score}
                      aria-label={d.scoreLabel(question.prompt, score)}
                      className={`flex size-8 items-center justify-center rounded-lg border text-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 ${typeof answer === "number" && (question.type === "RATING" ? answer >= score : answer === score) ? "border-warning/40 bg-warning-soft text-warning" : "text-muted-foreground"}`}
                      onClick={() =>
                        setAnswers({ ...answers, [question.id]: score })
                      }
                    >
                      {question.type === "RATING" ? (
                        <Star
                          aria-hidden
                          className="size-5"
                          fill={
                            typeof answer === "number" && answer >= score
                              ? "currentColor"
                              : "none"
                          }
                        />
                      ) : (
                        score
                      )}
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
          );
        })}
      </form>
    </section>
  );
}
