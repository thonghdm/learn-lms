'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';

export function useAdminResource<T>(
  url: string | null,
  options: { keepPreviousData?: boolean } = {},
) {
  const [snapshot, setSnapshot] = useState<{
    url: string | null;
    revision: number;
    data: T | null;
    error: unknown;
  }>({ url: null, revision: -1, data: null, error: null });
  const [revision, setRevision] = useState(0);
  const sequence = useRef(0);
  const bypassCacheOnNextRequest = useRef(false);
  const reload = useCallback(() => {
    bypassCacheOnNextRequest.current = false;
    setRevision(value => value + 1);
  }, []);
  const reloadFresh = useCallback(() => {
    bypassCacheOnNextRequest.current = true;
    setRevision(value => value + 1);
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
      .then(response => {
        if (!controller.signal.aborted && request === sequence.current)
          setSnapshot({ url, revision, data: response.data, error: null });
      })
      .catch(error => {
        if (!controller.signal.aborted && request === sequence.current)
          setSnapshot({ url, revision, data: null, error });
      });
    return () => controller.abort();
  }, [url, revision]);
  const current = snapshot.url === url;
  const data = current
    ? snapshot.data
    : options.keepPreviousData
      ? snapshot.data
      : null;
  return {
    data,
    error: current ? snapshot.error : null,
    loading: Boolean(url && (!current || snapshot.revision !== revision)),
    reload,
    reloadFresh,
  };
}
export function useDebouncedValue(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
