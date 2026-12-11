import { Suspense } from "react";
import { PageLoading } from "@/components/ui/loading";
import { AssessmentsCenterView } from "@/components/learner/AssessmentsCenterView";

export default function AssessmentsCenterPage() {
  return (
    <Suspense fallback={<PageLoading variant="dashboard" />}>
      <AssessmentsCenterView />
    </Suspense>
  );
}
