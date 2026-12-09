'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { fetchLearnerDashboard } from '@/lib/api';
import type { LearnerDashboard } from '@/types/learner-dashboard';

export function useLearnerDashboard() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [dashboard, setDashboard] = useState<LearnerDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDashboard(await fetchLearnerDashboard());
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      router.replace('/auth/signin');
    }
  }, [router, sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== 'authenticated') return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  return {
    session,
    sessionStatus,
    dashboard,
    loading: sessionStatus === 'loading' || loading,
    error,
    reload: load,
  };
}
