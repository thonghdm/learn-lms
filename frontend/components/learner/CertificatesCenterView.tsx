'use client';

import Link from 'next/link';
import { Award, ArrowRight, ExternalLink, Play } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Progress } from '@/components/ui/progress';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { CourseCover } from '@/components/courses/course-cover';
import { useLocale } from '@/lib/i18n/use-locale';
import { LearningCenterShell } from './LearningCenterShell';
import { useLearnerDashboard } from './useLearnerDashboard';

export function CertificatesCenterView() {
  const { dashboard, loading, error, reload } = useLearnerDashboard();
  const { t } = useLocale();
  const d = t.learningCenter;

  if (loading) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 space-y-6 py-8'>
          <LoadingRegion label={d.common.loading}>
            <Skeleton className='h-8 w-56' />
            <div className='mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className='h-56 rounded-xl' />
              ))}
            </div>
          </LoadingRegion>
        </main>
      </LearningCenterShell>
    );
  }

  if (error || !dashboard) {
    return (
      <LearningCenterShell unreadNotifications={0}>
        <main className='container-page flex-1 py-10'>
          <ErrorState title={d.certificates.title} message={d.common.loadError} onRetry={reload} retryLabel={d.common.retry} />
        </main>
      </LearningCenterShell>
    );
  }

  const earned = dashboard.courseHistory.filter((course) => course.status === 'COMPLETED');
  const inProgress = dashboard.courseHistory.filter((course) => course.status === 'IN_PROGRESS');

  return (
    <LearningCenterShell unreadNotifications={dashboard.unreadNotifications}>
      <main id='main-content' className='flex-1'>
        <div className='container-page space-y-7 py-7 sm:py-8'>
          <header className='flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between'>
            <div className='space-y-1'>
              <h1 className='text-2xl font-bold tracking-tight text-foreground'>{d.certificates.title}</h1>
              <p className='text-sm text-muted-foreground'>{d.certificates.description}</p>
            </div>
            <Badge variant='success' className='w-fit px-3 py-1 text-xs'>
              <Award aria-hidden='true' className='mr-1.5 size-3.5' />
              {d.certificates.earnedCount(earned.length)}
            </Badge>
          </header>

          {/* Earned Certificates */}
          <section className='space-y-3'>
            <h2 className='text-base font-semibold text-foreground'>{d.certificates.earnedSection}</h2>
            {earned.length === 0 ? (
              <Card>
                <CardContent className='flex flex-col items-center gap-3 py-14 text-center'>
                  <span className='flex size-12 items-center justify-center rounded-2xl bg-accent text-primary'>
                    <Award aria-hidden='true' className='size-6' />
                  </span>
                  <p className='max-w-md text-sm text-muted-foreground'>{d.certificates.emptyEarned}</p>
                  <Button asChild size='sm' variant='outline'>
                    <Link href='/courses'>
                      {d.certificates.browseCourses}
                      <ArrowRight aria-hidden='true' className='size-4' />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
                {earned.map((course) => (
                  <Card key={course.courseId} className='group overflow-hidden rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md'>
                    <div className='relative overflow-hidden bg-muted'>
                      <CourseCover src={course.imageUrl} title={course.title} alt='' className='aspect-[16/10] transition-transform duration-300 group-hover:scale-[1.03]' />
                      <span className='absolute top-2.5 left-2.5 inline-flex items-center rounded-full bg-success/90 px-2.5 py-0.5 text-[11px] font-semibold text-success-foreground backdrop-blur-md shadow-xs'>
                        {d.common.statusCompleted}
                      </span>
                    </div>
                    <CardContent className='space-y-3 p-4'>
                      <h3 className='line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold text-foreground'>{course.title}</h3>
                      <Button asChild size='sm' variant='outline' className='w-full border-primary/30 text-primary hover:bg-primary hover:text-primary-foreground'>
                        <Link href={`/courses/${course.courseId}/certificate`}>
                          <Award aria-hidden='true' />
                          {d.courseHistory.certificate}
                          <ExternalLink aria-hidden='true' className='size-3.5' />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* In-progress Courses */}
          {inProgress.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className='text-base'>{d.certificates.inProgressSection}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className='max-h-[22rem] divide-y overflow-y-auto rounded-xl border pr-1'>
                  {inProgress.map((course) => (
                    <div key={course.courseId} className='flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between'>
                      <div className='min-w-0 flex-1 space-y-1.5'>
                        <p className='truncate text-sm font-medium text-foreground'>{course.title}</p>
                        <div className='flex items-center gap-3'>
                          <Progress value={course.progress} aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`} className='h-1.5 max-w-xs flex-1' />
                          <span className='text-xs tabular-nums text-muted-foreground'>{course.progress}%</span>
                        </div>
                      </div>
                      <Button asChild size='sm' variant='outline' className='shrink-0'>
                        <Link href={course.nextLessonId ? `/courses/${course.courseId}/lessons/${course.nextLessonId}` : `/courses/${course.courseId}`}>
                          <Play aria-hidden='true' />
                          {d.courseHistory.continue}
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </main>
    </LearningCenterShell>
  );
}
