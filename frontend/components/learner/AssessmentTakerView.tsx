'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  History,
  Lock,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { fetchLearnerAssessmentDetail, submitLearnerAssessment } from '@/lib/api';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentSubmitResult,
} from '@/types/learner-dashboard';
import { LearningCenterShell } from './LearningCenterShell';

interface AssessmentTakerViewProps {
  assessmentId: string;
}

function formatTimer(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function AssessmentTakerView({ assessmentId }: AssessmentTakerViewProps) {
  const router = useRouter();
  const { status: sessionStatus } = useSession();
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;

  const [detail, setDetail] = useState<LearnerAssessmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<LearnerAssessmentSubmitResult | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  const answersRef = useRef(answers);
  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') router.replace('/auth/signin');
  }, [router, sessionStatus]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await fetchLearnerAssessmentDetail(assessmentId);
      setDetail(data);
      setRemainingSeconds(
        data.canTake && data.timeLimitMinutes ? data.timeLimitMinutes * 60 : null,
      );
      autoSubmittedRef.current = false;
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [assessmentId]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  const handleSubmit = useCallback(async () => {
    if (!detail || submitting || result) return;
    setSubmitting(true);
    try {
      const res = await submitLearnerAssessment(detail.id, answersRef.current);
      setResult(res);
      setRemainingSeconds(null);
      const refreshed = await fetchLearnerAssessmentDetail(detail.id).catch(() => null);
      if (refreshed) setDetail(refreshed);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      toast.error(d.common.loadError);
    } finally {
      setSubmitting(false);
    }
  }, [d.common.loadError, detail, result, submitting]);

  // Live countdown timer when timeLimitMinutes is configured
  useEffect(() => {
    if (remainingSeconds === null || result || submitting) return;
    if (remainingSeconds <= 0) {
      if (!autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void handleSubmit();
      }
      return;
    }
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [handleSubmit, remainingSeconds, result, submitting]);

  const handleSelectOption = (
    questionId: string,
    optionIndex: number,
    isMultiple: boolean,
  ) => {
    if (result || submitting) return;
    setAnswers((prev) => {
      const current = prev[questionId] ?? [];
      if (!isMultiple) {
        return { ...prev, [questionId]: [optionIndex] };
      }
      const exists = current.includes(optionIndex);
      const next = exists
        ? current.filter((idx) => idx !== optionIndex)
        : [...current, optionIndex].sort((x, y) => x - y);
      return { ...prev, [questionId]: next };
    });
  };

  const handleRetake = () => {
    setAnswers({});
    setResult(null);
    autoSubmittedRef.current = false;
    if (detail?.timeLimitMinutes) {
      setRemainingSeconds(detail.timeLimitMinutes * 60);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const answeredCount = useMemo(() => {
    if (!detail) return 0;
    return detail.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length;
  }, [answers, detail]);

  const resultMap = useMemo(() => {
    if (!result) return null;
    return new Map(result.results.map((r) => [r.questionId, r]));
  }, [result]);

  if (sessionStatus === 'loading' || (loading && !detail)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-6 w-32' />
            <Skeleton className='mt-3 h-28 rounded-2xl' />
            <Skeleton className='mt-4 h-72 rounded-2xl' />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error || !detail) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState
            title={a.title}
            message={d.common.loadError}
            onRetry={load}
            retryLabel={d.common.retry}
          />
        </main>
      </LearningCenterShell>
    );
  }

  const lockedMessage =
    detail.lockedReason === 'SCHEDULED'
      ? a.lockedScheduled
      : detail.lockedReason === 'OVERDUE'
        ? a.lockedOverdue
        : detail.lockedReason === 'NO_RETAKE'
          ? a.noRetake
          : null;

  return (
    <LearningCenterShell unreadNotifications={0}>
      <main id='main-content' className='flex-1'>
        <div className='container-page max-w-4xl space-y-6 py-7 sm:py-8'>
          {/* Upward Back Link */}
          <div>
            <Link
              href='/dashboard/assessments'
              className='inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground'
            >
              <ArrowLeft aria-hidden='true' className='size-4' />
              {d.common.back}
            </Link>
          </div>

          {/* Assessment Header Card */}
          <Card className='rounded-2xl'>
            <CardContent className='space-y-3 p-5 sm:p-6'>
              <div className='flex flex-wrap items-start justify-between gap-3'>
                <div className='min-w-0 space-y-1.5'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <span className='flex size-8 items-center justify-center rounded-lg bg-accent text-primary'>
                      <ClipboardCheck aria-hidden='true' className='size-4' />
                    </span>
                    <h1 className='text-xl font-bold tracking-tight text-foreground sm:text-2xl'>
                      {detail.title}
                    </h1>
                  </div>
                  {detail.description ? (
                    <p className='text-sm text-muted-foreground'>{detail.description}</p>
                  ) : null}
                </div>
              </div>

              <div className='flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground'>
                <span>{a.questionsCount(detail.questionCount)}</span>
                {detail.timeLimitMinutes ? (
                  <span>· {a.timeLimit(detail.timeLimitMinutes)}</span>
                ) : null}
                {detail.graded ? <span>· {a.passScore(detail.passScore)}</span> : null}
                {!detail.allowRetake ? (
                  detail.remainingAttempts && detail.remainingAttempts > 0 ? (
                    <Badge variant='info'>
                      {a.remainingAttemptsBadge(detail.remainingAttempts)}
                    </Badge>
                  ) : (
                    <Badge variant='outline'>{a.noRetake}</Badge>
                  )
                ) : null}
                {detail.dueAt ? (
                  <span className='inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-medium text-foreground/80'>
                    <CalendarClock aria-hidden='true' className='size-3.5' />
                    {a.due}:{' '}
                    {new Intl.DateTimeFormat(intlTag, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(detail.dueAt))}
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Submitted Result Summary */}
          {result ? (
            <Card
              className={cn(
                'rounded-2xl border-2',
                result.passed
                  ? 'border-success/40 bg-success-soft/25'
                  : 'border-destructive/40 bg-destructive-soft/25',
              )}
            >
              <CardContent className='flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6'>
                <div className='flex items-start gap-3'>
                  {result.passed ? (
                    <CheckCircle2
                      aria-hidden='true'
                      className='mt-0.5 size-7 shrink-0 text-success'
                    />
                  ) : (
                    <XCircle
                      aria-hidden='true'
                      className='mt-0.5 size-7 shrink-0 text-destructive'
                    />
                  )}
                  <div className='space-y-1'>
                    <div className='flex flex-wrap items-center gap-2'>
                      <Badge variant={result.passed ? 'success' : 'destructive'}>
                        {result.passed ? a.passed : a.failed}
                      </Badge>
                      <span className='text-lg font-bold tabular-nums text-foreground'>
                        {result.percent}% ({result.score}/{result.maxScore})
                      </span>
                    </div>
                    {result.graded ? (
                      <p className='text-xs text-muted-foreground'>
                        {a.passScore(result.passScore)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className='flex flex-wrap items-center gap-2'>
                  {(result.canRetake ?? result.allowRetake) ? (
                    <Button type='button' variant='default' size='sm' onClick={handleRetake}>
                      <RotateCcw aria-hidden='true' className='size-4' />
                      {a.retakeTest}
                    </Button>
                  ) : null}
                  <Button asChild type='button' variant='outline' size='sm'>
                    <Link href='/dashboard/assessments'>{d.common.back}</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Locked Banner */}
          {!result && lockedMessage ? (
            <Card className='rounded-2xl bg-muted/30'>
              <CardContent className='flex flex-col items-center gap-3 py-10 text-center'>
                <span className='flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground'>
                  <Lock aria-hidden='true' className='size-5' />
                </span>
                <p className='text-sm font-semibold text-foreground'>{lockedMessage}</p>
                {detail.lockedReason === 'SCHEDULED' && detail.availableFrom ? (
                  <p className='text-xs text-muted-foreground'>
                    {a.available}:{' '}
                    {new Intl.DateTimeFormat(intlTag, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(detail.availableFrom))}
                  </p>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {/* Sticky Progress & Timer Bar while taking */}
          {!result && detail.canTake && detail.questions.length > 0 ? (
            <div className='sticky top-16 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur'>
              <div className='flex flex-wrap items-center gap-3 text-sm'>
                <span className='font-medium tabular-nums text-foreground'>
                  {a.answeredProgress(answeredCount, detail.questions.length)}
                </span>
                {remainingSeconds !== null ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums',
                      remainingSeconds <= 60
                        ? 'bg-destructive-soft text-destructive'
                        : 'bg-accent text-primary',
                    )}
                  >
                    <Clock3 aria-hidden='true' className='size-3.5' />
                    {a.timeRemaining}: {formatTimer(remainingSeconds)}
                  </span>
                ) : null}
              </div>

              <Button
                type='button'
                size='sm'
                disabled={submitting}
                onClick={() => void handleSubmit()}
              >
                <Send aria-hidden='true' className='size-3.5' />
                {submitting ? a.submittingTest : a.submitTest}
              </Button>
            </div>
          ) : null}

          {/* Questions List */}
          {(detail.canTake || result) && (
            detail.questions.length === 0 ? (
              <Card className='rounded-2xl'>
                <CardContent className='py-12 text-center text-sm text-muted-foreground'>
                  {a.noQuestions}
                </CardContent>
              </Card>
            ) : (
              <div className='space-y-4'>
                {detail.questions.map((question, qIndex) => {
                  const isMultiple = question.type === 'MULTIPLE_CHOICE';
                  const selected = answers[question.id] ?? [];
                  const qResult = resultMap?.get(question.id);

                  return (
                    <Card key={question.id} className='rounded-2xl'>
                      <CardContent className='space-y-4 p-5'>
                        <div className='flex flex-wrap items-start justify-between gap-2'>
                          <div className='space-y-1'>
                            <div className='flex flex-wrap items-center gap-2'>
                              <span className='inline-flex size-6 items-center justify-center rounded-md bg-accent text-xs font-bold text-primary tabular-nums'>
                                {qIndex + 1}
                              </span>
                              <span className='text-xs font-medium text-muted-foreground'>
                                {isMultiple ? a.selectMultiple : a.selectOne}
                              </span>
                              <span className='text-xs text-muted-foreground'>
                                · {a.pointsLabel(question.points)}
                              </span>
                            </div>
                            <h2 className='text-sm font-semibold leading-relaxed text-foreground sm:text-base'>
                              {question.prompt}
                            </h2>
                          </div>

                          {qResult ? (
                            <Badge variant={qResult.correct ? 'success' : 'destructive'}>
                              {qResult.correct ? a.correctAnswer : a.incorrectAnswer}
                            </Badge>
                          ) : null}
                        </div>

                        <div
                          className='space-y-2'
                          role={isMultiple ? 'group' : 'radiogroup'}
                          aria-label={question.prompt}
                        >
                          {question.options.map((optionText, optIdx) => {
                            const isSelected = selected.includes(optIdx);
                            const isRevealedCorrect = Boolean(
                              result?.revealAnswers &&
                                qResult?.correctIndices?.includes(optIdx),
                            );
                            const isWrongSelected = Boolean(
                              result && isSelected && qResult && !qResult.correct && !isRevealedCorrect,
                            );

                            return (
                              <button
                                key={optIdx}
                                type='button'
                                role={isMultiple ? 'checkbox' : 'radio'}
                                aria-checked={isSelected}
                                disabled={Boolean(result) || submitting}
                                onClick={() => handleSelectOption(question.id, optIdx, isMultiple)}
                                className={cn(
                                  'flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all',
                                  !result &&
                                    (isSelected
                                      ? 'border-primary bg-accent/60 font-medium text-foreground ring-1 ring-primary/30'
                                      : 'border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/40'),
                                  result &&
                                    isRevealedCorrect &&
                                    'border-success bg-success-soft/40 font-medium text-foreground',
                                  result &&
                                    isWrongSelected &&
                                    'border-destructive bg-destructive-soft/40 text-foreground',
                                  result &&
                                    !isRevealedCorrect &&
                                    !isWrongSelected &&
                                    (isSelected
                                      ? 'border-primary/50 bg-accent/40 text-foreground'
                                      : 'border-border/70 bg-card/60 text-muted-foreground'),
                                )}
                              >
                                <span
                                  className={cn(
                                    'flex size-5 shrink-0 items-center justify-center border text-xs transition-colors',
                                    isMultiple ? 'rounded-md' : 'rounded-full',
                                    isSelected
                                      ? 'border-primary bg-primary text-primary-foreground'
                                      : 'border-muted-foreground/40 bg-background',
                                  )}
                                >
                                  {isSelected ? (
                                    <Check aria-hidden='true' className='size-3.5' />
                                  ) : null}
                                </span>
                                <span className='min-w-0 flex-1 leading-snug'>{optionText}</span>
                              </button>
                            );
                          })}
                        </div>

                        {result?.revealAnswers && qResult?.explanation ? (
                          <div className='rounded-xl border border-primary/20 bg-accent/40 px-3.5 py-2.5 text-xs text-foreground'>
                            <span className='font-semibold text-primary'>
                              {a.explanationLabel}:{' '}
                            </span>
                            <span>{qResult.explanation}</span>
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}

                {!result && detail.canTake ? (
                  <div className='flex justify-end pt-2'>
                    <Button
                      type='button'
                      disabled={submitting}
                      onClick={() => void handleSubmit()}
                    >
                      <Send aria-hidden='true' className='size-4' />
                      {submitting ? a.submittingTest : a.submitTest}
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          )}

          {/* Previous Attempts History */}
          {detail.attempts.length > 0 ? (
            <Card className='rounded-2xl'>
              <CardContent className='space-y-3 p-5'>
                <div className='flex items-center gap-2 text-sm font-semibold text-foreground'>
                  <History aria-hidden='true' className='size-4 text-primary' />
                  <h2>{a.previousAttempts}</h2>
                </div>
                <div className='divide-y rounded-xl border'>
                  {detail.attempts.map((attempt, idx) => (
                    <div
                      key={attempt.id}
                      className='flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs'
                    >
                      <div className='flex items-center gap-2'>
                        <span className='font-medium tabular-nums text-muted-foreground'>
                          #{detail.attempts.length - idx}
                        </span>
                        <Badge variant={attempt.passed ? 'success' : 'destructive'}>
                          {attempt.passed ? a.passed : a.failed}
                        </Badge>
                        <span className='font-semibold tabular-nums text-foreground'>
                          {attempt.percent}% ({attempt.score}/{attempt.maxScore})
                        </span>
                      </div>
                      <span className='text-muted-foreground'>
                        {new Intl.DateTimeFormat(intlTag, {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        }).format(new Date(attempt.submittedAt))}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </main>
    </LearningCenterShell>
  );
}
