import { MobileLayout } from "@/components/layout/mobile-layout";
import { LearnerDashboardView as MobileView } from "@/components/learner/mobile/LearnerDashboardView";
import { LearnerDashboardView } from '@/components/learner/LearnerDashboardView';

export default function DashboardPage() {
  return (
    <MobileLayout mobile={<MobileView />}>
      <LearnerDashboardView />
    </MobileLayout>
  );
}
