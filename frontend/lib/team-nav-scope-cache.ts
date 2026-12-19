import type { TeamScopeSummary } from "@/types/team-center";

const TEAM_NAV_SCOPE_TTL_MS = 30_000;

let navScope:
  | { userId: string; expires: number; request: Promise<TeamScopeSummary> }
  | undefined;

export function clearTeamNavScopeCache(): void {
  navScope = undefined;
}

export function getOrFetchTeamNavScope(
  userId: string,
  loader: () => Promise<TeamScopeSummary>,
): Promise<TeamScopeSummary> {
  if (navScope?.userId === userId && navScope.expires > Date.now()) {
    return navScope.request;
  }
  const entry = {
    userId,
    expires: Date.now() + TEAM_NAV_SCOPE_TTL_MS,
    request: loader(),
  };
  navScope = entry;
  entry.request.catch(() => {
    if (navScope === entry) navScope = undefined;
  });
  return entry.request;
}
