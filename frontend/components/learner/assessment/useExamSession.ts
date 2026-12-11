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
import {
  clearExamDraft,
  computeEffectiveDeadlineMs,
  loadExamDraft,
  saveExamDraft,
} from "@/components/learner/assessment/draft-storage";
import type {
  ExamDraft,
  ExamPageSize,
  ExamPhase,
  PaletteFilter,
} from "@/components/learner/assessment/types";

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
      const data = await fetchLearnerAssessmentDetail(
        assessmentId,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setDetail(data);
      serverOffset.current = data.serverTime
        ? Date.parse(data.serverTime) - Date.now()
        : 0;
      const validIds = new Set(data.questions.map((q) => q.id));
      const draft = data.canTake
        ? loadExamDraft(userId, assessmentId, validIds)
        : null;
      setExistingDraft(
        draft?.sessionId === data.session?.id &&
          (!data.timeLimitEnabled || data.session)
          ? draft
          : null,
      );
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
      return {
        deadlineMs,
        cappedByDueAt: detail.dueAt === detail.session.expiresAt,
      };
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
        const res = await submitLearnerAssessment(
          detail.id,
          payloadAnswers,
          detail.session?.id,
        );
        setSubmitDialogOpen(false);
        clearExamDraft(userId, detail.id);
        setExistingDraft(null);
        setResult(res);
        setElapsedSeconds(
          sessionStartMs !== null
            ? Math.max(
                1,
                Math.round(
                  (Date.now() + serverOffset.current - sessionStartMs) / 1000,
                ),
              )
            : null,
        );
        setPhase("result");
        const refreshed = await fetchLearnerAssessmentDetail(detail.id).catch(
          () => null,
        );
        if (refreshed) setDetail(refreshed);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } catch (error) {
        toast.error(
          getLocalizedApiError(error, t, {
            isCriticalNonIdempotent: !detail.session,
            fallback: d.common.loadError,
          }),
        );
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [d.common.loadError, detail, t, userId],
  );

  useEffect(() => {
    if (phase !== "taking") return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now() + serverOffset.current);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [phase]);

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
  }, [
    answers,
    currentPage,
    detail,
    flaggedIds,
    pageSize,
    phase,
    startedAt,
    userId,
  ]);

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
      filteredQuestions.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredQuestions, pageSize, safePage],
  );
  const visibleQuestionIds = useMemo(
    () => new Set(pageItems.map((item) => item.question.id)),
    [pageItems],
  );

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
    submitDialogOpen,
    submitting,
    totalPages,
  ]);

  const beginFreshExam = async () => {
    if (!detail?.canTake || detail.questionCount === 0 || startingRef.current)
      return;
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
        serverOffset.current = exam.serverTime
          ? Date.parse(exam.serverTime) - Date.now()
          : 0;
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
    setStartedAt(
      detail.session
        ? Date.parse(detail.session.startedAt)
        : existingDraft.startedAt,
    );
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
      if (!controller.signal.aborted)
        toast.error(getLocalizedApiError(error, t));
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

  const isCriticalTime = remainingSeconds !== null && remainingSeconds <= 60;
  const isWarningTime =
    remainingSeconds !== null &&
    remainingSeconds <= 300 &&
    remainingSeconds > 60;
  const isFinalAttempt =
    !detail?.allowRetake &&
    detail?.remainingAttempts !== undefined &&
    detail.remainingAttempts === 1;
  const progressPercent =
    detail && detail.questions.length > 0
      ? Math.round((answeredCount / detail.questions.length) * 100)
      : 0;
  const confirmSubmit = () => {
    void submitAnswers(answersRef.current, startedAtRef.current);
  };

  const leaveExam = () => {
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
    existingDraft,
    nowMs,
    answers,
    flaggedIds,
    pageSize,
    setPageSize,
    setCurrentPage,
    paletteFilter,
    setPaletteFilter,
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
    deadlineInfo,
    remainingSeconds,
    liveElapsedSeconds,
    flaggedSet,
    totalPages,
    safePage,
    pageItems,
    visibleQuestionIds,
    beginFreshExam,
    resumeDraftExam,
    discardDraft,
    handleSubmitExpiredDraft,
    handleReviewAttempt,
    handleSelectOption,
    handleClearSelection,
    handleToggleFlag,
    jumpToQuestionIndex,
    jumpNextMatching,
    answeredCount,
    unansweredNumbers,
    flaggedNumbers,
    isCriticalTime,
    isWarningTime,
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
