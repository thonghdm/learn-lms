"use client";

import { useAsyncResource } from "@/hooks/useAsyncResource";
import type { TeamQuery } from "@/types/team-center";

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
      preserveDataOnError: true,
    },
  );
}
