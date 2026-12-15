"use client";

import { useId, useRef, useState } from "react";
import { ClipboardList, Eye, EyeOff, Star } from "lucide-react";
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
import { classifyApiError } from "@/lib/api-error";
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
  onRefreshState?: () => Promise<void> | void;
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
  onRefreshState,
}: CourseSurveyDialogProps) {
  const historicalLocked = Boolean(
    surveyState?.historicalResponseLocked && surveyState?.historicalResponse,
  );
  if (!open || (!surveyState?.surveyTemplate && !historicalLocked)) return null;
  if (historicalLocked && surveyState?.historicalResponse) {
    return (
      <HistoricalCourseSurveyDialog
        open={open}
        onOpenChange={onOpenChange}
        courseTitle={courseTitle}
        response={surveyState.historicalResponse}
      />
    );
  }
  if (!surveyState?.surveyTemplate) return null;
  const existing = surveyState.response ?? null;

  return (
    <CourseSurveyDialogBody
      key={`${courseId}:${surveyState.surveyTemplate.id}:${surveyState.surveyTemplate.revision}:${existing?.id ?? "new"}:${existing?.updatedAt ?? ""}`}
      open={open}
      onOpenChange={onOpenChange}
      courseId={courseId}
      courseTitle={courseTitle}
      token={token}
      template={surveyState.surveyTemplate}
      existing={existing}
      onSubmitted={onSubmitted}
      onRefreshState={onRefreshState}
    />
  );
}

function HistoricalCourseSurveyDialog({
  open,
  onOpenChange,
  courseTitle,
  response,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseTitle: string;
  response: CourseSurveyResponseRecord;
}) {
  const { t, intlTag } = useLocale();
  const s = t.courseSurvey;
  const formattedDate = new Intl.DateTimeFormat(intlTag, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(response.updatedAt));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={t.common.admin.close}
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden border-border/80 p-0 sm:max-w-xl"
      >
        <div className="shrink-0 border-b bg-card px-4 pt-5 pb-4 pr-14 sm:px-6 sm:pt-6 sm:pb-5 sm:pr-14">
          <DialogHeader className="space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <ClipboardList aria-hidden="true" className="size-4.5" />
              </span>
              <Badge variant="secondary">
                {response.anonymous
                  ? s.anonymousOnBadge
                  : s.anonymousOffBadge}
              </Badge>
              <Badge variant="info">{formattedDate}</Badge>
            </div>
            <DialogTitle className="text-xl font-semibold tracking-tight">
              {s.historicalLockedTitle}
            </DialogTitle>
            <DialogDescription className="space-y-1">
              <span className="block font-semibold text-foreground">
                {courseTitle}
              </span>
              <span className="block text-xs leading-relaxed text-muted-foreground">
                {s.historicalLockedDescription}
              </span>
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {response.answers.map((ans, index) => (
            <div
              key={`${ans.questionId}-${index}`}
              className="space-y-1 rounded-xl border border-border bg-muted/30 p-3.5"
            >
              <p className="text-xs font-medium text-muted-foreground">
                {ans.prompt || ans.questionId}
              </p>
              <p className="text-sm font-semibold text-foreground">
                {Array.isArray(ans.value)
                  ? ans.value.join(", ")
                  : String(ans.value)}
              </p>
            </div>
          ))}
        </div>

        <DialogFooter className="shrink-0 border-t bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => onOpenChange(false)}
          >
            {s.closeBtn}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
  onRefreshState,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  courseId: string;
  courseTitle: string;
  token?: string;
  template: CourseSurveyTemplate;
  existing: CourseSurveyResponseRecord | null;
  onSubmitted: (response: CourseSurveyResponseRecord) => void;
  onRefreshState?: () => Promise<void> | void;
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
          surveyTemplateId: template.id,
          surveyTemplateRevision: template.revision,
          ...(existing ? {} : { anonymous }),
          answers: formattedAnswers,
        },
        token,
      );

      toast.success(existing ? s.updateSuccess : s.saveSuccess);
      onSubmitted(saved);
      onOpenChange(false);
    } catch (error) {
      if (classifyApiError(error).isUncertainOutcome) {
        toast.error(t.common.loading.ambiguousOutcome);
        void onRefreshState?.();
      } else {
        const code = (
          error as { response?: { data?: { code?: string } } } | undefined
        )?.response?.data?.code;
        if (code === "SURVEY_TEMPLATE_CHANGED") {
          toast.error(s.templateChangedError);
          void onRefreshState?.();
        } else if (code === "HISTORICAL_SURVEY_RESPONSE_LOCKED") {
          toast.error(s.historicalLockedError);
          void onRefreshState?.();
        } else if (code === "ANONYMITY_IMMUTABLE") {
          toast.error(s.anonymityImmutableError);
          void onRefreshState?.();
        } else if (code === "ENROLLMENT_REQUIRED") {
          toast.error(s.enrollmentRequiredError);
          void onRefreshState?.();
        } else if (code === "SURVEY_NOT_ATTACHED") {
          toast.error(s.notAttachedError);
          void onRefreshState?.();
        } else {
          toast.error(s.saveError);
        }
      }
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitLock.current) onOpenChange(next);
      }}
    >
      <DialogContent
        onEscapeKeyDown={(event) => {
          if (submitLock.current) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (submitLock.current) event.preventDefault();
        }}
        closeLabel={t.common.admin.close}
        className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden border-border/80 p-0 sm:max-w-xl"
      >
        <div className="shrink-0 border-b bg-card px-4 pt-5 pb-4 pr-14 sm:px-6 sm:pt-6 sm:pb-5 sm:pr-14">
          <DialogHeader className="space-y-2.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex size-9 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <ClipboardList aria-hidden="true" className="size-4.5" />
              </span>
              {templateTitle ? (
                <Badge variant="secondary">{templateTitle}</Badge>
              ) : null}
              {existing ? (
                <Badge variant="success" dot>
                  {s.submittedBadge}
                </Badge>
              ) : null}
            </div>
            <DialogTitle className="text-xl font-semibold tracking-tight">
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

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <fieldset disabled={submitting} className="space-y-4">
              <div className="space-y-3.5">
                {template.questions.map((question, index) => {
                  const answer = answers[question.id];
                  return (
                    <fieldset
                      key={question.id}
                      className="min-w-0 space-y-3 rounded-xl border border-border bg-muted/30 p-3.5 sm:p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <legend className="flex items-start gap-2.5 text-sm font-semibold text-foreground">
                          <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-semibold tabular-nums text-muted-foreground">
                            {index + 1}
                          </span>
                          <span className="leading-snug">
                            {question.prompt}
                          </span>
                        </legend>
                        <Badge
                          variant={
                            question.required ? "destructive" : "secondary"
                          }
                          dot={question.required}
                          className="shrink-0"
                        >
                          {question.required
                            ? s.requiredBadge
                            : s.optionalBadge}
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
                                  ? Array.isArray(answer) &&
                                    answer.includes(option)
                                  : answer === option;
                              return (
                                <label
                                  key={optIndex}
                                  className={cn(
                                    "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm transition-[color,background-color,border-color] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]",
                                    selected
                                      ? "border-accent-foreground/60 bg-accent font-medium text-foreground"
                                      : "border-border bg-card hover:bg-surface-hover",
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
                                            : current.filter(
                                                (v) => v !== option,
                                              ),
                                        }));
                                      }}
                                    />
                                  ) : (
                                    <input
                                      type="radio"
                                      name={`survey-${question.id}`}
                                      value={option}
                                      checked={selected}
                                      className="size-4 shrink-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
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
                          className={cn(
                            question.type === "RATING"
                              ? "flex flex-wrap gap-2"
                              : "grid grid-cols-5 gap-2 sm:flex sm:flex-wrap",
                          )}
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
                                  "flex min-h-9 min-w-9 items-center justify-center rounded-lg border text-sm font-semibold transition-[color,background-color,border-color,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2 motion-safe:active:scale-[0.97] [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11",
                                  question.type !== "RATING" &&
                                    "w-full sm:w-auto",
                                  selected
                                    ? question.type === "RATING"
                                      ? "border-warning/60 bg-warning-soft text-warning"
                                      : "border-primary bg-primary text-primary-foreground"
                                    : "border-border bg-card text-muted-foreground hover:bg-surface-hover hover:text-foreground",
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

              <div
                className={cn(
                  "flex min-h-11 items-start justify-between gap-4 rounded-xl border px-4 py-3.5 transition-colors",
                  anonymous
                    ? "border-accent-foreground/45 bg-accent/55"
                    : "border-border bg-muted/40",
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
                          className="size-4 text-foreground"
                        />
                      ) : (
                        <Eye
                          aria-hidden="true"
                          className="size-4 text-muted-foreground"
                        />
                      )}
                      <span>{s.anonymousLabel}</span>
                    </Label>
                    <Badge variant="secondary">
                      {anonymous ? s.anonymousOnBadge : s.anonymousOffBadge}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {s.anonymousHint}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {existing
                      ? s.anonymousLockedHint
                      : s.anonymousImmutableHint}
                  </p>
                </div>
                <Switch
                  id={anonSwitchId}
                  checked={anonymous}
                  disabled={Boolean(existing) || submitting}
                  onCheckedChange={setAnonymous}
                />
              </div>

              {validationError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/50 bg-destructive-soft px-3.5 py-2.5 text-xs font-semibold text-destructive"
                >
                  {validationError}
                </p>
              ) : null}
            </fieldset>
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:gap-2 sm:px-6">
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
              className="rounded-xl font-semibold"
            >
              {existing ? s.updateBtn : s.submitBtn}
            </ButtonLoading>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
