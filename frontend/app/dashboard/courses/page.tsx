import { MobileLayout } from "@/components/layout/mobile-layout";
import { MyCoursesView as MobileView } from "@/components/learner/mobile/MyCoursesView";
import { MyCoursesView } from '@/components/learner/MyCoursesView';

export default function MyCoursesPage() {
  return (
    <MobileLayout mobile={<MobileView />}>
      <MyCoursesView />
    </MobileLayout>
  );
}
