"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, CalendarClock, CheckCircle2, Circle, ExternalLink } from "lucide-react";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button, ButtonLoading } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress } from "@/components/ui/progress";
import { useLocale } from "@/lib/i18n/use-locale";
import { getLocalizedApiError } from "@/lib/api-error";
import { useSafeMutation, useKeyedBusy } from "@/hooks/useAsyncLifecycle";
import { LoadingOverlay } from "@/components/ui/loading";
import { FormAlert } from "@/components/ui/form-alert";
import { check, Cycle, displayDate, panel } from "@/lib/organizations";
import { cn } from "@/lib/utils";

function cycleStatus(
  cycle: Cycle,
  tp: ReturnType<typeof useLocale>["t"]["organizationWorkspaceDetail"]["trainingPanel"],
): {
  label: string;
  variant: BadgeProps["variant"];
} {
  if (cycle.assignment.cancelledAt)
    return { label: tp.statusCancelled, variant: "secondary" };
  if (cycle.completedAt)
    return { label: tp.statusCompleted, variant: "success" };
  if (cycle.dueAt && new Date(cycle.dueAt) < new Date())
    return { label: tp.statusOverdue, variant: "destructive" };
  return { label: tp.statusInProgress, variant: "info" };
}

export function LearnerTraining({
  cycles,
  timezone,
  act,
  browseCourses,
}: {
  cycles: Cycle[];
  timezone: string;
  act: (path: string, body?: unknown) => Promise<void>;
  browseCourses?: () => void;
}) {
  const [selected, setSelected] = useState("");
  const [now] = useState(() => Date.now());
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const { t, intlTag } = useLocale();
  const copy = t.organizationWorkspaceDetail;
  const tp = copy.trainingPanel;
  const [error, setError] = useState("");
  const detailRef = useRef<HTMLElement>(null);

  const lessons = useKeyedBusy();
  const quiz = useSafeMutation(
    async (cycleId: string, selectedAnswers: number[]) =>
      act("/training/" + cycleId + "/attempts", { answers: selectedAnswers }),
  );
  const selectCycle = (id: string) => {
    setSelected(id);
    setError("");
    quiz.reset();
  };

  const current = cycles.find((c) => c.id === selected);

  useEffect(() => {
    if (selected) detailRef.current?.focus();
  }, [selected]);

  const stats: [string, number][] = [
    [
      tp.statActiveCourses,
      cycles.filter((c) => !c.completedAt && !c.assignment.cancelledAt).length,
    ],
    [tp.statCompletedCycles, cycles.filter((c) => c.completedAt).length],
    [
      tp.statDueThisWeek,
      cycles.filter(
        (c) =>
          !c.completedAt &&
          !c.assignment.cancelledAt &&
          c.dueAt &&
          new Date(c.dueAt).getTime() <= now + 7 * 86400000,
      ).length,
    ],
    [tp.statCertificatesEarned, cycles.filter((c) => c.certificate).length],
  ];

  if (!cycles.length) {
    return (
      <div className="space-y-5">
        <FormAlert message={error || null} />
        <EmptyState
          icon={BookOpen}
          title={tp.emptyTitle}
          description={tp.emptyDescription}
          action={
            browseCourses ? (
              <Button onClick={browseCourses}>{tp.browseCatalog}</Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <FormAlert message={error || null} />

      <section aria-labelledby="training-summary" className="space-y-4">
        <div className="space-y-1">
          <h2 id="training-summary" className="text-lg font-semibold">
            {tp.summaryHeading}
          </h2>
          <p className="text-sm text-muted-foreground">
            {tp.summaryDescription}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map(([label, count]) => (
            <div key={label} className="rounded-xl border bg-card p-4">
              <dt className="text-xs font-semibold text-foreground">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {count}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="training-list" className="space-y-3">
        <h2 id="training-list" className="text-lg font-semibold">
          {tp.yourCourses}
        </h2>
        <ul className="grid gap-4 md:grid-cols-2">
          {cycles.map((cycle) => {
            const status = cycleStatus(cycle, tp);
            const lessonTotal = cycle.snapshot.lessons.length;
            const pct = lessonTotal
              ? Math.round((cycle.completedLessons.length / lessonTotal) * 100)
              : 0;
            const isSelected = selected === cycle.id;
            const isOverdue = Boolean(
              !cycle.completedAt &&
                !cycle.assignment.cancelledAt &&
                cycle.dueAt &&
                new Date(cycle.dueAt).getTime() < now,
            );
            return (
              <li key={cycle.id}>
                <button
                  type="button"
                  aria-expanded={isSelected}
                  aria-controls={isSelected ? "training-detail" : undefined}
                  onClick={() => {
                    selectCycle(cycle.id);
                  }}
                  className={cn(
                    panel,
                    "interactive-card block h-full w-full text-left focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isSelected && "border-primary bg-accent/40",
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-semibold">
                      {cycle.snapshot.title}
                    </span>
                    <Badge variant="outline" className="shrink-0">
                      {copy.cycleLabel(cycle.sequence)}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Badge dot variant={status.variant}>{status.label}</Badge>
                    <span>
                      {cycle.mode === "quiz"
                        ? tp.quizOnlyRenewal
                        : tp.lessonsProgress(cycle.completedLessons.length, lessonTotal)}
                    </span>
                  </div>
                  {cycle.mode !== "quiz" && lessonTotal > 0 && (
                    <Progress
                      value={pct}
                      aria-label={tp.courseProgressAria(cycle.snapshot.title)}
                      className="h-1.5"
                    />
                  )}
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium",
                      isOverdue
                        ? "bg-destructive-soft text-destructive"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
                    <span>{tp.dueLabel(displayDate(cycle.dueAt, timezone, intlTag))}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {current && (
        <section
          id="training-detail"
          ref={detailRef}
          tabIndex={-1}
          aria-labelledby="training-detail-title"
          className={panel}
        >
          <div className="space-y-2">
            <h2
              id="training-detail-title"
              className="text-2xl font-semibold tracking-tight"
            >
              {current.snapshot.title}
            </h2>
            {current.snapshot.description && (
              <p className="leading-7 text-muted-foreground">
                {current.snapshot.description}
              </p>
            )}
          </div>

          {current.assignment.cancelledAt ? (
            <p className="text-muted-foreground">
              {tp.assignmentCancelled}
            </p>
          ) : current.completedAt ? (
            <p
              role="status"
              className="flex items-center gap-2 font-medium text-success"
            >
              <CheckCircle2 aria-hidden="true" className="size-5" />
              {tp.completedOn(displayDate(current.completedAt, timezone, intlTag))}{" "}
              {current.certificate ? tp.certificateInTab : ""}
            </p>
          ) : (
            <>
              {current.mode !== "quiz" && (
                <ol className="space-y-3">
                  {current.snapshot.lessons.map((lesson, i) => {
                    const done = current.completedLessons.includes(lesson.id!);
                    return (
                      <li key={lesson.id}>
                        <details
                          className="group rounded-lg border"
                          open={i === 0}
                        >
                          <summary className="interactive-row flex cursor-pointer items-center gap-3 rounded-lg p-4 font-medium focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2">
                            {done ? (
                              <CheckCircle2
                                aria-hidden="true"
                                className="size-5 shrink-0 text-success"
                              />
                            ) : (
                              <Circle
                                aria-hidden="true"
                                className="size-5 shrink-0 text-muted-foreground"
                              />
                            )}
                            <span>
                              {i + 1}. {lesson.title}
                            </span>
                            {done && (
                              <span className="sr-only">{tp.completedSr}</span>
                            )}
                          </summary>
                          <div className="space-y-4 border-t p-4">
                            {lesson.content && (
                              <p className="whitespace-pre-wrap leading-7">
                                {lesson.content}
                              </p>
                            )}
                            {lesson.videoUrl && (
                              <a
                                className="link inline-flex items-center gap-1.5"
                                href={lesson.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {tp.watchLessonVideo}
                                <ExternalLink
                                  aria-hidden="true"
                                  className="size-3.5"
                                />
                                <span className="sr-only">
                                  {tp.opensInNewTab}
                                </span>
                              </a>
                            )}
                            <div>
                              <ButtonLoading
                                loading={lessons.isBusy(lesson.id ?? String(i))}
                                loadingText={t.common.loading.saving}
                                variant={done ? "outline" : "default"}
                                disabled={done}
                                onClick={() =>
                                  void lessons
                                    .runKeyed(lesson.id ?? String(i), () =>
                                      act(
                                        "/training/" + current.id + "/lessons",
                                        { lessonId: lesson.id },
                                      ),
                                    )
                                    .catch((failure) =>
                                      setError(
                                        getLocalizedApiError(failure, t),
                                      ),
                                    )
                                }
                              >
                                {done ? (
                                  <CheckCircle2 aria-hidden="true" />
                                ) : null}
                                {done
                                  ? tp.lessonCompleted
                                  : tp.markLessonComplete}
                              </ButtonLoading>
                            </div>
                          </div>
                        </details>
                      </li>
                    );
                  })}
                </ol>
              )}

              {current.snapshot.quiz && (
                <form
                  className="space-y-5 border-t pt-5"
                  aria-labelledby="quiz-heading"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void quiz
                      .run(current.id, answers[current.id] || [])
                      .catch(() => undefined);
                  }}
                >
                  <div className="space-y-1">
                    <h3 id="quiz-heading" className="text-lg font-semibold">
                      {tp.knowledgeCheck}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {tp.passPercent(current.snapshot.quiz.passPercent)}{" "}
                      {current.snapshot.quiz.maxAttempts
                        ? tp.attemptsUsed(
                            current.attempts.length,
                            current.snapshot.quiz.maxAttempts,
                          )
                        : tp.unlimitedAttempts}
                    </p>
                  </div>
                  {current.snapshot.quiz.questions.map((question, i) => (
                    <fieldset
                      disabled={quiz.pending}
                      key={i}
                      className="space-y-2"
                    >
                      <legend className="mb-2 font-medium">
                        {i + 1}. {question.prompt}
                      </legend>
                      {question.options.map((option, j) => (
                        <label
                          key={j}
                          className="flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm transition-[color,background-color,border-color,box-shadow,scale] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-surface-hover hover:shadow-control-hover motion-safe:active:scale-[0.99] has-[:checked]:border-primary has-[:checked]:bg-accent"
                        >
                          <input
                            className={check}
                            type="radio"
                            name={`${current.id}-${i}`}
                            required
                            checked={answers[current.id]?.[i] === j}
                            onChange={() =>
                              setAnswers((previous) => {
                                const next = [...(previous[current.id] || [])];
                                next[i] = j;
                                return { ...previous, [current.id]: next };
                              })
                            }
                          />
                          {option}
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  {current.mode !== "quiz" &&
                    current.completedLessons.length <
                      current.snapshot.lessons.length && (
                      <p
                        id="quiz-locked"
                        className="text-sm text-muted-foreground"
                      >
                        {tp.completeLessonsFirst}
                      </p>
                    )}
                  <FormAlert
                    message={
                      quiz.error
                        ? getLocalizedApiError(quiz.error, t, {
                            isCriticalNonIdempotent: true,
                          })
                        : null
                    }
                  />
                  <LoadingOverlay
                    open={quiz.pending}
                    blocking
                    scope="fullscreen"
                    label={t.common.loading.submitting}
                  />
                  <ButtonLoading
                    loading={quiz.pending}
                    loadingText={t.common.loading.submitting}
                    aria-describedby={
                      current.mode !== "quiz" &&
                      current.completedLessons.length <
                        current.snapshot.lessons.length
                        ? "quiz-locked"
                        : undefined
                    }
                    disabled={
                      (current.mode !== "quiz" &&
                        current.completedLessons.length <
                          current.snapshot.lessons.length) ||
                      (!!current.snapshot.quiz.maxAttempts &&
                        current.attempts.length >=
                          current.snapshot.quiz.maxAttempts)
                    }
                  >
                    {tp.submitQuiz}
                  </ButtonLoading>
                </form>
              )}
            </>
          )}

          {current.attempts.length > 0 && (
            <div className="space-y-2 border-t pt-4">
              <h3 className="font-semibold">{tp.attemptHistory}</h3>
              <ul className="space-y-1.5">
                {current.attempts.map((attempt, i) => (
                  <li
                    key={attempt.id}
                    className="flex items-center gap-2 text-sm"
                  >
                    <span className="text-muted-foreground">
                      {tp.attemptNumber(current.attempts.length - i)}
                    </span>
                    <span className="tabular-nums">
                      {Math.round(attempt.score)}%
                    </span>
                    <Badge dot variant={attempt.passed ? "success" : "warning"}>
                      {attempt.passed ? tp.quizPassed : tp.quizNotPassed}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
