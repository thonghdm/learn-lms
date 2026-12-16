"use client";

import { useEffect, useRef } from "react";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { usePolling } from "@/hooks/usePolling";
import { classifyApiError } from "@/lib/api-error";
import type { TeamQuery } from "@/types/team-center";

export function retainTeamSnapshot(error: unknown) {
  return !["unauthorized", "forbidden", "not_found"].includes(
    classifyApiError(error).kind,
  );
}

export function useTeamResource<T>(
  token: string | undefined,
  query: TeamQuery,
  load: (token: string, query: TeamQuery, signal: AbortSignal) => Promise<T>,
) {
  return useAsyncResource(
    (signal) => load(token!, query, signal),
    [token, JSON.stringify(query), load],
    {
      enabled: Boolean(token),
      keepPreviousData: true,
      preserveDataOnError: retainTeamSnapshot,
    },
  );
}

export function useTeamActiveRefresh(
  reload: () => void,
  loading: boolean,
  enabled: boolean,
  membershipCount?: number,
) {
  usePolling(
    () => {
      if (!loading) reload();
    },
    null,
    { enabled, refetchOnFocus: true },
  );
  const previousCount = useRef<number | undefined>(membershipCount);
  useEffect(() => {
    if (membershipCount === undefined) return;
    if (previousCount.current === undefined) {
      previousCount.current = membershipCount;
      return;
    }
    if (previousCount.current !== membershipCount && enabled && !loading) {
      previousCount.current = membershipCount;
      reload();
    }
  }, [membershipCount, enabled, loading, reload]);
}
