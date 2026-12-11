"use client";

import { useEffect, useRef, useState } from "react";

export function useDelayedLoading(active: boolean, delayMs = 200): boolean {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (!active || delayMs <= 0) return;
    const timer = setTimeout(() => setElapsed(true), delayMs);
    return () => {
      clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delayMs]);
  return active && (delayMs <= 0 || elapsed);
}

type MutationStatus = "idle" | "pending" | "success" | "error";

export function useSafeMutation<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  options?: { keepPendingOnSuccess?: boolean },
) {
  const lock = useRef(false);
  const [status, setStatus] = useState<MutationStatus>("idle");
  const [error, setError] = useState<unknown>(null);
  const [held, setHeld] = useState(false);

  async function run(...args: A): Promise<R | undefined> {
    if (lock.current) return;
    lock.current = true;
    setStatus("pending");
    setError(null);
    let keepLocked = false;
    try {
      const result = await fn(...args);
      keepLocked = options?.keepPendingOnSuccess === true;
      setHeld(keepLocked);
      setStatus("success");
      return result;
    } catch (error) {
      setError(error);
      setStatus("error");
      throw error;
    } finally {
      lock.current = keepLocked;
    }
  }

  function reset() {
    if (lock.current && !held) return;
    lock.current = false;
    setHeld(false);
    setStatus("idle");
    setError(null);
  }

  return { status, pending: status === "pending" || held, error, run, reset };
}

export function useKeyedBusy() {
  const locks = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  async function runKeyed<R>(
    key: string,
    fn: () => Promise<R>,
  ): Promise<R | undefined> {
    if (locks.current.has(key)) return;
    locks.current.add(key);
    setBusy(new Set(locks.current));
    try {
      return await fn();
    } finally {
      locks.current.delete(key);
      setBusy(new Set(locks.current));
    }
  }

  return {
    isBusy: (key: string) => busy.has(key),
    hasAnyBusy: busy.size > 0,
    runKeyed,
  };
}
