import { MobileLayout } from "@/components/layout/mobile-layout";
import { NotificationsCenterView as MobileView } from "@/components/learner/mobile/NotificationsCenterView";
import { NotificationsCenterView } from '@/components/learner/NotificationsCenterView';

export default function NotificationsCenterPage() {
  return (
    <MobileLayout mobile={<MobileView />}>
      <NotificationsCenterView />
    </MobileLayout>
  );
}
