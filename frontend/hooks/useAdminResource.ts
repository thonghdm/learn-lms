'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/lib/api';

export function useAdminResource<T>(url: string | null) {
  const [snapshot, setSnapshot] = useState<{
    url: string | null;
    revision: number;
    data: T | null;
    error: unknown;
  }>({ url: null, revision: -1, data: null, error: null });
  const [revision, setRevision] = useState(0);
  const sequence = useRef(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    const request = ++sequence.current;
    if (!url) return;
    const controller = new AbortController();
    api
      .get<T>(url, { signal: controller.signal })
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
  return {
    data: current ? snapshot.data : null,
    error: current ? snapshot.error : null,
    loading: Boolean(url && (!current || snapshot.revision !== revision)),
    reload,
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
