import { Badge } from '@/components/ui/badge';
import { useLocale } from '@/lib/i18n/use-locale';
import type { LearnerMyProgramItem } from '@/types/learner-dashboard';

export function ProgramWaitingBadge({ waiting }: Pick<LearnerMyProgramItem, 'waiting'>) {
  const { t } = useLocale();
  if (!waiting) return null;
  const { catalog, courseHistory } = t.learningCenter;
  return (
    <Badge dot variant='warning'>
      {waiting === 'APPROVAL' ? catalog.pendingApprovalBadge : courseHistory.waitingAssignment}
    </Badge>
  );
}
