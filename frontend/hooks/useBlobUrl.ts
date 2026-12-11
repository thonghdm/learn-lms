"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const initialState = { url: null, loading: false, error: null };

export function useBlobUrl() {
  const [state, setState] = useState<{
    url: string | null;
    loading: boolean;
    error: unknown;
  }>(initialState);
  const controller = useRef<AbortController | null>(null);
  const currentUrl = useRef<string | null>(null);

  const release = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    if (currentUrl.current) URL.revokeObjectURL(currentUrl.current);
    currentUrl.current = null;
  }, []);

  useEffect(() => release, [release]);

  const clear = useCallback(() => {
    release();
    setState(initialState);
  }, [release]);

  const load = useCallback(
    async (fetcher: (signal: AbortSignal) => Promise<Blob>) => {
      release();
      const request = new AbortController();
      controller.current = request;
      setState({ ...initialState, loading: true });
      try {
        const blob = await fetcher(request.signal);
        if (request.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        currentUrl.current = url;
        setState({ ...initialState, url });
      } catch (error) {
        if (!request.signal.aborted) setState({ ...initialState, error });
      }
    },
    [release],
  );

  return { ...state, clear, load };
}
