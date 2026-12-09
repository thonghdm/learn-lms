"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { fetchLearnerDashboard, fetchLearnerMyCourses } from "@/lib/api";
import type {
  LearnerDashboard,
  LearnerMyProgramItem,
} from "@/types/learner-dashboard";

export function useLearnerDashboard() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [dashboard, setDashboard] = useState<LearnerDashboard | null>(null);
  const [programs, setPrograms] = useState<LearnerMyProgramItem[]>([]);
  const [programsTotal, setProgramsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardData, programsRes] = await Promise.all([
        fetchLearnerDashboard(),
        fetchLearnerMyCourses({ kind: "program", page: 1, pageSize: 6 }).catch(
          () => null,
        ),
      ]);
      setDashboard(dashboardData);
      if (programsRes) {
        const list = programsRes.items.filter(
          (item): item is LearnerMyProgramItem => item.kind === "program",
        );
        setPrograms(list);
        setProgramsTotal(programsRes.counts.programsTotal);
      } else {
        setPrograms([]);
        setProgramsTotal(0);
      }
    } catch (loadError) {
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") {
      router.replace("/auth/signin");
    }
  }, [router, sessionStatus]);

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load, sessionStatus]);

  return {
    session,
    sessionStatus,
    dashboard,
    programs,
    programsTotal,
    loading: sessionStatus === "loading" || loading,
    error,
    reload: load,
  };
}
