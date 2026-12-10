'use client';
import { useEffect, useState } from 'react';
import type { TeamQuery } from '@/types/team-center';

/** A changed filter hides stale results immediately; late responses cannot overwrite newer ones. */
export function useTeamResource<T>(token: string | undefined, query: TeamQuery, load: (token: string, q: TeamQuery) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const queryKey = JSON.stringify(query);
  const key = JSON.stringify([token, queryKey, revision]);
  const [snapshot, setSnapshot] = useState<{ key: string; data: T | null; error: unknown } | null>(null);
  useEffect(() => {
    if (!token) return;
    let active = true;
    load(token, JSON.parse(queryKey) as TeamQuery).then(data => {
      if (active) setSnapshot({ key, data, error: null });
    }).catch(error => { if (active) setSnapshot({ key, data: null, error }); });
    return () => { active = false; };
  }, [token, queryKey, key, load]);
  const current = snapshot?.key === key ? snapshot : null;
  return { data: current?.data ?? null, error: current?.error, loading: Boolean(token && !current), reload: () => setRevision(v => v + 1) };
}
