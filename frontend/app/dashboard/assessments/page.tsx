import { MobileLayout } from "@/components/layout/mobile-layout";
import { AssessmentsCenterView as MobileView } from "@/components/learner/mobile/AssessmentsCenterView";
import { Suspense } from "react";
import { PageLoading } from "@/components/ui/loading";
import { AssessmentsCenterView } from "@/components/learner/AssessmentsCenterView";

export default function AssessmentsCenterPage() {
  return (
    <Suspense fallback={<PageLoading variant="dashboard" />}>
      <MobileLayout mobile={<MobileView />}>
        <AssessmentsCenterView />
      </MobileLayout>
    </Suspense>
  );
}
