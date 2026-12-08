"use client";
import { useEffect, useState } from "react";

export function useVideoInactivity({
  playing,
  seconds,
  pause,
}: {
  playing: boolean;
  seconds: number;
  pause: () => void;
}) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const visibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => document.removeEventListener("visibilitychange", visibility);
  }, [pause]);
  useEffect(() => {
    if (!playing || seconds <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        pause();
        setIdle(true);
      }, seconds * 1000);
    };
    const events = [
      "pointerdown",
      "pointermove",
      "keydown",
      "touchstart",
    ] as const;
    events.forEach((event) =>
      window.addEventListener(event, reset, { passive: true }),
    );
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, reset));
    };
  }, [playing, seconds, pause]);
  return { idle, dismissIdle: () => setIdle(false) };
}
