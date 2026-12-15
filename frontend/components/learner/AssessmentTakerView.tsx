"use client";

import { useSession } from "next-auth/react";

import { LoadingOverlay } from "@/components/ui/loading";
import { AlertTriangle } from "lucide-react";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingRegion, Skeleton } from "@/components/ui/skeleton";
import { LearningCenterShell } from "@/components/learner/LearningCenterShell";
import { AssessmentLobby } from "@/components/learner/assessment/AssessmentLobby";
import { AssessmentResultView } from "@/components/learner/assessment/AssessmentResultView";
import { useExamSession } from "./assessment/useExamSession";
import { ExamRoomHeader } from "./assessment/ExamRoomHeader";
import { ExamQuestionPages } from "./assessment/ExamQuestionPages";
import { ExamDesktopNavigator } from "./assessment/ExamDesktopNavigator";
import { ExamMobileControls } from "./assessment/ExamMobileControls";
import { ExamRoomDialogs } from "./assessment/ExamRoomDialogs";

interface AssessmentTakerViewProps {
  assessmentId: string;
}

export function AssessmentTakerView({
  assessmentId,
}: AssessmentTakerViewProps) {
  const { data } = useSession();
  return (
    <AccountView
      key={JSON.stringify([data?.user?.id, assessmentId])}
      assessmentId={assessmentId}
    />
  );
}

function AccountView({ assessmentId }: AssessmentTakerViewProps) {
  const exam = useExamSession(assessmentId);
  const {
    sessionStatus,
    d,
    a,
    ex,
    detail,
    loading,
    error,
    phase,
    setPhase,
    existingDraft,
    nowMs,
    starting,
    submitting,
    result,
    setResult,
    elapsedSeconds,
    loadingAttemptId,
    load,
    deadlineInfo,
    beginFreshExam,
    resumeDraftExam,
    discardDraft,
    handleReviewAttempt,
  } = exam;

  if (sessionStatus === "loading" || (loading && !detail)) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 space-y-6 py-8">
          <LoadingRegion label={d.common.loading}>
            <Skeleton className="h-6 w-32" />
            <Skeleton className="mt-3 h-40 rounded-xl" />
            <Skeleton className="mt-4 h-72 rounded-xl" />
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error || !detail) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className="container-page flex-1 py-10">
          <ErrorState
            title={a.title}
            message={d.common.loadError}
            onRetry={load}
            retryLabel={d.common.retry}
          />
        </main>
      </LearningCenterShell>
    );
  }

  if (phase === "lobby") {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main id="main-content" className="flex-1">
          <AssessmentLobby
            detail={detail}
            existingDraft={existingDraft}
            referenceNowMs={nowMs}
            loadingAttemptId={loadingAttemptId}
            starting={starting}
            onStartExam={beginFreshExam}
            onResumeDraft={resumeDraftExam}
            onDiscardDraft={discardDraft}
            onReviewAttempt={handleReviewAttempt}
          />
          <LoadingOverlay
            open={submitting}
            scope="fullscreen"
            blocking
            label={a.submittingTest}
          />
        </main>
      </LearningCenterShell>
    );
  }

  if (phase === "result" && result) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main id="main-content" className="flex-1">
          <AssessmentResultView
            detail={detail}
            result={result}
            elapsedSeconds={elapsedSeconds}
            loadingAttemptId={loadingAttemptId}
            starting={starting}
            onRetake={beginFreshExam}
            onBackToOverview={() => {
              setPhase("lobby");
              setResult(null);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            onReviewAttempt={handleReviewAttempt}
          />
        </main>
      </LearningCenterShell>
    );
  }

  const activeExam = { ...exam, detail };

  return (
    <div className="flex flex-1 flex-col bg-background">
      <ExamRoomHeader {...activeExam} />
      <main id="main-content" className="flex-1 pb-24 lg:pb-10">
        <div className="container-page max-w-6xl space-y-5 py-6">
          {deadlineInfo.cappedByDueAt && detail.timeLimitMinutes ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-warning/35 bg-warning-soft/45 px-4 py-2.5 text-xs font-medium text-warning">
              <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
              <span>{ex.deadlineCappedNotice}</span>
            </div>
          ) : null}

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <ExamQuestionPages {...activeExam} />
            <ExamDesktopNavigator {...activeExam} />
          </div>
        </div>
      </main>
      <ExamMobileControls {...activeExam} />
      <ExamRoomDialogs {...activeExam} />
    </div>
  );
}
