"use client";

import { useEffect, useEffectEvent } from "react";

export function usePolling(
  callback: () => void,
  intervalMs: number,
  {
    enabled = true,
    pauseWhenHidden = true,
    refetchOnFocus = false,
    focusCooldownMs = 15000,
  }: {
    enabled?: boolean;
    pauseWhenHidden?: boolean;
    refetchOnFocus?: boolean;
    focusCooldownMs?: number;
  } = {},
): void {
  const poll = useEffectEvent(callback);

  useEffect(() => {
    if (!enabled) return;
    let lastRun = 0;
    const run = () => {
      lastRun = Date.now();
      poll();
    };
    const canRun = () => !pauseWhenHidden || !document.hidden;
    const onFocus = () => {
      if (canRun() && Date.now() - lastRun >= focusCooldownMs) run();
    };
    const timer = window.setInterval(() => {
      if (canRun()) run();
    }, intervalMs);
    if (refetchOnFocus) {
      window.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onFocus);
    }
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [enabled, intervalMs, pauseWhenHidden, refetchOnFocus, focusCooldownMs]);
}
