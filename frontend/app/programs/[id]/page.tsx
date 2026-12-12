import { MobileLayout } from "@/components/layout/mobile-layout";
import { ProgramDetailView as MobileView } from "@/components/learner/mobile/ProgramDetailView";
import { ProgramDetailView } from '@/components/learner/ProgramDetailView';

export default async function ProgramDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <MobileLayout mobile={<MobileView programId={id} />}>
      <ProgramDetailView programId={id} />
    </MobileLayout>
  );
}
