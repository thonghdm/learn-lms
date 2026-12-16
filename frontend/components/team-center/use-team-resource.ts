"use client";

import { useAsyncResource } from "@/hooks/useAsyncResource";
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
