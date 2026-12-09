'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, ClipboardCheck, Clock3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLocale } from '@/lib/i18n/use-locale';
import type { AssessmentStatus, LearnerDashboard } from '@/types/learner-dashboard';
import { LearnerPagination } from './LearnerPagination';

export function LearnerAssessmentsCard({
  dashboard,
  compact = false,
}: {
  dashboard: LearnerDashboard;
  compact?: boolean;
}) {
  const { t, intlTag } = useLocale();
  const d = t.learningCenter;
  const [page, setPage] = useState(1);
  const pageSize = compact ? 5 : 6;
  const totalPages = Math.max(1, Math.ceil(dashboard.assessments.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const assessments = dashboard.assessments.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <Card id='assessments' className='scroll-mt-28'>
      <CardHeader className='space-y-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <CardTitle className='flex items-center gap-2 text-base'>
            <ClipboardCheck aria-hidden='true' className='size-4 text-primary' />
            {d.assessments.title}
          </CardTitle>
          <Link
            href='/dashboard/assessments'
            className='inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline'
          >
            {d.assessments.goToPage}
            <ArrowRight aria-hidden='true' className='size-3.5' />
          </Link>
        </div>
        {!compact ? (
          <p className='text-sm leading-6 text-muted-foreground'>{d.assessments.description}</p>
        ) : null}
      </CardHeader>
      <CardContent>
        {assessments.length === 0 ? (
          <p className='rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground'>
            {d.assessments.empty}
          </p>
        ) : (
          <div className='max-h-[24rem] divide-y overflow-y-auto rounded-xl border pr-1'>
            {assessments.map((assessment) => (
              <AssessmentRow key={assessment.id} assessment={assessment} intlTag={intlTag} compact={compact} />
            ))}
          </div>
        )}
        <LearnerPagination page={currentPage} totalPages={totalPages} onPageChange={setPage} ariaLabel={d.assessments.pagination} />
      </CardContent>
    </Card>
  );
}

function AssessmentRow({
  assessment,
  intlTag,
  compact,
}: {
  assessment: LearnerDashboard['assessments'][number];
  intlTag: string;
  compact: boolean;
}) {
  const { t } = useLocale();
  const d = t.learningCenter;
  const status = statusCopy(assessment.status, d.assessments);
  return (
    <article className={compact ? 'flex items-start justify-between gap-2.5 px-3.5 py-3 transition-colors hover:bg-muted/40' : 'grid gap-3 px-4 py-4 transition-colors hover:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center'}>
      <div className='min-w-0 space-y-1'>
        <h3 className='truncate text-sm font-medium text-foreground'>{assessment.title}</h3>
        <p className='truncate text-xs text-muted-foreground'>{assessment.courseTitle ?? d.common.course}</p>
        <div className='flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground'>
          {assessment.bestScore !== null ? <span>{d.assessments.score(assessment.bestScore)}</span> : null}
          {assessment.graded ? <span>{d.assessments.passScore(assessment.passScore)}</span> : null}
          {assessment.availableFrom ? (
            <span>
              <Clock3 aria-hidden='true' className='mr-1 inline size-3' />
              {d.assessments.available}: {new Intl.DateTimeFormat(intlTag, { dateStyle: 'medium' }).format(new Date(assessment.availableFrom))}
            </span>
          ) : null}
        </div>
      </div>
      <div className='flex shrink-0 items-center gap-1.5'>
        <Badge variant={status.variant}>{status.label}</Badge>
        {assessment.courseId ? (
          <Button asChild variant='ghost' size='icon-sm'>
            <Link href={`/courses/${assessment.courseId}`} aria-label={`${d.assessments.openCourse}: ${assessment.title}`}>
              <ArrowUpRight aria-hidden='true' />
            </Link>
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function statusCopy(status: AssessmentStatus, d: ReturnType<typeof useLocale>['t']['learningCenter']['assessments']) {
  if (status === 'PASSED') return { label: d.passed, variant: 'success' as const };
  if (status === 'FAILED') return { label: d.failed, variant: 'destructive' as const };
  if (status === 'SCHEDULED') return { label: d.scheduled, variant: 'secondary' as const };
  if (status === 'IN_PROGRESS') return { label: d.inProgress, variant: 'warning' as const };
  return { label: d.notStarted, variant: 'outline' as const };
}

