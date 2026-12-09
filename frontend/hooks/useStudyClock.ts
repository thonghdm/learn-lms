"use client";

import { useEffect, useState } from "react";

/**
 * Counts whole seconds of active study time.
 * Ticks only while `active` is true and the browser tab is visible.
 */
export function useStudyClock(active: boolean): number {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setSeconds((value) => value + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  return seconds;
}
