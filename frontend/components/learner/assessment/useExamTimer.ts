import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { computeEffectiveDeadlineMs } from "@/components/learner/assessment/draft-storage";
import type { ExamPhase } from "@/components/learner/assessment/types";
import type { LearnerAssessmentDetail } from "@/types/learner-dashboard";

export function computeRemainingSeconds(
  deadlineMs: number | null,
  nowMs: number,
  phase: ExamPhase,
) {
  if (phase !== "taking" || deadlineMs === null) return null;
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}

export function computeLiveElapsedSeconds(
  startedAt: number | null,
  nowMs: number,
  phase: ExamPhase,
) {
  if (phase !== "taking" || startedAt === null) return 0;
  return Math.max(0, Math.floor((nowMs - startedAt) / 1000));
}

export function useExamTimer({
  detail,
  phase,
  submitting,
  timeWarning5m,
  timeWarning1m,
  onExpire,
}: {
  detail: LearnerAssessmentDetail | null;
  phase: ExamPhase;
  submitting: boolean;
  timeWarning5m: string;
  timeWarning1m: string;
  onExpire: (expiredDetail: LearnerAssessmentDetail) => void;
}) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const startedAtRef = useRef(startedAt);
  const serverOffset = useRef(0);
  const expiredRef = useRef(false);
  const warned5mRef = useRef(false);
  const warned1mRef = useRef(false);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  const getServerNow = useCallback(
    () => Date.now() + serverOffset.current,
    [],
  );

  const syncServerTime = useCallback((serverTime?: string | null) => {
    serverOffset.current = serverTime ? Date.parse(serverTime) - Date.now() : 0;
    setNowMs(Date.now() + serverOffset.current);
  }, []);

  const resetTimer = useCallback((nextStartedAt: number | null) => {
    const now = Date.now() + serverOffset.current;
    setStartedAt(nextStartedAt);
    setNowMs(now);
    expiredRef.current = false;
    warned5mRef.current = false;
    warned1mRef.current = false;
    return now;
  }, []);

  const deadlineInfo = useMemo(() => {
    if (!detail || startedAt === null) {
      return { deadlineMs: null, cappedByDueAt: false };
    }
    return computeEffectiveDeadlineMs(detail.session?.expiresAt, detail.dueAt);
  }, [detail, startedAt]);

  const remainingSeconds = useMemo(
    () => computeRemainingSeconds(deadlineInfo.deadlineMs, nowMs, phase),
    [deadlineInfo.deadlineMs, nowMs, phase],
  );

  const liveElapsedSeconds = useMemo(
    () => computeLiveElapsedSeconds(startedAt, nowMs, phase),
    [nowMs, phase, startedAt],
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
      toast.warning(timeWarning5m);
    }

    if (
      remainingSeconds <= 60 &&
      remainingSeconds > 0 &&
      !warned1mRef.current
    ) {
      warned1mRef.current = true;
      toast.warning(timeWarning1m);
    }

    if (remainingSeconds <= 0 && detail && !expiredRef.current) {
      const timer = window.setTimeout(() => {
        expiredRef.current = true;
        onExpire(detail);
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    detail,
    onExpire,
    phase,
    remainingSeconds,
    submitting,
    timeWarning1m,
    timeWarning5m,
  ]);

  const isCriticalTime = remainingSeconds !== null && remainingSeconds <= 60;
  const isWarningTime =
    remainingSeconds !== null &&
    remainingSeconds <= 300 &&
    remainingSeconds > 60;

  return {
    startedAt,
    startedAtRef,
    nowMs,
    setNowMs,
    deadlineInfo,
    remainingSeconds,
    liveElapsedSeconds,
    isCriticalTime,
    isWarningTime,
    getServerNow,
    syncServerTime,
    resetTimer,
  };
}
