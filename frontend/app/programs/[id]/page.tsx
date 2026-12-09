import { ProgramDetailView } from '@/components/learner/ProgramDetailView';

export default async function ProgramDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ProgramDetailView programId={id} />;
}
