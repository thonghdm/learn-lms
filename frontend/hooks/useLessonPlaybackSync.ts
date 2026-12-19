"use client";

import { type MutableRefObject, useEffect, useRef, useState } from "react";
import { updateVideoProgress } from "@/lib/api";
import { useStudyClock } from "@/hooks/useStudyClock";
import {
  videoThreshold,
  type StudioTab,
} from "@/components/courses/player/lesson-player-rules";
import type { LessonWithProgress } from "@/types";

const HEARTBEAT_MS = 15_000;

export function pendingWatch(key: string) {
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isInteger(value) && value > 0 && value <= 86400 ? value : 0;
  } catch {
    return 0;
  }
}

export function recordWatch(key: string, value: number, confirmed = false) {
  try {
    if (confirmed) {
      if (pendingWatch(key) <= value) sessionStorage.removeItem(key);
    } else if (value > pendingWatch(key))
      sessionStorage.setItem(key, String(value));
  } catch {}
}

export function useLessonPlaybackSync({
  token,
  courseId,
  watchKey,
  currentLesson,
  initialWatch,
  hasPrimaryAudioAsset,
  hasVideoLesson,
  dbVideoDuration,
  currentHasUnmetRequiredQuiz,
  currentHasUnmetRequiredHw,
  activeTab,
  completionLock,
  autoCompletedRef,
  autoCompleteRetryAtRef,
  markAsCompleted,
}: {
  token: string | undefined;
  courseId: string;
  watchKey: string;
  currentLesson: LessonWithProgress | null;
  initialWatch: number | null;
  hasPrimaryAudioAsset: boolean;
  hasVideoLesson: boolean;
  dbVideoDuration: number | null;
  currentHasUnmetRequiredQuiz: boolean;
  currentHasUnmetRequiredHw: boolean;
  activeTab: StudioTab;
  completionLock: MutableRefObject<boolean>;
  autoCompletedRef: MutableRefObject<boolean>;
  autoCompleteRetryAtRef: MutableRefObject<number>;
  markAsCompleted: (options?: {
    suppressAutoPrompt?: boolean;
  }) => Promise<{ saved: boolean }>;
}) {
  const [videoDuration, setVideoDuration] = useState<number | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  const contentEndRef = useRef<HTMLDivElement | null>(null);

  const effectiveVideoDuration = dbVideoDuration ?? videoDuration;
  const studySeconds = useStudyClock(
    Boolean(currentLesson && !currentLesson.locked) &&
      (hasVideoLesson
        ? videoPlaying
        : hasPrimaryAudioAsset
          ? audioPlaying
          : true),
  );
  const serverWatchSeconds = currentLesson?.watchTime ?? 0;
  const totalSeconds = Math.min(
    86400,
    Math.max(serverWatchSeconds, (initialWatch ?? 0) + studySeconds),
  );
  const lessonAlreadyCompleted = Boolean(currentLesson?.completed);
  const activeLessonId = currentLesson?.id;
  const totalRef = useRef(0);

  useEffect(() => {
    totalRef.current = totalSeconds;
  }, [totalSeconds]);

  useEffect(() => {
    if (
      !token ||
      !activeLessonId ||
      currentLesson?.locked ||
      lessonAlreadyCompleted
    )
      return;
    let confirmed = serverWatchSeconds;
    const pending = new Set<number>();

    const flush = () => {
      const value = totalRef.current;
      if (value <= confirmed || pending.has(value)) return;
      recordWatch(watchKey, value);
      pending.add(value);
      void updateVideoProgress(
        { lessonId: activeLessonId, courseId, watchTime: value },
        token,
      )
        .then((row) => {
          if (!Number.isFinite(row?.watchTime)) return;
          confirmed = Math.max(confirmed, row.watchTime);
          recordWatch(watchKey, confirmed, true);
        })
        .catch(() => undefined)
        .finally(() => pending.delete(value));
    };
    const onVisibility = () => {
      if (document.hidden) flush();
    };

    const timer = window.setInterval(flush, HEARTBEAT_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [
    watchKey,
    token,
    activeLessonId,
    currentLesson?.locked,
    courseId,
    serverWatchSeconds,
    lessonAlreadyCompleted,
  ]);

  const contentExists = Boolean(currentLesson?.content?.trim());
  useEffect(() => {
    const el = contentEndRef.current;
    if (!el || !contentExists || scrolledToEnd) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setScrolledToEnd(true);
          observer.disconnect();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [contentExists, scrolledToEnd, activeTab]);

  useEffect(() => {
    if (
      !hasVideoLesson ||
      !currentLesson ||
      currentLesson.locked ||
      currentLesson.completed ||
      currentHasUnmetRequiredQuiz ||
      currentHasUnmetRequiredHw ||
      autoCompletedRef.current ||
      completionLock.current ||
      Date.now() < autoCompleteRetryAtRef.current
    ) {
      return;
    }
    const required = videoThreshold(
      dbVideoDuration,
      effectiveVideoDuration,
      currentLesson.videoCompletionPercent ?? 100,
      currentLesson.minReadMinutes ?? 0,
    );
    if (required > 0 && totalSeconds >= required) {
      const timer = window.setTimeout(() => {
        if (completionLock.current) return;
        autoCompletedRef.current = true;
        void markAsCompleted();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [
    autoCompleteRetryAtRef,
    autoCompletedRef,
    completionLock,
    currentHasUnmetRequiredHw,
    currentHasUnmetRequiredQuiz,
    currentLesson,
    dbVideoDuration,
    effectiveVideoDuration,
    hasVideoLesson,
    markAsCompleted,
    totalSeconds,
  ]);

  return {
    effectiveVideoDuration,
    totalSeconds,
    totalRef,
    scrolledToEnd,
    contentEndRef,
    setVideoDuration,
    setVideoPlaying,
    setAudioPlaying,
  };
}
