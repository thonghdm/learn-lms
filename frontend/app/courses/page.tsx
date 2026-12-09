import { Metadata } from 'next';
import { RegistrationCenterView } from '@/components/learner/RegistrationCenterView';

export const metadata: Metadata = {
  title: 'Courses',
  description: "Browse all available courses on the Let's Learn platform",
};

export default function CoursesPage() {
  return <RegistrationCenterView />;
}
