"use client";

import { useId, useRef, useState } from "react";
import {
  CheckCircle2,
  ClipboardList,
  Eye,
  EyeOff,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ButtonLoading } from "@/components/ui/loading";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { submitLearnerCourseSurvey } from "@/lib/api";
import { resolveMultiLang } from "@/components/admin/shared/MultiLangInput";
import { useLocale } from "@/lib/i18n/use-locale";
import { choiceQuestion } from "@/lib/survey-builder";
import { cn } from "@/lib/utils";
import type {
  CourseSurveyQuestion,
  CourseSurveyResponseRecord,
  CourseSurveyTemplate,
  LearnerCourseSurveyState,
} from "@/types/course-review";

const MAX_TEXT_LENGTH = 2000;

interface CourseSurveyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  surveyState: LearnerCourseSurveyState | null;
  onSubmitted: (response: CourseSurveyResponseRecord) => void;
}

type AnswerValue = string | number | string[];

function buildInitialAnswers(
  response: CourseSurveyResponseRecord | null,
): Record<string, AnswerValue> {
  const next: Record<string, AnswerValue> = {};
  if (!response?.answers) return next;
  for (const item of response.answers) {
    if (item.questionId && item.value !== undefined) {
      next[item.questionId] = item.value;
    }
  }
  return next;
}

function isQuestionAnswered(
  question: CourseSurveyQuestion,
  value: AnswerValue | undefined,
): boolean {
  if (value === undefined || value === null) return false;
  if (question.type === "TEXT" || question.type === "SINGLE_CHOICE") {
    return typeof value === "string" && value.trim().length > 0;
  }
  if (question.type === "MULTIPLE_CHOICE") {
    return Array.isArray(value) && value.length > 0;
  }
  return typeof value === "number" && Number.isInteger(value);
}

export function CourseSurveyDialog({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  token,
  surveyState,
  onSubmitted,
}: CourseSurveyDialogProps) {
  if (!open || !surveyState?.surveyTemplate) return null;
  const existing = surveyState.response ?? null;

  return (
    <CourseSurveyDialogBody
      key={`${courseId}:${surveyState.surveyTemplate.id}:${existing?.id ?? "new"}:${existing?.updatedAt ?? ""}`}
      open={open}
      onOpenChange={onOpenChange}
      courseId={courseId}
      courseTitle={courseTitle}
      token={token}
      template={surveyState.surveyTemplate}
      existing={existing}
      onSubmitted={onSubmitted}
    />
  );
}

function CourseSurveyDialogBody({
  open,
  onOpenChange,
  courseId,
  courseTitle,
  token,
  template,
  existing,
  onSubmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  template: CourseSurveyTemplate;
  existing: CourseSurveyResponseRecord | null;
  onSubmitted: (response: CourseSurveyResponseRecord) => void;
}) {
  const { t, locale } = useLocale();
  const s = t.courseSurvey;
  const anonSwitchId = useId();

  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
    buildInitialAnswers(existing),
  );
  const [anonymous, setAnonymous] = useState<boolean>(
    existing?.anonymous ?? false,
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const submitLock = useRef(false);
  const [submitting, setSubmitting] = useState(false);

  const templateTitle = resolveMultiLang(template.nameI18n, locale);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitLock.current) return;

    for (const question of template.questions) {
      if (
        question.required &&
        !isQuestionAnswered(question, answers[question.id])
      ) {
        setValidationError(s.requiredError);
        return;
      }
    }

    setValidationError(null);
    submitLock.current = true;
    setSubmitting(true);

    try {
      const formattedAnswers = template.questions
        .filter((question) =>
          isQuestionAnswered(question, answers[question.id]),
        )
        .map((question) => {
          const val = answers[question.id];
          return {
            questionId: question.id,
            value: typeof val === "string" ? val.trim() : val,
          };
        });

      const saved = await submitLearnerCourseSurvey(
        courseId,
        {
          anonymous,
          answers: formattedAnswers,
        },
        token,
      );

      toast.success(existing ? s.updateSuccess : s.saveSuccess);
      onSubmitted(saved);
      onOpenChange(false);
    } catch (error) {
      const code = (
        error as { response?: { data?: { code?: string } } } | undefined
      )?.response?.data?.code;
      toast.error(
        code === "SURVEY_NOT_ATTACHED" ? s.notAttachedError : s.saveError,
      );
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitLock.current) onOpenChange(next); }}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="max-h-[90vh] overflow-y-auto border-border/80 p-0 sm:max-w-xl"
      >
        <div className="border-b bg-gradient-to-br from-indigo-500/12 via-primary/8 to-card px-6 pt-6 pb-5">
          <DialogHeader className="space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 ring-1 ring-indigo-500/25 dark:text-indigo-300">
                <ClipboardList aria-hidden="true" className="size-4.5" />
              </span>
              {templateTitle ? (
                <Badge
                  variant="outline"
                  className="border-indigo-500/35 bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300"
                >
                  {templateTitle}
                </Badge>
              ) : null}
              {existing ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 aria-hidden="true" className="size-3" />
                  {s.submittedBadge}
                </Badge>
              ) : null}
            </div>
            <DialogTitle className="text-xl font-bold tracking-tight">
              {existing ? s.dialogEditTitle : s.dialogTitle}
            </DialogTitle>
            <DialogDescription className="space-y-1">
              <span className="block font-semibold text-foreground">
                {courseTitle}
              </span>
              <span className="block text-xs leading-relaxed text-muted-foreground">
                {s.dialogSubtitle}
              </span>
            </DialogDescription>
          </DialogHeader>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <fieldset disabled={submitting} className="contents">
          <div className="space-y-3.5">
            {template.questions.map((question, index) => {
              const answer = answers[question.id];
              return (
                <fieldset
                  key={question.id}
                  className="min-w-0 space-y-3 rounded-2xl border border-border/80 bg-muted/15 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <legend className="flex items-start gap-2.5 text-sm font-semibold text-foreground">
                      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-xs font-bold tabular-nums text-indigo-700 dark:text-indigo-300">
                        {index + 1}
                      </span>
                      <span className="leading-snug">{question.prompt}</span>
                    </legend>
                    <Badge
                      variant="outline"
                      className={cn(
                        "shrink-0 px-2 py-0 text-[10px] font-semibold",
                        question.required
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                          : "border-border bg-muted/60 text-muted-foreground",
                      )}
                    >
                      {question.required ? s.requiredBadge : s.optionalBadge}
                    </Badge>
                  </div>

                  {question.type === "TEXT" ? (
                    <Textarea
                      aria-label={question.prompt}
                      placeholder={s.answerPlaceholder}
                      rows={2}
                      maxLength={MAX_TEXT_LENGTH}
                      value={typeof answer === "string" ? answer : ""}
                      onChange={(event) => {
                        setValidationError(null);
                        setAnswers((prev) => ({
                          ...prev,
                          [question.id]: event.target.value,
                        }));
                      }}
                      className="resize-none rounded-xl bg-background"
                    />
                  ) : choiceQuestion(question.type) ? (
                    <div className="space-y-2">
                      {!question.options.length ? (
                        <p className="text-xs text-muted-foreground">
                          {s.optionsUnavailable}
                        </p>
                      ) : (
                        question.options.map((option, optIndex) => {
                          const selected =
                            question.type === "MULTIPLE_CHOICE"
                              ? Array.isArray(answer) && answer.includes(option)
                              : answer === option;
                          return (
                            <label
                              key={optIndex}
                              className={cn(
                                "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-colors",
                                selected
                                  ? "border-indigo-500/45 bg-indigo-500/10 font-medium text-foreground"
                                  : "border-border/75 bg-card hover:bg-muted/40",
                              )}
                            >
                              {question.type === "MULTIPLE_CHOICE" ? (
                                <Checkbox
                                  checked={selected}
                                  onCheckedChange={(checked) => {
                                    setValidationError(null);
                                    const current = Array.isArray(answer)
                                      ? answer
                                      : [];
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [question.id]: checked
                                        ? [
                                            ...current.filter(
                                              (v) => v !== option,
                                            ),
                                            option,
                                          ]
                                        : current.filter((v) => v !== option),
                                    }));
                                  }}
                                />
                              ) : (
                                <input
                                  type="radio"
                                  name={`survey-${question.id}`}
                                  value={option}
                                  checked={selected}
                                  onChange={() => {
                                    setValidationError(null);
                                    setAnswers((prev) => ({
                                      ...prev,
                                      [question.id]: option,
                                    }));
                                  }}
                                />
                              )}
                              <span>{option}</span>
                            </label>
                          );
                        })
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
                        (_, idx) => idx + 1,
                      ).map((score) => {
                        const selected =
                          typeof answer === "number" &&
                          (question.type === "RATING"
                            ? answer >= score
                            : answer === score);
                        return (
                          <button
                            key={score}
                            type="button"
                            role="radio"
                            aria-checked={answer === score}
                            aria-label={
                              question.type === "RATING"
                                ? s.starLabel(score)
                                : s.scaleLabel(score)
                            }
                            onClick={() => {
                              setValidationError(null);
                              setAnswers((prev) => ({
                                ...prev,
                                [question.id]: score,
                              }));
                            }}
                            className={cn(
                              "flex size-9 items-center justify-center rounded-xl border text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                              selected
                                ? question.type === "RATING"
                                  ? "border-amber-400/50 bg-amber-500/15 text-amber-500 dark:text-amber-300"
                                  : "border-indigo-500/50 bg-indigo-500 text-white shadow-xs"
                                : "border-border/75 bg-card text-muted-foreground hover:border-indigo-400/40 hover:text-foreground",
                            )}
                          >
                            {question.type === "RATING" ? (
                              <Star
                                aria-hidden="true"
                                className="size-4"
                                fill={selected ? "currentColor" : "none"}
                              />
                            ) : (
                              score
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </fieldset>
              );
            })}
          </div>

          {/* Anonymous Toggle */}
          <div
            className={cn(
              "flex items-start justify-between gap-4 rounded-2xl border px-4 py-3.5 transition-colors",
              anonymous
                ? "border-violet-500/35 bg-violet-500/[0.06]"
                : "border-border/80 bg-muted/25",
            )}
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Label
                  htmlFor={anonSwitchId}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-foreground"
                >
                  {anonymous ? (
                    <EyeOff
                      aria-hidden="true"
                      className="size-4 text-violet-600 dark:text-violet-300"
                    />
                  ) : (
                    <Eye
                      aria-hidden="true"
                      className="size-4 text-sky-600 dark:text-sky-300"
                    />
                  )}
                  <span>{s.anonymousLabel}</span>
                </Label>
                <Badge
                  variant="outline"
                  className={cn(
                    "px-2 py-0 text-[10px] font-semibold",
                    anonymous
                      ? "border-violet-500/35 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                      : "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300",
                  )}
                >
                  {anonymous ? s.anonymousOnBadge : s.anonymousOffBadge}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {s.anonymousHint}
              </p>
            </div>
            <Switch
              id={anonSwitchId}
              checked={anonymous}
              onCheckedChange={setAnonymous}
            />
          </div>

          {validationError ? (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {validationError}
            </p>
          ) : null}

          </fieldset>
          <DialogFooter className="gap-2 border-t pt-4 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              {s.closeBtn}
            </Button>
            <ButtonLoading
              type="submit"
              loading={submitting}
              loadingText={s.submittingBtn}
              className="rounded-xl bg-indigo-600 font-semibold text-white shadow-xs hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {existing
                  ? s.updateBtn
                  : s.submitBtn}
            </ButtonLoading>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
