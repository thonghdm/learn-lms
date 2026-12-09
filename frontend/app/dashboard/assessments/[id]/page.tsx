import { AssessmentTakerView } from '@/components/learner/AssessmentTakerView';

export default async function LearnerAssessmentTakePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AssessmentTakerView assessmentId={id} />;
}
