"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { isCanceledError } from "@/lib/api-error";

type Result<T> =
  | { result: "success"; data: T }
  | { result: "error"; error: unknown }
  | { result: "canceled" };

export function useAsyncResource<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
  {
    enabled = true,
    keepPreviousData = false,
    preserveDataOnError = false,
  }: {
    enabled?: boolean;
    keepPreviousData?: boolean;
    preserveDataOnError?: boolean | ((error: unknown) => boolean);
  } = {},
) {
  const [request, setRequest] = useState(() => ({ deps, enabled }));
  if (
    request.enabled !== enabled ||
    request.deps.length !== deps.length ||
    deps.some((value, index) => !Object.is(value, request.deps[index]))
  ) {
    setRequest({ deps, enabled });
  }
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    request: typeof request;
    revision: number;
    data: T | null;
    result: Result<T>;
  } | null>(null);
  const sequence = useRef(0);
  const fetchResource = useEffectEvent(fetcher);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    if (!request.enabled) return;
    const controller = new AbortController();
    const id = ++sequence.current;
    const settle = (result: Result<T>) => {
      if (controller.signal.aborted || id !== sequence.current) return;
      setSnapshot((previous) => ({
        request,
        revision,
        data:
          result.result === "success"
            ? result.data
            : previous &&
                (result.result === "canceled" ||
                  (typeof preserveDataOnError === "function"
                    ? preserveDataOnError(result.error)
                    : preserveDataOnError)) &&
                (previous.request === request || keepPreviousData)
              ? previous.data
              : null,
        result,
      }));
    };
    async function load() {
      try {
        settle({
          result: "success",
          data: await fetchResource(controller.signal),
        });
      } catch (error) {
        settle(
          isCanceledError(error)
            ? { result: "canceled" }
            : { result: "error", error },
        );
      }
    }
    void load();
    return () => controller.abort();
  }, [request, revision, keepPreviousData, preserveDataOnError]);

  const current =
    snapshot?.request === request && snapshot.revision === revision;
  const loading = enabled && !current;
  const failure =
    current && snapshot.result.result === "error" ? snapshot.result : null;
  const previousData =
    enabled && (snapshot?.request === request || keepPreviousData)
      ? (snapshot?.data ?? null)
      : null;
  const data = failure && !preserveDataOnError ? null : previousData;
  const status = !enabled
    ? "idle"
    : loading
      ? "pending"
      : failure
        ? "error"
        : snapshot?.result.result === "success"
          ? "success"
          : "idle";
  return {
    data,
    error: failure && data === null ? failure.error : null,
    backgroundError: failure && data !== null ? failure.error : null,
    loading,
    isInitialLoading: loading && data === null,
    isRefreshing: loading && data !== null,
    status,
    reload,
  } as const;
}
