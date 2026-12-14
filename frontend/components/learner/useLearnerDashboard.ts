"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { fetchLearnerDashboard, fetchLearnerMyCourses } from "@/lib/api";
import { isCanceledError } from "@/lib/api-error";
import type { LearnerMyProgramItem } from "@/types/learner-dashboard";
import { useAsyncResource } from "@/hooks/useAsyncResource";

export function useLearnerDashboard() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id ?? null;
  const accessToken = session?.accessToken ?? null;
  const { data, loading, error, reload } = useAsyncResource(
    async (signal) => {
      const [dashboard, programsResponse] = await Promise.all([
        fetchLearnerDashboard(signal),
        fetchLearnerMyCourses({ kind: "program", page: 1, pageSize: 6 }, signal).catch(
          (err) => {
            if (isCanceledError(err)) throw err;
            return null;
          },
        ),
      ]);
      return {
        dashboard,
        programs: programsResponse
          ? programsResponse.items.filter(
              (item): item is LearnerMyProgramItem => item.kind === "program",
            )
          : [],
        programsTotal: programsResponse?.counts.programsTotal ?? 0,
      };
    },
    [userId, accessToken],
    { enabled: sessionStatus === "authenticated" && Boolean(accessToken) },
  );

  useEffect(() => {
    if (sessionStatus === "unauthenticated") {
      router.replace("/auth/signin");
    }
  }, [router, sessionStatus]);

  return {
    session,
    sessionStatus,
    dashboard: data?.dashboard ?? null,
    programs: data?.programs ?? [],
    programsTotal: data?.programsTotal ?? 0,
    loading: sessionStatus === "loading" || loading,
    error,
    reload,
  };
}
