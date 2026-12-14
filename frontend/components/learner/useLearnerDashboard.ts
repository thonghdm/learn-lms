"use client";

import { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { fetchLearnerDashboard, fetchLearnerMyCourses } from "@/lib/api";
import type { LearnerMyProgramItem } from "@/types/learner-dashboard";
import { useAsyncResource } from "@/hooks/useAsyncResource";

export function useLearnerDashboard() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id ?? null;
  const accessToken = session?.accessToken ?? null;
  const enabled = sessionStatus === "authenticated" && Boolean(accessToken);

  const dashboardResource = useAsyncResource(fetchLearnerDashboard, [userId], {
    enabled,
  });

  const programsResource = useAsyncResource(
    (signal) =>
      fetchLearnerMyCourses({ kind: "program", page: 1, pageSize: 6 }, signal),
    [userId],
    { enabled, preserveDataOnError: true },
  );

  const reloadDashboard = dashboardResource.reload;
  const reloadPrograms = programsResource.reload;
  const reload = useCallback(() => {
    reloadDashboard();
    reloadPrograms();
  }, [reloadDashboard, reloadPrograms]);

  useEffect(() => {
    if (sessionStatus === "unauthenticated") {
      router.replace("/auth/signin");
    }
  }, [router, sessionStatus]);

  return {
    session,
    sessionStatus,
    dashboard: dashboardResource.data ?? null,
    programs: programsResource.data
      ? programsResource.data.items.filter(
          (item): item is LearnerMyProgramItem => item.kind === "program",
        )
      : [],
    programsTotal: programsResource.data
      ? programsResource.data.counts.programsTotal
      : null,
    programsLoading: programsResource.loading,
    programsError: Boolean(
      programsResource.error || programsResource.backgroundError,
    ),
    reloadPrograms,
    loading: sessionStatus === "loading" || dashboardResource.loading,
    error: dashboardResource.error,
    reload,
  };
}
