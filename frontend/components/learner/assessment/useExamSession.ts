import { getLocalizedApiError } from "@/lib/api-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import {
  fetchLearnerAssessmentAttemptReview,
  fetchLearnerAssessmentDetail,
  startLearnerAssessment,
  submitLearnerAssessment,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/use-locale";
import type {
  LearnerAssessmentDetail,
  LearnerAssessmentSubmitResult,
} from "@/types/learner-dashboard";
import { clearExamDraft } from "@/components/learner/assessment/draft-storage";
import type { ExamPhase } from "@/components/learner/assessment/types";
import { useExamDraft } from "@/components/learner/assessment/useExamDraft";
import { useExamTimer } from "@/components/learner/assessment/useExamTimer";

export function useExamSession(assessmentId: string) {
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

  const submittingRef = useRef(false);
  const startingRef = useRef(false);
  const loadRequest = useRef<AbortController | null>(null);
  const reviewRequest = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") router.replace("/auth/signin");
  }, [router, sessionStatus]);

  const loadRef = useRef<() => Promise<void>>(async () => {});

  const handleTimerExpire = useCallback(
    (expiredDetail: LearnerAssessmentDetail) => {
      toast.error(
        expiredDetail.timeLimitEnabled
          ? ex.timedSessionExpired
          : a.lockedOverdue,
      );
      if (expiredDetail.timeLimitEnabled && expiredDetail.session) {
        clearExamDraft(userId, expiredDetail.id, expiredDetail.session.id);
      }
      setSubmitDialogOpen(false);
      setExitDialogOpen(false);
      setPhase("lobby");
      void loadRef.current();
    },
    [a.lockedOverdue, ex.timedSessionExpired, userId],
  );

  const timer = useExamTimer({
    detail,
    phase,
    submitting,
    timeWarning5m: ex.timeWarning5m,
    timeWarning1m: ex.timeWarning1m,
    onExpire: handleTimerExpire,
  });

  const draft = useExamDraft({
    userId,
    detail,
    phase,
    startedAt: timer.startedAt,
    submitting,
    getServerNow: timer.getServerNow,
  });

  const { syncServerTime } = timer;
  const { restoreCompatibleDraft } = draft;

  const load = useCallback(async () => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setLoading(true);
    setError(false);
    try {
      const data = await fetchLearnerAssessmentDetail(
        assessmentId,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setDetail(data);
      syncServerTime(data.serverTime);
      restoreCompatibleDraft(data, assessmentId);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [assessmentId, restoreCompatibleDraft, syncServerTime]);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || userId === "anon") return;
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
  }, [load, sessionStatus, userId]);

  const submitAnswers = useCallback(
    async (
      payloadAnswers: Record<string, number[]>,
      sessionStartMs: number | null,
    ) => {
      if (!detail || submittingRef.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setExitDialogOpen(false);
      try {
        const res = await submitLearnerAssessment(
          detail.id,
          payloadAnswers,
          detail.session?.id,
        );
        if (!mounted.current) return;
        setSubmitDialogOpen(false);
        draft.clearCurrentDraft(detail);
        setResult(res);
        setElapsedSeconds(
          sessionStartMs !== null
            ? Math.max(
                1,
                Math.round((timer.getServerNow() - sessionStartMs) / 1000),
              )
            : null,
        );
        setPhase("result");
        const refreshed = await fetchLearnerAssessmentDetail(detail.id).catch(
          () => null,
        );
        if (!mounted.current) return;
        if (refreshed) setDetail(refreshed);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        if (!mounted.current) return;
        toast.error(
          getLocalizedApiError(error, t, {
            isCriticalNonIdempotent: false,
            fallback: d.common.loadError,
          }),
        );
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [d.common.loadError, detail, draft, t, timer],
  );

  useEffect(() => {
    if (phase !== "taking" || submitting) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [phase, submitting]);

  const flaggedSet = useMemo(
    () => new Set(draft.flaggedIds),
    [draft.flaggedIds],
  );

  const indexedQuestions = useMemo(() => {
    if (!detail) return [];
    return detail.questions.map((q, idx) => ({ question: q, index: idx }));
  }, [detail]);

  const filteredQuestions = useMemo(() => {
    return indexedQuestions.filter(({ question }) => {
      if (draft.paletteFilter === "UNANSWERED") {
        return (draft.answers[question.id]?.length ?? 0) === 0;
      }
      if (draft.paletteFilter === "FLAGGED") {
        return flaggedSet.has(question.id);
      }
      return true;
    });
  }, [draft.answers, draft.paletteFilter, flaggedSet, indexedQuestions]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredQuestions.length / draft.pageSize),
  );
  const safePage = Math.min(draft.currentPage, totalPages);
  const pageItems = useMemo(
    () =>
      filteredQuestions.slice(
        (safePage - 1) * draft.pageSize,
        safePage * draft.pageSize,
      ),
    [draft.pageSize, filteredQuestions, safePage],
  );
  const visibleQuestionIds = useMemo(
    () => new Set(pageItems.map((item) => item.question.id)),
    [pageItems],
  );

  const { pageSize, setCurrentPage, setFlaggedIds } = draft;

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
          prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId],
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
    setCurrentPage,
    setFlaggedIds,
    submitDialogOpen,
    submitting,
    totalPages,
  ]);

  const beginFreshExam = async () => {
    if (!detail?.canTake || detail.questionCount === 0 || startingRef.current)
      return;
    let exam = detail;
    if (detail.timeLimitEnabled || !detail.session) {
      startingRef.current = true;
      setStarting(true);
      try {
        exam = await startLearnerAssessment(detail.id);
        if (!mounted.current) return;
        if (!exam.session || !exam.canTake) {
          toast.error(d.common.loadError);
          return;
        }
        timer.syncServerTime(exam.serverTime);
        setDetail(exam);
      } catch {
        if (!mounted.current) return;
        toast.error(d.common.loadError);
        void load();
        return;
      } finally {
        startingRef.current = false;
        setStarting(false);
      }
    }
    draft.clearCurrentDraft(detail);
    draft.resetDraftState();
    setResult(null);
    setElapsedSeconds(null);
    const now = timer.getServerNow();
    timer.resetTimer(exam.session ? Date.parse(exam.session.startedAt) : now);
    setPhase("taking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resumeDraftExam = () => {
    if (!detail || !draft.existingDraft) return;
    draft.restoreDraftState(draft.existingDraft);
    setResult(null);
    setElapsedSeconds(null);
    timer.resetTimer(
      detail.session
        ? Date.parse(detail.session.startedAt)
        : draft.existingDraft.startedAt,
    );
    setPhase("taking");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const discardDraft = () => {
    if (!detail) return;
    draft.clearCurrentDraft(detail);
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
      if (!controller.signal.aborted)
        toast.error(getLocalizedApiError(error, t));
    } finally {
      if (reviewRequest.current === controller) {
        reviewRequest.current = null;
        setLoadingAttemptId(null);
      }
    }
  };

  const jumpToQuestionIndex = (questionIndex: number) => {
    if (!detail) return;
    draft.setPaletteFilter("ALL");
    const targetPage = Math.floor(questionIndex / draft.pageSize) + 1;
    draft.setCurrentPage(targetPage);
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
    return detail.questions.filter(
      (q) => (draft.answers[q.id]?.length ?? 0) > 0,
    ).length;
  }, [detail, draft.answers]);

  const unansweredNumbers = useMemo(() => {
    if (!detail) return [];
    return detail.questions
      .map((q, idx) =>
        (draft.answers[q.id]?.length ?? 0) === 0 ? idx + 1 : null,
      )
      .filter((num): num is number => num !== null);
  }, [detail, draft.answers]);

  const flaggedNumbers = useMemo(() => {
    if (!detail) return [];
    return detail.questions
      .map((q, idx) => (flaggedSet.has(q.id) ? idx + 1 : null))
      .filter((num): num is number => num !== null);
  }, [detail, flaggedSet]);

  const isFinalAttempt =
    !detail?.allowRetake &&
    detail?.remainingAttempts !== undefined &&
    detail.remainingAttempts === 1;
  const progressPercent =
    detail && detail.questions.length > 0
      ? Math.round((answeredCount / detail.questions.length) * 100)
      : 0;
  const confirmSubmit = () => {
    void submitAnswers(draft.answersRef.current, timer.startedAtRef.current);
  };

  const leaveExam = () => {
    const exitNow = timer.getServerNow();
    draft.saveSnapshotOnLeave(detail, timer.startedAt, exitNow);
    timer.setNowMs(exitNow);
    setExitDialogOpen(false);
    setPhase("lobby");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return {
    sessionStatus,
    d,
    a,
    ex,
    detail,
    loading,
    error,
    phase,
    setPhase,
    existingDraft: draft.existingDraft,
    nowMs: timer.nowMs,
    answers: draft.answers,
    flaggedIds: draft.flaggedIds,
    pageSize: draft.pageSize,
    setPageSize: draft.setPageSize,
    setCurrentPage: draft.setCurrentPage,
    paletteFilter: draft.paletteFilter,
    setPaletteFilter: draft.setPaletteFilter,
    starting,
    submitting,
    submitDialogOpen,
    setSubmitDialogOpen,
    exitDialogOpen,
    setExitDialogOpen,
    mobilePaletteOpen,
    setMobilePaletteOpen,
    result,
    setResult,
    elapsedSeconds,
    loadingAttemptId,
    load,
    deadlineInfo: timer.deadlineInfo,
    remainingSeconds: timer.remainingSeconds,
    liveElapsedSeconds: timer.liveElapsedSeconds,
    flaggedSet,
    totalPages,
    safePage,
    pageItems,
    visibleQuestionIds,
    beginFreshExam,
    resumeDraftExam,
    discardDraft,
    handleReviewAttempt,
    handleSelectOption: draft.handleSelectOption,
    handleClearSelection: draft.handleClearSelection,
    handleToggleFlag: draft.handleToggleFlag,
    jumpToQuestionIndex,
    jumpNextMatching,
    answeredCount,
    unansweredNumbers,
    flaggedNumbers,
    isCriticalTime: timer.isCriticalTime,
    isWarningTime: timer.isWarningTime,
    isFinalAttempt,
    confirmSubmit,
    leaveExam,
    progressPercent,
  };
}

type ExamSession = ReturnType<typeof useExamSession>;

export type ActiveExamSession = ExamSession & {
  detail: LearnerAssessmentDetail;
};
