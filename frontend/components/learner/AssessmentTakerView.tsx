"use client";

import { ButtonLoading, LoadingOverlay } from "@/components/ui/loading";
import { getLocalizedApiError } from "@/lib/api-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LayoutGrid,
  LogOut,
  Save,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorState } from "@/components/ui/error-state";
import { Progress } from "@/components/ui/progress";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import {
  fetchLearnerAssessmentAttemptReview,
  fetchLearnerAssessmentDetail,
  startLearnerAssessment,
  submitLearnerAssessment,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentSubmitResult,
} from "@/types/learner-dashboard";
import { LearningCenterShell } from "./LearningCenterShell";
import { AssessmentLobby } from "./assessment/AssessmentLobby";
import { AssessmentResultView } from "./assessment/AssessmentResultView";
import {
  clearExamDraft,
  computeEffectiveDeadlineMs,
  formatClock,
  loadExamDraft,
  saveExamDraft,
} from "./assessment/draft-storage";
import { ExamNavigator } from "./assessment/ExamNavigator";
import { ExamQuestionCard } from "./assessment/ExamQuestionCard";
import { SubmitConfirmDialog } from "./assessment/SubmitConfirmDialog";
import type {
  ExamDraft,
  ExamPageSize,
  ExamPhase,
  PaletteFilter,
} from "./assessment/types";

interface AssessmentTakerViewProps {
  assessmentId: string;
}

export function AssessmentTakerView({ assessmentId }: AssessmentTakerViewProps) {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id ?? "anon";
  const { t } = useLocale();
  const d = t.learningCenter;
  const a = d.assessments;
  const ex = a.exam;

  const [detail, setDetail] = useState<LearnerAssessmentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [phase, setPhase] = useState<ExamPhase>("lobby");
  const [existingDraft, setExistingDraft] = useState<ExamDraft | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<ExamPageSize>(5);
  const [currentPage, setCurrentPage] = useState(1);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>("ALL");

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitDialogOpen, setSubmitDialogOpen] = useState(false);
  const [exitDialogOpen, setExitDialogOpen] = useState(false);
  const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);

  const [result, setResult] = useState<LearnerAssessmentSubmitResult | null>(
    null,
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number | null>(null);
  const [loadingAttemptId, setLoadingAttemptId] = useState<string | null>(null);

  const answersRef = useRef(answers);
  const startedAtRef = useRef(startedAt);
  const submittingRef = useRef(false);
  const startingRef = useRef(false);
  const loadRequest = useRef<AbortController | null>(null);
  const reviewRequest = useRef<AbortController | null>(null);
  const serverOffset = useRef(0);
  const autoSubmittedRef = useRef(false);
  const warned5mRef = useRef(false);
  const warned1mRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/auth/signin");
  }, [router, sessionStatus]);

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setLoading(true);
    setError(false);
    try {
      const data = await fetchLearnerAssessmentDetail(assessmentId, controller.signal);
      if (controller.signal.aborted) return;
      setDetail(data);
      serverOffset.current = data.serverTime ? Date.parse(data.serverTime) - Date.now() : 0;
      const validIds = new Set(data.questions.map((q) => q.id));
      const draft = data.canTake
        ? loadExamDraft(userId, assessmentId, validIds)
        : null;
      setExistingDraft(draft?.sessionId === data.session?.id && (!data.timeLimitEnabled || data.session) ? draft : null);
      setNowMs(Date.now() + serverOffset.current);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [assessmentId, userId]);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    let disposed = false;
    void Promise.resolve().then(() => {
      if (!disposed) return load();
    });
    return () => {
      disposed = true;
      loadRequest.current?.abort();
      reviewRequest.current?.abort();
      reviewRequest.current = null;
    };
  }, [load, sessionStatus]);

  const alreadyPassed = useMemo(
    () => Boolean(detail?.attempts.some((att) => att.passed)),
    [detail],
  );

  const deadlineInfo = useMemo(() => {
    if (!detail || startedAt === null) {
      return { deadlineMs: null, cappedByDueAt: false };
    }
    if (detail.session) {
      const deadlineMs = Date.parse(detail.session.expiresAt);
      return { deadlineMs, cappedByDueAt: detail.dueAt === detail.session.expiresAt };
    }
    return computeEffectiveDeadlineMs(
      startedAt,
      detail.timeLimitMinutes,
      detail.dueAt,
      alreadyPassed,
    );
  }, [alreadyPassed, detail, startedAt]);

  const remainingSeconds = useMemo(() => {
    if (phase !== "taking" || deadlineInfo.deadlineMs === null) return null;
    return Math.max(0, Math.ceil((deadlineInfo.deadlineMs - nowMs) / 1000));
  }, [deadlineInfo.deadlineMs, nowMs, phase]);

  const liveElapsedSeconds = useMemo(() => {
    if (phase !== "taking" || startedAt === null) return 0;
    return Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  }, [nowMs, phase, startedAt]);

  const submitAnswers = useCallback(
    async (
      payloadAnswers: Record<string, number[]>,
      sessionStartMs: number | null,
    ) => {
      if (!detail || submittingRef.current) return;
      submittingRef.current = true;
      if (!detail.session) autoSubmittedRef.current = true;
      setSubmitting(true);
      setExitDialogOpen(false);
      try {
        const res = await submitLearnerAssessment(detail.id, payloadAnswers, detail.session?.id);
        setSubmitDialogOpen(false);
        clearExamDraft(userId, detail.id);
        setExistingDraft(null);
        setResult(res);
        setElapsedSeconds(
          sessionStartMs !== null
            ? Math.max(1, Math.round((Date.now() + serverOffset.current - sessionStartMs) / 1000))
            : null,
        );
        setPhase("result");
        const refreshed = await fetchLearnerAssessmentDetail(detail.id).catch(
          () => null,
        );
        if (refreshed) setDetail(refreshed);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        toast.error(getLocalizedApiError(error, t, { isCriticalNonIdempotent: !detail.session, fallback: d.common.loadError }));
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [d.common.loadError, detail, t, userId],
  );

  // Live 1s clock while inside exam room
  useEffect(() => {
    if (phase !== "taking") return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now() + serverOffset.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

  // Countdown warnings and automatic submit on 00:00
  useEffect(() => {
    if (phase !== "taking" || remainingSeconds === null || submitting) return;

    if (
      remainingSeconds <= 300 &&
      remainingSeconds > 60 &&
      !warned5mRef.current
    ) {
      warned5mRef.current = true;
      toast.warning(ex.timeWarning5m);
    }

    if (
      remainingSeconds <= 60 &&
      remainingSeconds > 0 &&
      !warned1mRef.current
    ) {
      warned1mRef.current = true;
      toast.warning(ex.timeWarning1m);
    }

    if (remainingSeconds <= 0 && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      if (detail?.session) {
        const timer = window.setTimeout(() => {
          toast.error(ex.timedSessionExpired);
          clearExamDraft(userId, detail.id);
          setPhase("lobby");
          void load();
        }, 0);
        return () => window.clearTimeout(timer);
      }
      toast.info(ex.timeUpAutoSubmit);
      const timer = window.setTimeout(() => {
        void submitAnswers(answersRef.current, startedAtRef.current);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    detail,
    ex.timedSessionExpired,
    ex.timeUpAutoSubmit,
    ex.timeWarning1m,
    ex.timeWarning5m,
    load,
    phase,
    remainingSeconds,
    submitAnswers,
    submitting,
    userId,
  ]);

  // Persist draft in localStorage while taking
  useEffect(() => {
    if (phase !== "taking" || !detail || startedAt === null) return;
    const draft: ExamDraft = {
      version: 1,
      assessmentId: detail.id,
      startedAt,
      sessionId: detail.session?.id,
      answers,
      flaggedIds,
      pageSize,
      currentPage,
      updatedAt: Date.now() + serverOffset.current,
    };
    saveExamDraft(userId, detail.id, draft);
  }, [answers, currentPage, detail, flaggedIds, pageSize, phase, startedAt, userId]);

  // Warn on browser tab close / reload during active attempt
  useEffect(() => {
    if (phase !== "taking" || submitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [phase, submitting]);

  const flaggedSet = useMemo(() => new Set(flaggedIds), [flaggedIds]);

  const indexedQuestions = useMemo(() => {
    if (!detail) return [];
    return detail.questions.map((q, idx) => ({ question: q, index: idx }));
  }, [detail]);

  const filteredQuestions = useMemo(() => {
    return indexedQuestions.filter(({ question }) => {
      if (paletteFilter === "UNANSWERED") {
        return (answers[question.id]?.length ?? 0) === 0;
      }
      if (paletteFilter === "FLAGGED") {
        return flaggedSet.has(question.id);
      }
      return true;
    });
  }, [answers, flaggedSet, indexedQuestions, paletteFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredQuestions.length / pageSize),
  );
  const safePage = Math.min(currentPage, totalPages);
  const pageItems = useMemo(
    () =>
      filteredQuestions.slice(
        (safePage - 1) * pageSize,
        safePage * pageSize,
      ),
    [filteredQuestions, pageSize, safePage],
  );
  const visibleQuestionIds = useMemo(
    () => new Set(pageItems.map((item) => item.question.id)),
    [pageItems],
  );

  // Keyboard shortcuts during taking phase
  useEffect(() => {
    if (
      phase !== "taking" ||
      submitting ||
      submitDialogOpen ||
      exitDialogOpen ||
      mobilePaletteOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setCurrentPage((p) => Math.max(1, p - 1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setCurrentPage((p) => Math.min(totalPages, p + 1));
      } else if (
        (e.key === "f" || e.key === "F") &&
        pageSize === 1 &&
        pageItems.length === 1
      ) {
        e.preventDefault();
        const qId = pageItems[0].question.id;
        setFlaggedIds((prev) =>
          prev.includes(qId)
            ? prev.filter((id) => id !== qId)
            : [...prev, qId],
        );
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    exitDialogOpen,
    mobilePaletteOpen,
    pageItems,
    pageSize,
    phase,
    submitDialogOpen,
    submitting,
    totalPages,
  ]);

  const beginFreshExam = async () => {
    if (!detail?.canTake || detail.questionCount === 0 || startingRef.current) return;
    let exam = detail;
    if (detail.timeLimitEnabled) {
      startingRef.current = true;
      setStarting(true);
      try {
        exam = await startLearnerAssessment(detail.id);
        if (!exam.session || !exam.canTake) {
          toast.error(d.common.loadError);
          return;
        }
        serverOffset.current = exam.serverTime ? Date.parse(exam.serverTime) - Date.now() : 0;
        setDetail(exam);
      } catch {
        toast.error(d.common.loadError);
        void load();
        return;
      } finally {
        startingRef.current = false;
        setStarting(false);
      }
    }
    const now = Date.now() + serverOffset.current;
    clearExamDraft(userId, detail.id);
    setExistingDraft(null);
    setAnswers({});
    setFlaggedIds([]);
    setPaletteFilter("ALL");
    setCurrentPage(1);
    setResult(null);
    setElapsedSeconds(null);
    setStartedAt(exam.session ? Date.parse(exam.session.startedAt) : now);
    setNowMs(now);
    autoSubmittedRef.current = false;
    warned5mRef.current = false;
    warned1mRef.current = false;
    setPhase("taking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resumeDraftExam = () => {
    if (!detail || !existingDraft) return;
    setAnswers(existingDraft.answers);
    setFlaggedIds(existingDraft.flaggedIds);
    setPageSize(existingDraft.pageSize);
    setCurrentPage(existingDraft.currentPage);
    setPaletteFilter("ALL");
    setResult(null);
    setElapsedSeconds(null);
    setStartedAt(detail.session ? Date.parse(detail.session.startedAt) : existingDraft.startedAt);
    setNowMs(Date.now() + serverOffset.current);
    autoSubmittedRef.current = false;
    warned5mRef.current = false;
    warned1mRef.current = false;
    setPhase("taking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const discardDraft = () => {
    if (!detail) return;
    clearExamDraft(userId, detail.id);
    setExistingDraft(null);
  };

  const handleSubmitExpiredDraft = () => {
    if (!existingDraft) return;
    void submitAnswers(existingDraft.answers, existingDraft.startedAt);
  };

  const handleReviewAttempt = async (attemptId: string) => {
    if (!detail || reviewRequest.current) return;
    const controller = new AbortController();
    reviewRequest.current = controller;
    setLoadingAttemptId(attemptId);
    try {
      const review = await fetchLearnerAssessmentAttemptReview(
        detail.id,
        attemptId,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setResult(review);
      setElapsedSeconds(null);
      setPhase("result");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      if (!controller.signal.aborted) toast.error(getLocalizedApiError(error, t));
    } finally {
      if (reviewRequest.current === controller) {
        reviewRequest.current = null;
        setLoadingAttemptId(null);
      }
    }
  };

  const handleSelectOption = (
    questionId: string,
    optionIndex: number,
    isMultiple: boolean,
  ) => {
    if (submitting) return;
    setAnswers((prev) => {
      const current = prev[questionId] ?? [];
      if (!isMultiple) {
        return { ...prev, [questionId]: [optionIndex] };
      }
      const exists = current.includes(optionIndex);
      const next = exists
        ? current.filter((idx) => idx !== optionIndex)
        : [...current, optionIndex].sort((x, y) => x - y);
      if (next.length === 0) {
        const rest = { ...prev };
        delete rest[questionId];
        return rest;
      }
      return { ...prev, [questionId]: next };
    });
  };

  const handleClearSelection = (questionId: string) => {
    if (submitting) return;
    setAnswers((prev) => {
      if (!(questionId in prev)) return prev;
      const rest = { ...prev };
      delete rest[questionId];
      return rest;
    });
  };

  const handleToggleFlag = (questionId: string) => {
    if (submitting) return;
    setFlaggedIds((prev) =>
      prev.includes(questionId)
        ? prev.filter((id) => id !== questionId)
        : [...prev, questionId],
    );
  };

  const jumpToQuestionIndex = (questionIndex: number) => {
    if (!detail) return;
    setPaletteFilter("ALL");
    const targetPage = Math.floor(questionIndex / pageSize) + 1;
    setCurrentPage(targetPage);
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

  const jumpNextMatching = (predicate: (qId: string) => boolean) => {
    if (!detail || detail.questions.length === 0) return;
    const currentStartIdx =
      pageItems.length > 0 ? pageItems[pageItems.length - 1].index : -1;
    const total = detail.questions.length;
    for (let offset = 1; offset <= total; offset++) {
      const idx = (currentStartIdx + offset) % total;
      if (predicate(detail.questions[idx].id)) {
        jumpToQuestionIndex(idx);
        return;
      }
    }
  };

  const answeredCount = useMemo(() => {
    if (!detail) return 0;
    return detail.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0)
      .length;
  }, [answers, detail]);

  const unansweredNumbers = useMemo(() => {
    if (!detail) return [];
    return detail.questions
      .map((q, idx) => ((answers[q.id]?.length ?? 0) === 0 ? idx + 1 : null))
      .filter((num): num is number => num !== null);
  }, [answers, detail]);

  const flaggedNumbers = useMemo(() => {
    if (!detail) return [];
    return detail.questions
      .map((q, idx) => (flaggedSet.has(q.id) ? idx + 1 : null))
      .filter((num): num is number => num !== null);
  }, [detail, flaggedSet]);

  if (sessionStatus === "loading" || (loading && !detail)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 space-y-6 py-8">
          <LoadingRegion label={d.common.loading}>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-3 h-40 rounded-2xl" />
            <Skeleton className="mt-4 h-72 rounded-2xl" />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error || !detail) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 py-10">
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

  // Phase 1: Pre-Exam Lobby
  if (phase === "lobby") {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main id="main-content" className="flex-1">
          <AssessmentLobby
            detail={detail}
            existingDraft={existingDraft}
            referenceNowMs={nowMs}
            loadingAttemptId={loadingAttemptId}
            submittingExpiredDraft={submitting}
            starting={starting}
            onStartExam={beginFreshExam}
            onResumeDraft={resumeDraftExam}
            onSubmitExpiredDraft={handleSubmitExpiredDraft}
            onDiscardDraft={discardDraft}
            onReviewAttempt={handleReviewAttempt}
          />
          <LoadingOverlay open={submitting} scope="fullscreen" blocking label={a.submittingTest} />
        </main>
      </LearningCenterShell>
    );
  }

  // Phase 3: Result & Review
  if (phase === "result" && result) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main id="main-content" className="flex-1">
          <AssessmentResultView
            detail={detail}
            result={result}
            elapsedSeconds={elapsedSeconds}
            loadingAttemptId={loadingAttemptId}
            starting={starting}
            onRetake={beginFreshExam}
            onBackToOverview={() => {
              setPhase("lobby");
              setResult(null);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onReviewAttempt={handleReviewAttempt}
          />
        </main>
      </LearningCenterShell>
    );
  }

  // Phase 2: Distraction-Free Exam Room
  const isCriticalTime = remainingSeconds !== null && remainingSeconds <= 60;
  const isWarningTime =
    remainingSeconds !== null &&
    remainingSeconds <= 300 &&
    remainingSeconds > 60;
  const isFinalAttempt =
    !detail.allowRetake &&
    detail.remainingAttempts !== undefined &&
    detail.remainingAttempts === 1;
  const progressPercent =
    detail.questions.length > 0
      ? Math.round((answeredCount / detail.questions.length) * 100)
      : 0;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* Dedicated Sticky Exam Room Header */}
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="container-page flex h-16 max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={submitting}
              onClick={() => setExitDialogOpen(true)}
              className="shrink-0 gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="hidden sm:inline">{ex.exitExam}</span>
            </Button>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-bold text-foreground sm:text-base">
                  {detail.title}
                </h1>
                <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">
                  {ex.attemptNumber(detail.attempts.length + 1)}
                </Badge>
              </div>
              <p className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
                <Save aria-hidden="true" className="size-3 text-success" />
                <span>{ex.draftSaved}</span>
                <span>·</span>
                <span className="tabular-nums">
                  {a.answeredProgress(answeredCount, detail.questions.length)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {remainingSeconds !== null ? (
              <div
                role="timer"
                aria-live="polite"
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold tabular-nums sm:text-sm",
                  isCriticalTime
                    ? "animate-pulse border-destructive/50 bg-destructive-soft text-destructive"
                    : isWarningTime
                      ? "border-warning/50 bg-warning-soft text-warning"
                      : "border-primary/25 bg-accent text-primary",
                )}
              >
                <Clock3 aria-hidden="true" className="size-4" />
                <span>{formatClock(remainingSeconds)}</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 rounded-xl border bg-muted/50 px-3 py-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
                <Clock3 aria-hidden="true" className="size-3.5" />
                <span>
                  {ex.elapsedTime}: {formatClock(liveElapsedSeconds)}
                </span>
              </div>
            )}

            <ButtonLoading
              type="button"
              size="sm"
              loading={submitting}
              loadingText={a.submittingTest}
              onClick={() => setSubmitDialogOpen(true)}
              className="rounded-xl font-semibold"
            >
              <Send aria-hidden="true" className="size-3.5" />
              <span className="hidden sm:inline">
                {ex.reviewAndSubmit}
              </span>
              <span className="sm:hidden">{a.submitTest}</span>
            </ButtonLoading>
          </div>
        </div>
        <Progress
          value={progressPercent}
          aria-label={a.answeredProgress(answeredCount, detail.questions.length)}
          className="h-1 rounded-none"
        />
      </header>

      {/* Main 2-Column Exam Workspace */}
      <main id="main-content" className="flex-1 pb-24 lg:pb-10">
        <div className="container-page max-w-6xl space-y-5 py-6">
          {deadlineInfo.cappedByDueAt && detail.timeLimitMinutes ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-warning/35 bg-warning-soft/45 px-4 py-2.5 text-xs font-medium text-warning">
              <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
              <span>{ex.deadlineCappedNotice}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left: Question Cards + Pagination */}
            <div className="space-y-4">
              {/* Page Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">
                    {ex.pageSummary(safePage, totalPages)}
                  </span>
                  {paletteFilter !== "ALL" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setPaletteFilter("ALL");
                        setCurrentPage(1);
                      }}
                      className="h-6 px-2 text-[11px] text-primary"
                    >
                      {ex.showAllQuestions}
                    </Button>
                  ) : null}
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {ex.perPageLabel}:
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-lg border bg-muted/40 p-0.5">
                    {([1, 5, 10] as const).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => {
                          setPageSize(size);
                          setCurrentPage(1);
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
                </div>
              </div>

              {/* Questions on Current Page */}
              {pageItems.length === 0 ? (
                <Card className="rounded-2xl">
                  <CardContent className="space-y-3 py-12 text-center">
                    <p className="text-sm text-muted-foreground">
                      {paletteFilter === "UNANSWERED"
                        ? ex.emptyFilterUnanswered
                        : ex.emptyFilterFlagged}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPaletteFilter("ALL");
                        setCurrentPage(1);
                      }}
                    >
                      {ex.showAllQuestions}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  {pageItems.map(({ question, index }) => (
                    <ExamQuestionCard
                      key={question.id}
                      mode="taking"
                      question={question}
                      questionNumber={index + 1}
                      totalQuestions={detail.questions.length}
                      selectedIndices={answers[question.id] ?? []}
                      flagged={flaggedSet.has(question.id)}
                      disabled={submitting}
                      onSelectOption={(optIdx) =>
                        handleSelectOption(
                          question.id,
                          optIdx,
                          question.type === "MULTIPLE_CHOICE",
                        )
                      }
                      onToggleFlag={() => handleToggleFlag(question.id)}
                      onClearSelection={() => handleClearSelection(question.id)}
                    />
                  ))}
                </div>
              )}

              {/* Bottom Pagination Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safePage <= 1}
                  onClick={() => {
                    setCurrentPage((p) => Math.max(1, p - 1));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  {pageSize === 1 ? ex.prevQuestion : ex.prevPage}
                </Button>

                <span className="text-xs font-semibold tabular-nums text-muted-foreground">
                  {ex.pageSummary(safePage, totalPages)}
                </span>

                {safePage < totalPages ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setCurrentPage((p) => Math.min(totalPages, p + 1));
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    {pageSize === 1 ? ex.nextQuestion : ex.nextPage}
                    <ChevronRight aria-hidden="true" className="size-4" />
                  </Button>
                ) : (
                  <ButtonLoading
                    type="button"
                    size="sm"
                    loading={submitting} preserveWidth
                    onClick={() => setSubmitDialogOpen(true)}
                  >
                    <Send aria-hidden="true" className="size-3.5" />
                    {ex.reviewAndSubmit}
                  </ButtonLoading>
                )}
              </div>

              <p className="hidden text-center text-[11px] text-muted-foreground lg:block">
                {ex.keyboardHint}
              </p>
            </div>

            {/* Right: Desktop Sticky Navigator */}
            <aside className="hidden lg:sticky lg:top-20 lg:block">
              <ExamNavigator
                mode="taking"
                detail={detail}
                questions={detail.questions}
                answers={answers}
                flaggedIds={flaggedSet}
                visibleQuestionIds={visibleQuestionIds}
                paletteFilter={paletteFilter}
                onPaletteFilterChange={(next) => {
                  setPaletteFilter(next);
                  setCurrentPage(1);
                }}
                onJumpToQuestion={jumpToQuestionIndex}
                onJumpNextUnanswered={() =>
                  jumpNextMatching((qId) => (answers[qId]?.length ?? 0) === 0)
                }
                onJumpNextFlagged={() =>
                  jumpNextMatching((qId) => flaggedSet.has(qId))
                }
                onOpenSubmitDialog={() => setSubmitDialogOpen(true)}
                submitting={submitting}
              />
            </aside>
          </div>
        </div>
      </main>

      {/* Mobile Fixed Bottom Action Bar + Palette Drawer */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => {
              setCurrentPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </Button>

          <Sheet open={mobilePaletteOpen} onOpenChange={setMobilePaletteOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="flex-1 gap-2 font-semibold tabular-nums"
              >
                <LayoutGrid aria-hidden="true" className="size-4 text-primary" />
                {ex.openPaletteMobile(
                  answeredCount,
                  detail.questions.length,
                  flaggedIds.length,
                )}
              </Button>
            </SheetTrigger>
            <SheetContent closeLabel={d.imageViewer.close} className="w-[330px] p-4">
              <SheetHeader className="pb-2">
                <SheetTitle>{ex.paletteTitle}</SheetTitle>
              </SheetHeader>
              <div className="overflow-y-auto pt-3">
                <ExamNavigator
                  mode="taking"
                  detail={detail}
                  questions={detail.questions}
                  answers={answers}
                  flaggedIds={flaggedSet}
                  visibleQuestionIds={visibleQuestionIds}
                  paletteFilter={paletteFilter}
                  onPaletteFilterChange={(next) => {
                    setPaletteFilter(next);
                    setCurrentPage(1);
                  }}
                  onJumpToQuestion={jumpToQuestionIndex}
                  onJumpNextUnanswered={() =>
                    jumpNextMatching((qId) => (answers[qId]?.length ?? 0) === 0)
                  }
                  onJumpNextFlagged={() =>
                    jumpNextMatching((qId) => flaggedSet.has(qId))
                  }
                  onOpenSubmitDialog={() => {
                    setMobilePaletteOpen(false);
                    setSubmitDialogOpen(true);
                  }}
                  submitting={submitting}
                />
              </div>
            </SheetContent>
          </Sheet>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => {
              setCurrentPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>

      {/* Submit Pre-check Dialog */}
      <LoadingOverlay open={submitting && !submitDialogOpen} scope="fullscreen" blocking label={a.submittingTest} />
      <SubmitConfirmDialog
        open={submitDialogOpen}
        onOpenChange={setSubmitDialogOpen}
        totalQuestions={detail.questions.length}
        answeredCount={answeredCount}
        unansweredNumbers={unansweredNumbers}
        flaggedNumbers={flaggedNumbers}
        isFinalAttempt={isFinalAttempt}
        submitting={submitting}
        onJumpToQuestionNumber={(qNum) => jumpToQuestionIndex(qNum - 1)}
        onConfirmSubmit={() =>
          void submitAnswers(answersRef.current, startedAtRef.current)
        }
      />

      {/* Exit Confirmation Dialog */}
      <AlertDialog open={exitDialogOpen} onOpenChange={setExitDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ex.exitConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{ex.exitConfirmDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{ex.stayInExam}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const exitNow = Date.now() + serverOffset.current;
                if (detail && startedAt !== null) {
                  const snapshot: ExamDraft = {
                    version: 1,
                    assessmentId: detail.id,
                    startedAt,
                    sessionId: detail.session?.id,
                    answers,
                    flaggedIds,
                    pageSize,
                    currentPage,
                    updatedAt: exitNow,
                  };
                  saveExamDraft(userId, detail.id, snapshot);
                  setExistingDraft(snapshot);
                }
                setNowMs(exitNow);
                setExitDialogOpen(false);
                setPhase("lobby");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              {ex.leaveExam}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
