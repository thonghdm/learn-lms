"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import api from "@/lib/api";
import { isCanceledError } from "@/lib/api-error";

export function useAdminResource<T>(
  url: string | null,
  {
    keepPreviousData = false,
    preserveDataOnError = false,
  }: { keepPreviousData?: boolean; preserveDataOnError?: boolean } = {},
) {
  const [snapshot, setSnapshot] = useState<{
    url: string | null;
    revision: number;
    data: T | null;
    error: unknown;
    canceled?: boolean;
  }>({ url: null, revision: -1, data: null, error: null });
  const [revision, setRevision] = useState(0);
  const sequence = useRef(0);
  const bypassCacheOnNextRequest = useRef(false);
  const reload = useCallback(() => {
    bypassCacheOnNextRequest.current = false;
    setRevision((value) => value + 1);
  }, []);
  const reloadFresh = useCallback(() => {
    bypassCacheOnNextRequest.current = true;
    setRevision((value) => value + 1);
  }, []);
  useEffect(() => {
    const request = ++sequence.current;
    const bypassCache = bypassCacheOnNextRequest.current;
    bypassCacheOnNextRequest.current = false;
    if (!url) return;
    const controller = new AbortController();
    const requestUrl = bypassCache
      ? `${url}${url.includes("?") ? "&" : "?"}refresh=true`
      : url;
    api
      .get<T>(requestUrl, { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted && request === sequence.current)
          setSnapshot({ url, revision, data: response.data, error: null });
      })
      .catch((error) => {
        if (controller.signal.aborted || request !== sequence.current) return;
        const canceled = isCanceledError(error);
        setSnapshot((previous) => ({
          url,
          revision,
          data:
            (preserveDataOnError || canceled) &&
            (previous.url === url || keepPreviousData)
              ? previous.data
              : null,
          error: canceled ? null : error,
          canceled,
        }));
      });
    return () => controller.abort();
  }, [url, revision, keepPreviousData, preserveDataOnError]);
  const current = snapshot.url === url;
  const data = current
    ? snapshot.data
    : keepPreviousData
      ? snapshot.data
      : null;
  const loading = Boolean(url && (!current || snapshot.revision !== revision));
  const error = current ? snapshot.error : null;
  const status = !url
    ? "idle"
    : loading
      ? "pending"
      : error
        ? "error"
        : snapshot.canceled
          ? "idle"
          : "success";
  return {
    data,
    error: data === null ? error : null,
    backgroundError: data === null ? null : error,
    loading,
    isInitialLoading: loading && data === null,
    isRefreshing: loading && data !== null,
    status,
    reload,
    reloadFresh,
  } as const;
}
export { useDebouncedValue } from "./useDebouncedValue";
