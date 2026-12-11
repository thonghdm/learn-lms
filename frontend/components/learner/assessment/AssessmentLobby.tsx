"use client";

import { ButtonLoading } from "@/components/ui/loading";
import Link from "next/link";
import {
  ArrowLeft,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Eye,
  History,
  Lock,
  Play,
  RotateCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type { LearnerAssessmentDetail } from "@/types/learner-dashboard";
import { computeEffectiveDeadlineMs, formatClock } from "./draft-storage";
import type { ExamDraft } from "./types";

interface AttemptHistoryListProps {
  attempts: LearnerAssessmentDetail["attempts"];
  activeAttemptId?: string | null;
  loadingAttemptId?: string | null;
  onReviewAttempt: (attemptId: string) => void;
}

export function AttemptHistoryList({
  attempts,
  activeAttemptId,
  loadingAttemptId,
  onReviewAttempt,
}: AttemptHistoryListProps) {
  const { t, intlTag } = useLocale();
  const a = t.learningCenter.assessments;
  const ex = a.exam;

  if (attempts.length === 0) return null;

  return (
    <Card className="rounded-2xl">
      <CardContent className="space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <History aria-hidden="true" className="size-4 text-primary" />
            <h2>{a.previousAttempts}</h2>
          </div>
          <Badge variant="secondary" className="tabular-nums">
            {attempts.length}
          </Badge>
        </div>

        <div className="divide-y rounded-xl border">
          {attempts.map((attempt, idx) => {
            const attemptNum = attempts.length - idx;
            const isActive = activeAttemptId === attempt.id;
            const isLoading = loadingAttemptId === attempt.id;

            return (
              <div
                key={attempt.id}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors",
                  isActive && "bg-accent/45",
                )}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-bold tabular-nums text-muted-foreground">
                    #{attemptNum}
                  </span>
                  <Badge variant={attempt.passed ? "success" : "destructive"}>
                    {attempt.passed ? a.passed : a.failed}
                  </Badge>
                  <span className="font-semibold tabular-nums text-foreground">
                    {ex.scorePoints(attempt.score, attempt.maxScore)} ({attempt.percent}%)
                  </span>
                  {attempt.revealAnswers !== undefined ? (
                    <Badge variant="outline" className="text-[10px]">
                      {attempt.revealAnswers
                        ? ex.answersRevealedBadge
                        : ex.answersHiddenBadge}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-muted-foreground">
                    {new Intl.DateTimeFormat(intlTag, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(attempt.submittedAt))}
                  </span>
                  <ButtonLoading
                    type="button"
                    size="sm"
                    variant={isActive ? "secondary" : "outline"}
                    loading={isLoading}
                    preserveWidth
                    disabled={Boolean(loadingAttemptId)}
                    onClick={() => onReviewAttempt(attempt.id)}
                    className="h-7 gap-1.5 rounded-lg px-2.5 text-xs"
                  >
                    <Eye aria-hidden="true" className="size-3.5" />
                    {ex.reviewAttempt}
                  </ButtonLoading>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

interface AssessmentLobbyProps {
  detail: LearnerAssessmentDetail;
  existingDraft: ExamDraft | null;
  referenceNowMs: number;
  loadingAttemptId: string | null;
  submittingExpiredDraft: boolean;
  starting: boolean;
  onStartExam: () => void;
  onResumeDraft: () => void;
  onSubmitExpiredDraft: () => void;
  onDiscardDraft: () => void;
  onReviewAttempt: (attemptId: string) => void;
}

export function AssessmentLobby({
  detail,
  existingDraft,
  referenceNowMs,
  loadingAttemptId,
  submittingExpiredDraft,
  starting,
  onStartExam,
  onResumeDraft,
  onSubmitExpiredDraft,
  onDiscardDraft,
  onReviewAttempt,
}: AssessmentLobbyProps) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;
  const ex = a.exam;

  const alreadyPassed = detail.attempts.some((att) => att.passed);
  const passPct =
    detail.totalPoints > 0
      ? Math.min(100, Math.round((detail.passScore / detail.totalPoints) * 1000) / 10)
      : 100;

  const lockedMessage =
    detail.lockedReason === "SCHEDULED"
      ? a.lockedScheduled
      : detail.lockedReason === "OVERDUE"
        ? a.lockedOverdue
        : detail.lockedReason === "NO_RETAKE"
          ? a.noRetake
          : null;

  const draftAnsweredCount = existingDraft
    ? detail.questions.filter(
        (q) => (existingDraft.answers[q.id]?.length ?? 0) > 0,
      ).length
    : 0;

  const draftDeadline = detail.session
    ? { deadlineMs: Date.parse(detail.session.expiresAt) }
    : existingDraft
      ? computeEffectiveDeadlineMs(
        existingDraft.startedAt,
        detail.timeLimitMinutes,
        detail.dueAt,
        alreadyPassed,
      )
      : { deadlineMs: null };

  const draftRemainingSec =
    draftDeadline.deadlineMs !== null
      ? Math.max(0, Math.floor((draftDeadline.deadlineMs - referenceNowMs) / 1000))
      : null;
  const isDraftExpired =
    Boolean(existingDraft) &&
    draftRemainingSec !== null &&
    draftRemainingSec <= 0;

  const revealRuleText =
    detail.answerRevealRule === "ALWAYS"
      ? ex.ruleRevealAlways
      : detail.answerRevealRule === "AFTER_PASS"
        ? ex.ruleRevealAfterPass
        : detail.answerRevealRule === "AFTER_PERFECT"
          ? ex.ruleRevealAfterPerfect
          : ex.ruleRevealNever;

  const formattedDueAt = detail.dueAt
    ? new Intl.DateTimeFormat(intlTag, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(detail.dueAt))
    : null;

  const placementLabel =
    detail.linkedCourse?.placement === "SESSION"
      ? detail.linkedCourse.sessionTitle
        ? t.offlineCourseAdmin.sessionLabel(detail.linkedCourse.sessionTitle)
        : t.assessments.placements.SESSION
      : detail.linkedCourse?.placement === "PRE_COURSE"
      ? a.placementPreCourse
      : detail.linkedCourse?.placement === "CHAPTER"
        ? a.placementChapter
        : detail.linkedCourse?.placement === "POST_COURSE"
          ? a.placementPostCourse
          : null;

  return (
    <div className="container-page max-w-4xl space-y-6 py-7 sm:py-8">
      {/* Top Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard/assessments"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {ex.backToList}
        </Link>

        {detail.linkedCourse ? (
          <Link
            href={`/courses/${detail.linkedCourse.courseId}`}
            className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <BookOpen aria-hidden="true" className="size-3.5 text-primary" />
            <span>{detail.linkedCourse.courseTitle}</span>
          </Link>
        ) : null}
      </div>

      {/* Main Briefing Card */}
      <Card className="overflow-hidden rounded-2xl">
        <CardContent className="space-y-6 p-5 sm:p-7">
          {/* Title & Badges */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex size-9 items-center justify-center rounded-xl bg-accent text-primary">
                <ClipboardCheck aria-hidden="true" className="size-5" />
              </span>
              {placementLabel ? (
                <Badge variant="info">{placementLabel}</Badge>
              ) : null}
              {detail.linkedCourse?.requiredForCompletion ? (
                <Badge variant="outline">{ex.requiredForCourse}</Badge>
              ) : null}
              {alreadyPassed ? (
                <Badge variant="success">
                  <CheckCircle2 aria-hidden="true" className="mr-1 size-3" />
                  {a.passed}
                </Badge>
              ) : null}
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {detail.title}
            </h1>

            {detail.description ? (
              <p className="max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
                {detail.description}
              </p>
            ) : null}
          </div>

          {/* 4 Specification Tiles */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border bg-muted/25 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {a.questionsCount(detail.questionCount)}
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                {ex.totalPointsStat(detail.totalPoints)}
              </p>
            </div>

            <div className="rounded-xl border bg-muted/25 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {a.timeRemaining}
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                {detail.timeLimitMinutes
                  ? a.timeLimit(detail.timeLimitMinutes)
                  : ex.unlimitedTime}
              </p>
            </div>

            <div className="rounded-xl border bg-muted/25 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {detail.graded ? a.passScore(detail.passScore, detail.totalPoints) : ex.ungradedBadge}
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                {detail.graded ? `${passPct}%` : ex.ungradedDesc}
              </p>
            </div>

            <div className="rounded-xl border bg-muted/25 p-3.5">
              <p className="text-xs font-medium text-muted-foreground">
                {a.attemptsCount(detail.attempts.length)}
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                {detail.allowRetake
                  ? ex.unlimitedRetakes
                  : detail.remainingAttempts !== undefined &&
                      detail.remainingAttempts !== null
                    ? ex.attemptsLeft(
                        detail.remainingAttempts,
                        detail.maxAttempts ?? 1,
                      )
                    : ex.singleAttemptOnly}
              </p>
            </div>
          </div>

          {/* Rules Checklist derived directly from Assessment config */}
          <div className="space-y-2.5 rounded-xl border bg-muted/20 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldCheck aria-hidden="true" className="size-4 text-primary" />
              <h2>{ex.rulesHeading}</h2>
            </div>
            <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
              <li className="flex items-start gap-2.5">
                <Clock3
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>
                  {detail.timeLimitMinutes
                    ? ex.ruleTimeLimit(detail.timeLimitMinutes)
                    : ex.ruleNoTimeLimit}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Award
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>
                  {detail.graded
                    ? ex.ruleGraded(detail.passScore, detail.totalPoints, passPct)
                    : ex.ruleUngraded}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Eye
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>{revealRuleText}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <RotateCcw
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <span>
                  {detail.allowRetake
                    ? ex.ruleRetakeUnlimited
                    : (detail.maxAttempts ?? 1) > 1
                      ? ex.ruleRetakeLimited(
                          detail.remainingAttempts ?? 0,
                          detail.maxAttempts ?? 1,
                        )
                      : ex.ruleRetakeNone}
                </span>
              </li>
              {formattedDueAt ? (
                <li className="flex items-start gap-2.5">
                  <CalendarClock
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-warning"
                  />
                  <span className="font-medium text-foreground/90">
                    {ex.ruleDueAt(formattedDueAt)}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>

          {/* Resume Draft Banner OR Start CTA OR Locked State */}
          {lockedMessage ? (
            <div className="flex flex-col items-center gap-2.5 rounded-xl border bg-muted/35 px-5 py-7 text-center">
              <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Lock aria-hidden="true" className="size-5" />
              </span>
              <p className="text-sm font-semibold text-foreground">
                {lockedMessage}
              </p>
              {detail.lockedReason === "SCHEDULED" && detail.availableFrom ? (
                <p className="text-xs text-muted-foreground">
                  {a.available}:{" "}
                  {new Intl.DateTimeFormat(intlTag, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(detail.availableFrom))}
                </p>
              ) : null}
            </div>
          ) : detail.questionCount === 0 ? (
            <div className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              {a.noQuestions}
            </div>
          ) : existingDraft ? (
            <div
              className={cn(
                "space-y-3 rounded-xl border p-4 sm:p-5",
                isDraftExpired
                  ? "border-destructive/40 bg-destructive-soft/30"
                  : "border-primary/35 bg-accent/45",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-foreground">
                    {isDraftExpired
                      ? ex.resumeExpiredTitle
                      : ex.resumeBannerTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {isDraftExpired
                      ? detail.session ? ex.timedSessionExpired : ex.resumeExpiredDesc
                      : ex.resumeBannerDesc(
                          draftAnsweredCount,
                          detail.questions.length,
                        )}
                  </p>
                </div>
                {!isDraftExpired && draftRemainingSec !== null ? (
                  <Badge variant="info" className="tabular-nums">
                    {a.timeRemaining}: {formatClock(draftRemainingSec)}
                  </Badge>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {isDraftExpired ? !detail.session && (
                  <ButtonLoading
                    type="button"
                    loading={submittingExpiredDraft}
                    preserveWidth
                    onClick={onSubmitExpiredDraft}
                    className="rounded-xl"
                  >
                    {ex.submitExpiredDraft}
                  </ButtonLoading>
                ) : (
                  <Button
                    type="button"
                    onClick={onResumeDraft}
                    className="rounded-xl"
                  >
                    <Play aria-hidden="true" className="size-4" />
                    {ex.resumeExam}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingExpiredDraft}
                  onClick={onDiscardDraft}
                  className="rounded-xl"
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  {ex.discardDraft}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs font-medium text-muted-foreground">
                {ex.attemptNumber(detail.attempts.length + 1)}
              </span>
              <ButtonLoading
                type="button"
                size="lg"
                loading={starting} preserveWidth onClick={onStartExam}
                className="w-full rounded-xl font-semibold sm:w-auto sm:px-7"
              >
                <Play aria-hidden="true" className="size-4" />
                {ex.startExam}
              </ButtonLoading>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Previous Attempts History */}
      <AttemptHistoryList
        attempts={detail.attempts}
        loadingAttemptId={loadingAttemptId}
        onReviewAttempt={onReviewAttempt}
      />
    </div>
  );
}
