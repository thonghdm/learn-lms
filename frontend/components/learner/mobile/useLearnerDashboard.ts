"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { fetchLearnerDashboard } from "@/lib/api";
import { useAsyncResource } from "@/hooks/useAsyncResource";

export function useLearnerDashboard() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const userId = session?.user?.id ?? null;
  const accessToken = session?.accessToken ?? null;
  const { data, loading, error, reload } = useAsyncResource(
    fetchLearnerDashboard,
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
    dashboard: data ?? null,
    loading: sessionStatus === "loading" || loading,
    error,
    reload,
  };
}
