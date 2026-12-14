"use client";

import { useState } from "react";
import type { useSession } from "next-auth/react";
import { useAsyncResource } from "@/hooks/useAsyncResource";
import { useSafeMutation } from "@/hooks/useAsyncLifecycle";
import { enrollInLearnerProgram, fetchLearnerProgramDetail } from "@/lib/api";

export function useProgramRegistration(
  programId: string,
  sessionStatus: ReturnType<typeof useSession>["status"],
) {
  const {
    data: program,
    loading,
    isRefreshing,
    backgroundError,
    reload,
    error,
  } = useAsyncResource(
    (signal) => fetchLearnerProgramDetail(programId, signal),
    [programId, sessionStatus],
    { enabled: sessionStatus !== "loading", preserveDataOnError: true },
  );
  const [notice, setNotice] = useState<"ENROLLED" | "PENDING" | null>(null);
  const needsCourseApprovalOrAssignment = program?.courses.some(
    (course) =>
      !course.enrolled &&
      (course.enrollmentMode === "APPROVAL_REQUIRED" ||
        course.enrollmentMode === "ASSIGNED_ONLY"),
  );
  const canApplyCourseRegistration = program?.courses.some(
    (course) => !course.enrolled && !course.pendingApproval && course.enrollmentMode !== "ASSIGNED_ONLY",
  );

  const { pending: enrolling, run: enroll } = useSafeMutation(async () => {
    setNotice(null);
    try {
      const result = await enrollInLearnerProgram(programId);
      setNotice(result.status);
    } finally {
      reload();
    }
  });

  return {
    program,
    loading,
    isRefreshing,
    backgroundError,
    reload,
    error,
    notice,
    needsCourseApprovalOrAssignment,
    canApplyCourseRegistration,
    enrolling,
    enroll,
  };
}
