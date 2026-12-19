import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearExamDraft,
  loadExamDraft,
  saveExamDraft,
} from "@/components/learner/assessment/draft-storage";
import type {
  ExamDraft,
  ExamPageSize,
  ExamPhase,
  PaletteFilter,
} from "@/components/learner/assessment/types";
import type { LearnerAssessmentDetail } from "@/types/learner-dashboard";

export function isDraftCompatibleWithDetail(
  draft: ExamDraft | null,
  detail: Pick<
    LearnerAssessmentDetail,
    "session" | "attempts" | "timeLimitEnabled"
  >,
) {
  return Boolean(
    draft &&
    draft.sessionId === detail.session?.id &&
    (detail.session || draft.previousAttemptId === detail.attempts[0]?.id) &&
    (!detail.timeLimitEnabled || detail.session),
  );
}

export function useExamDraft({
  userId,
  detail,
  phase,
  startedAt,
  submitting,
  getServerNow,
}: {
  userId: string;
  detail: LearnerAssessmentDetail | null;
  phase: ExamPhase;
  startedAt: number | null;
  submitting: boolean;
  getServerNow: () => number;
}) {
  const [existingDraft, setExistingDraft] = useState<ExamDraft | null>(null);
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [flaggedIds, setFlaggedIds] = useState<string[]>([]);
  const [pageSize, setPageSize] = useState<ExamPageSize>(5);
  const [currentPage, setCurrentPage] = useState(1);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>("ALL");
  const answersRef = useRef(answers);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    if (phase !== "taking" || !detail || startedAt === null) return;
    const draft: ExamDraft = {
      version: 1,
      assessmentId: detail.id,
      startedAt,
      sessionId: detail.session?.id,
      previousAttemptId: detail.attempts[0]?.id,
      answers,
      flaggedIds,
      pageSize,
      currentPage,
      updatedAt: getServerNow(),
    };
    saveExamDraft(userId, detail.id, draft);
  }, [
    answers,
    currentPage,
    detail,
    flaggedIds,
    getServerNow,
    pageSize,
    phase,
    startedAt,
    userId,
  ]);

  const restoreCompatibleDraft = useCallback(
    (loadedDetail: LearnerAssessmentDetail, assessmentId: string) => {
      const validIds = new Set(loadedDetail.questions.map((q) => q.id));
      const draft = loadedDetail.canTake
        ? loadExamDraft(
            userId,
            assessmentId,
            validIds,
            loadedDetail.session?.id ?? loadedDetail.attempts[0]?.id,
          )
        : null;
      setExistingDraft(
        isDraftCompatibleWithDetail(draft, loadedDetail) ? draft : null,
      );
    },
    [userId],
  );

  const clearCurrentDraft = useCallback(
    (targetDetail: LearnerAssessmentDetail) => {
      clearExamDraft(
        userId,
        targetDetail.id,
        targetDetail.session?.id ?? targetDetail.attempts[0]?.id,
      );
      setExistingDraft(null);
    },
    [userId],
  );

  const resetDraftState = useCallback(() => {
    setAnswers({});
    setFlaggedIds([]);
    setPaletteFilter("ALL");
    setCurrentPage(1);
  }, []);

  const restoreDraftState = useCallback((draft: ExamDraft) => {
    setAnswers(draft.answers);
    setFlaggedIds(draft.flaggedIds);
    setPageSize(draft.pageSize);
    setCurrentPage(draft.currentPage);
    setPaletteFilter("ALL");
  }, []);

  const saveSnapshotOnLeave = useCallback(
    (
      targetDetail: LearnerAssessmentDetail | null,
      currentStartedAt: number | null,
      exitNow: number,
    ) => {
      if (!targetDetail || currentStartedAt === null) return;
      const snapshot: ExamDraft = {
        version: 1,
        assessmentId: targetDetail.id,
        startedAt: currentStartedAt,
        sessionId: targetDetail.session?.id,
        previousAttemptId: targetDetail.attempts[0]?.id,
        answers,
        flaggedIds,
        pageSize,
        currentPage,
        updatedAt: exitNow,
      };
      saveExamDraft(userId, targetDetail.id, snapshot);
      setExistingDraft(snapshot);
    },
    [answers, currentPage, flaggedIds, pageSize, userId],
  );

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

  return {
    existingDraft,
    setExistingDraft,
    answers,
    answersRef,
    flaggedIds,
    setFlaggedIds,
    pageSize,
    setPageSize,
    currentPage,
    setCurrentPage,
    paletteFilter,
    setPaletteFilter,
    restoreCompatibleDraft,
    clearCurrentDraft,
    resetDraftState,
    restoreDraftState,
    saveSnapshotOnLeave,
    handleSelectOption,
    handleClearSelection,
    handleToggleFlag,
  };
}
