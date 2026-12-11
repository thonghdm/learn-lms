"use client";

import { ButtonLoading } from "@/components/ui/loading";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  EyeOff,
  LayoutGrid,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentSubmitResult,
} from "@/types/learner-dashboard";
import { AttemptHistoryList } from "./AssessmentLobby";
import { formatClock } from "./draft-storage";
import { ExamNavigator } from "./ExamNavigator";
import { ExamQuestionCard } from "./ExamQuestionCard";
import type { ExamPageSize, ReviewFilter } from "./types";

interface AssessmentResultViewProps {
  detail: LearnerAssessmentDetail;
  result: LearnerAssessmentSubmitResult;
  elapsedSeconds: number | null;
  loadingAttemptId: string | null;
  starting: boolean;
  onRetake: () => void;
  onBackToOverview: () => void;
  onReviewAttempt: (attemptId: string) => void;
}

export function AssessmentResultView({
  detail,
  result,
  elapsedSeconds,
  loadingAttemptId,
  starting,
  onRetake,
  onBackToOverview,
  onReviewAttempt,
}: AssessmentResultViewProps) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;
  const ex = a.exam;

  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("ALL");
  const [pageSize, setPageSize] = useState<ExamPageSize>(5);
  const [page, setPage] = useState(1);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);

  const resultMap = useMemo(
    () => new Map(result.results.map((r) => [r.questionId, r])),
    [result],
  );

  const stats = useMemo(() => {
    let answered = 0;
    let correct = 0;
    let incorrect = 0;
    let unanswered = 0;
    for (const q of detail.questions) {
      const r = resultMap.get(q.id);
      if ((r?.selectedIndices.length ?? 0) > 0) answered++;
      else unanswered++;
      if (result.revealAnswers && r?.correct === true) correct++;
      if (result.revealAnswers && r?.correct === false) incorrect++;
    }
    return { answered, correct, incorrect, unanswered };
  }, [detail.questions, result.revealAnswers, resultMap]);

  const filteredQuestions = useMemo(() => {
    return detail.questions
      .map((q, idx) => ({ question: q, number: idx + 1 }))
      .filter(({ question }) => {
        const item = resultMap.get(question.id);
        if (reviewFilter === "ALL") return true;
        if (reviewFilter === "UNANSWERED") {
          return (item?.selectedIndices.length ?? 0) === 0;
        }
        if (!result.revealAnswers) return true;
        if (reviewFilter === "CORRECT") return item?.correct === true;
        if (reviewFilter === "INCORRECT") return item?.correct === false;
        return true;
      });
  }, [detail.questions, result.revealAnswers, resultMap, reviewFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredQuestions.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );
  const visibleQuestionIds = useMemo(
    () => new Set(pageItems.map((item) => item.question.id)),
    [pageItems],
  );

  const passMarkerPct =
    result.maxScore > 0
      ? Math.min(100, Math.max(0, (result.passScore / result.maxScore) * 100))
      : 100;
  const scorePct =
    result.maxScore > 0
      ? Math.min(100, Math.max(0, (result.score / result.maxScore) * 100))
      : 100;

  const activeRule = result.answerRevealRule ?? detail.answerRevealRule;
  const hiddenPolicyReason =
    activeRule === "AFTER_PASS"
      ? ex.hiddenAnswersAfterPass
      : activeRule === "AFTER_PERFECT"
        ? ex.hiddenAnswersAfterPerfect
        : ex.hiddenAnswersNever;

  const activeAttemptIndex = detail.attempts.findIndex(
    (att) => att.id === result.attemptId,
  );
  const activeAttemptNumber =
    activeAttemptIndex >= 0
      ? detail.attempts.length - activeAttemptIndex
      : null;

  const handleJumpToQuestion = (questionIndex: number) => {
    setReviewFilter("ALL");
    const nextPage = Math.floor(questionIndex / pageSize) + 1;
    setPage(nextPage);
    setMobilePaletteOpen(false);
    const targetQ = detail.questions[questionIndex];
    if (targetQ) {
      window.setTimeout(() => {
        document
          .getElementById(`exam-q-${targetQ.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    }
  };

  return (
    <div className="container-page max-w-6xl space-y-6 py-7 sm:py-8">
      {/* Top Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToOverview}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {ex.backToOverview}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {detail.linkedCourse ? (
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link href={`/courses/${detail.linkedCourse.courseId}`}>
                <BookOpen aria-hidden="true" className="size-3.5" />
                {ex.backToCourse}
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm" className="rounded-lg">
            <Link href="/dashboard/assessments">{ex.backToList}</Link>
          </Button>
        </div>
      </div>

      {/* Hero Score Card */}
      <Card
        className={cn(
          "rounded-2xl border-2",
          !result.graded
            ? "border-primary/35 bg-accent/25"
            : result.passed
              ? "border-success/45 bg-success-soft/25"
              : "border-destructive/45 bg-destructive-soft/25",
        )}
      >
        <CardContent className="space-y-5 p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              {result.passed ? (
                <CheckCircle2
                  aria-hidden="true"
                  className="mt-0.5 size-8 shrink-0 text-success"
                />
              ) : (
                <XCircle
                  aria-hidden="true"
                  className="mt-0.5 size-8 shrink-0 text-destructive"
                />
              )}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      !result.graded
                        ? "info"
                        : result.passed
                          ? "success"
                          : "destructive"
                    }
                  >
                    {!result.graded
                      ? ex.ungradedBadge
                      : result.passed
                        ? a.passed
                        : a.failed}
                  </Badge>
                  {activeAttemptNumber !== null ? (
                    <Badge variant="outline">
                      {ex.viewingAttemptBadge(activeAttemptNumber)}
                    </Badge>
                  ) : null}
                </div>

                <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {!result.graded
                    ? ex.resultUngradedTitle
                    : result.passed
                      ? ex.resultPassedTitle
                      : ex.resultFailedTitle}
                </h1>

                <p className="text-sm text-muted-foreground">{detail.title}</p>
              </div>
            </div>

            {/* Primary Score Display */}
            <div className="rounded-xl border bg-card px-5 py-3 text-left sm:text-right">
              <p className="text-2xl font-extrabold tabular-nums text-foreground sm:text-3xl">
                {result.percent}%
              </p>
              <p className="text-xs font-semibold tabular-nums text-muted-foreground">
                {ex.scorePoints(result.score, result.maxScore)}
              </p>
            </div>
          </div>

          {/* Visual Score Bar with Pass Threshold Marker */}
          {result.graded ? (
            <div className="space-y-2">
              <div className="relative h-3 w-full overflow-visible rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    result.passed ? "bg-success" : "bg-destructive",
                  )}
                  style={{ width: `${scorePct}%` }}
                />
                <div
                  aria-hidden="true"
                  className="absolute -top-1 -bottom-1 w-0.5 bg-foreground"
                  style={{ left: `${passMarkerPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {ex.passThresholdLabel(result.passScore, result.maxScore)}
                </span>
                <span className="tabular-nums">
                  {new Intl.DateTimeFormat(intlTag, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(result.submittedAt))}
                </span>
              </div>
            </div>
          ) : null}

          {/* Stat Pills + Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border/60 pt-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {result.revealAnswers ? (
                <>
                  <Badge variant="success">
                    {ex.statCorrect}: {stats.correct}
                  </Badge>
                  <Badge variant="destructive">
                    {ex.statIncorrect}: {stats.incorrect}
                  </Badge>
                  <Badge variant="outline">
                    {ex.statUnanswered}: {stats.unanswered}
                  </Badge>
                </>
              ) : (
                <>
                  <Badge variant="secondary">
                    {ex.statAnswered}: {stats.answered}/{detail.questions.length}
                  </Badge>
                  <Badge variant="outline">
                    {ex.statUnanswered}: {stats.unanswered}
                  </Badge>
                </>
              )}
              {elapsedSeconds !== null ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-card px-2.5 py-1 font-medium text-muted-foreground tabular-nums">
                  <Clock3 aria-hidden="true" className="size-3.5" />
                  {ex.timeSpentLabel}: {formatClock(elapsedSeconds)}
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(result.canRetake ?? result.allowRetake) ? (
                <ButtonLoading type="button" size="sm" loading={starting} preserveWidth onClick={onRetake}>
                  <RotateCcw aria-hidden="true" className="size-4" />
                  {a.retakeTest}
                </ButtonLoading>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onBackToOverview}
              >
                {ex.backToOverview}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Answer Reveal Policy Notice when hidden */}
      {!result.revealAnswers ? (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/35 bg-warning-soft/45 px-4 py-3.5 text-xs leading-relaxed text-foreground sm:text-sm">
          <EyeOff
            aria-hidden="true"
            className="mt-0.5 size-4 shrink-0 text-warning"
          />
          <div className="space-y-0.5">
            <p className="font-semibold text-foreground">
              {ex.hiddenAnswersTitle}
            </p>
            <p className="text-muted-foreground">{hiddenPolicyReason}</p>
          </div>
        </div>
      ) : null}

      {/* Review Questions + Navigator */}
      {detail.questions.length > 0 ? (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_310px]">
          <div className="space-y-4">
            {/* Toolbar: Title + Page Size */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-bold text-foreground">
                  {result.revealAnswers
                    ? ex.reviewQuestionsTitle
                    : ex.submissionOnlyHeading}
                </h2>
                <p className="text-xs text-muted-foreground tabular-nums">
                  {ex.pageSummary(safePage, totalPages)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 p-0.5">
                  {([1, 5, 10] as const).map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => {
                        setPageSize(size);
                        setPage(1);
                      }}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                        pageSize === size
                          ? "bg-card text-primary shadow-2xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {ex.perPageOption(size)}
                    </button>
                  ))}
                </div>

                <Sheet open={mobilePaletteOpen} onOpenChange={setMobilePaletteOpen}>
                  <SheetTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="lg:hidden"
                    >
                      <LayoutGrid aria-hidden="true" className="size-4" />
                      {ex.paletteTitle}
                    </Button>
                  </SheetTrigger>
                  <SheetContent
                    closeLabel={d.imageViewer.close}
                    className="w-[320px] p-4"
                  >
                    <SheetHeader className="pb-2">
                      <SheetTitle>{ex.paletteTitle}</SheetTitle>
                    </SheetHeader>
                    <ExamNavigator
                      mode="review"
                      questions={detail.questions}
                      result={result}
                      resultMap={resultMap}
                      visibleQuestionIds={visibleQuestionIds}
                      reviewFilter={reviewFilter}
                      onReviewFilterChange={(next) => {
                        setReviewFilter(next);
                        setPage(1);
                      }}
                      onJumpToQuestion={handleJumpToQuestion}
                    />
                  </SheetContent>
                </Sheet>
              </div>
            </div>

            {pageItems.length === 0 ? (
              <Card className="rounded-2xl">
                <CardContent className="space-y-3 py-10 text-center">
                  <p className="text-sm text-muted-foreground">
                    {ex.noMatchingReviewQuestions}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setReviewFilter("ALL");
                      setPage(1);
                    }}
                  >
                    {ex.showAllQuestions}
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {pageItems.map(({ question, number }) => {
                  const qRes = resultMap.get(question.id);
                  return (
                    <ExamQuestionCard
                      key={question.id}
                      mode="review"
                      question={question}
                      questionNumber={number}
                      totalQuestions={detail.questions.length}
                      selectedIndices={qRes?.selectedIndices ?? []}
                      revealAnswers={result.revealAnswers}
                      reviewResult={qRes}
                    />
                  );
                })}
              </div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 ? (
              <div className="flex items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  {ex.prevPage}
                </Button>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {ex.pageSummary(safePage, totalPages)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  {ex.nextPage}
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Button>
              </div>
            ) : null}
          </div>

          {/* Desktop Sidebar Navigator */}
          <aside className="hidden lg:sticky lg:top-20 lg:block">
            <ExamNavigator
              mode="review"
              questions={detail.questions}
              result={result}
              resultMap={resultMap}
              visibleQuestionIds={visibleQuestionIds}
              reviewFilter={reviewFilter}
              onReviewFilterChange={(next) => {
                setReviewFilter(next);
                setPage(1);
              }}
              onJumpToQuestion={handleJumpToQuestion}
            />
          </aside>
        </div>
      ) : null}

      {/* Attempt History */}
      <AttemptHistoryList
        attempts={detail.attempts}
        activeAttemptId={result.attemptId}
        loadingAttemptId={loadingAttemptId}
        onReviewAttempt={onReviewAttempt}
      />
    </div>
  );
}
