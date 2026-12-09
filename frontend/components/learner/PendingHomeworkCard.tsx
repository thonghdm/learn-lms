'use client';

import Link from 'next/link';
import { ArrowUpRight, CalendarClock, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/lib/i18n/use-locale';
import type { LearnerDashboard } from '@/types/learner-dashboard';

export function PendingHomeworkCard({ dashboard }: { dashboard: LearnerDashboard }) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  if (!dashboard.pendingHomework.length) return null;
  return (
    <Card>
      <CardHeader><CardTitle className='flex items-center gap-2 text-base'><RotateCcw aria-hidden='true' className='size-4 text-warning' />{d.homework.title}</CardTitle></CardHeader>
      <CardContent className='max-h-[20rem] space-y-2.5 overflow-y-auto pr-1'>
        {dashboard.pendingHomework.map((homework) => {
          const effectiveDue = homework.status === 'RETURNED' ? (homework.resubmitDueAt ?? homework.dueAt) : homework.dueAt;
          return <div key={homework.assignmentId} className='flex items-start justify-between gap-3 rounded-xl border p-3'>
          <div className='min-w-0 space-y-1'>
            <div className='flex flex-wrap items-center gap-2'><p className='truncate text-sm font-medium'>{homework.title}</p><Badge variant={homework.status === 'RETURNED' ? 'warning' : 'outline'}>{homework.status === 'RETURNED' ? d.homework.returned : d.homework.notStarted}</Badge></div>
            <p className='truncate text-xs text-muted-foreground'>{homework.courseTitle}</p>
            <p className='text-xs text-muted-foreground'><CalendarClock aria-hidden='true' className='mr-1 inline size-3.5' />{effectiveDue ? `${d.homework.due}: ${new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(new Date(effectiveDue))}` : d.homework.noDueDate}</p>
          </div>
          <Button asChild variant='ghost' size='icon-sm'><Link href={`/courses/${homework.courseId}#course-homework-heading`} aria-label={`${d.homework.openCourse}: ${homework.title}`}><ArrowUpRight aria-hidden='true' /></Link></Button>
        </div>;
        })}
      </CardContent>
    </Card>
  );
}
