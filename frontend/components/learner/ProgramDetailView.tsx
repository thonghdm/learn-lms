'use client';

import { useState } from 'react';
import { ButtonLoading, InlineLoading } from '@/components/ui/loading';
import { useAsyncResource } from '@/hooks/useAsyncResource';
import { useSafeMutation } from '@/hooks/useAsyncLifecycle';
import { getLocalizedApiError } from '@/lib/api-error';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Layers,
  Lock,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Progress } from '@/components/ui/progress';
import { SafeRichText } from '@/components/ui/safe-rich-text';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { CourseCover } from '@/components/courses/course-cover';
import { MainNav } from '@/components/layout/main-nav';
import { LearningCenterShell } from '@/components/learner/LearningCenterShell';
import { enrollInLearnerProgram, fetchLearnerProgramDetail } from '@/lib/api';
import { stripHtmlToText } from '@/lib/html-text';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';

export function ProgramDetailView({ programId }: { programId: string }) {
  const { status: sessionStatus } = useSession();
  const { t } = useLocale();
  const d = t.learningCenter;
  const c = d.catalog;

  const { data: program, loading, isRefreshing, backgroundError, reload, error } = useAsyncResource(
    (signal) => fetchLearnerProgramDetail(programId, signal),
    [programId, sessionStatus],
    { enabled: sessionStatus !== 'loading', preserveDataOnError: true },
  );
  const [notice, setNotice] = useState<'ENROLLED' | 'PENDING' | null>(null);
  const needsCourseApprovalOrAssignment = program?.courses.some((course) =>
    !course.enrolled && (course.enrollmentMode === 'APPROVAL_REQUIRED' || course.enrollmentMode === 'ASSIGNED_ONLY'),
  );
  const canApplyCourseRegistration = program?.courses.some((course) =>
    !course.enrolled && course.enrollmentMode !== 'ASSIGNED_ONLY',
  );

  const { pending: enrolling, run: enroll } = useSafeMutation(async () => {
    const result = await enrollInLearnerProgram(programId);
    setNotice(result.status);
    reload();
  });

  const body = sessionStatus === 'loading' || (loading && !program) ? (
    <main className='container-page flex-1 space-y-6 py-8'>
      <LoadingRegion label={d.common.loading}>
        <Skeleton className='h-56 rounded-xl' />
        <Skeleton className='mt-6 h-80 rounded-xl' />
      </LoadingRegion>
    </main>
  ) : error || !program ? (
    <main className='container-page flex-1 py-10'>
      <ErrorState title={c.programBadge} message={c.loadError} onRetry={reload} retryLabel={d.common.retry} />
    </main>
  ) : (
    <main aria-busy={isRefreshing} id='main-content' className='flex-1'>
      <div className='container-page space-y-6 py-4 sm:py-8'>
        <InlineLoading active={isRefreshing} />
        {backgroundError ? (
          <ErrorState message={getLocalizedApiError(backgroundError, t)} onRetry={reload} />
        ) : null}
        <Link
          href={sessionStatus === 'authenticated' ? '/dashboard/courses' : '/courses'}
          className='inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground'
        >
          <ArrowLeft aria-hidden='true' className='size-4' />
          {sessionStatus === 'authenticated' ? d.nav.courses : c.title}
        </Link>

        {/* Program Hero */}
        <Card className='overflow-hidden rounded-xl'>
          <div className='grid gap-3 p-4 sm:gap-6 sm:p-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-center'>
            <CourseCover
              src={program.coverUrl}
              title={program.title}
              alt=''
              className='aspect-[4/3] w-24 rounded-xl lg:aspect-[16/10] lg:w-full'
            />
            <div className='min-w-0 space-y-4'>
              <div className='flex flex-wrap items-center gap-2'>
                <Badge variant='default' className='gap-1'>
                  <Layers aria-hidden='true' className='size-3' />
                  {c.programBadge}
                </Badge>
                {program.code ? <Badge variant='outline'>{program.code}</Badge> : null}
                {program.staged ? <Badge variant='secondary'>{c.stagedBadge}</Badge> : null}
                {program.enrollmentMode === 'APPROVAL_REQUIRED' && program.requestStatus !== 'APPROVED' && !program.enrolled ? (
                  <Badge variant='warning'>{c.approvalRequiredBadge}</Badge>
                ) : program.enrollmentMode === 'ASSIGNED_ONLY' && !program.enrolled ? (
                  <Badge variant='outline'>{c.assignedOnlyBadge}</Badge>
                ) : null}
                {program.completed ? (
                  <Badge variant='success'>{d.common.statusCompleted}</Badge>
                ) : program.enrolled ? (
                  <Badge variant='success'>{c.enrolledBadge}</Badge>
                ) : program.requestStatus === 'PENDING' ? (
                  <Badge variant='warning'>{c.pendingApprovalBadge}</Badge>
                ) : program.requestStatus === 'REJECTED' ? (
                  <Badge variant='destructive'>{c.rejectedBadge}</Badge>
                ) : null}
              </div>

              <div className='space-y-2'>
                <h1 title={program.title} className='line-clamp-3 text-xl font-semibold tracking-tight text-foreground sm:text-3xl'>
                  {program.title}
                </h1>
              </div>

              <div className='flex flex-wrap items-center gap-4 text-xs text-muted-foreground'>
                <span className='inline-flex items-center gap-1.5 font-medium text-foreground'>
                  <BookOpen aria-hidden='true' className='size-4 text-muted-foreground' />
                  {c.coursesInProgram(program.courseCount)}
                </span>
                {sessionStatus === 'authenticated' && program.enrolledCourseCount > 0 ? (
                  <div className='flex min-w-[14rem] flex-1 flex-wrap items-center gap-2.5'>
                    <Progress
                      value={program.progress}
                      aria-label={`${program.title} ${d.common.progressLabel(program.progress)}`}
                      className='h-2 max-w-xs flex-1'
                    />
                    <span className='font-semibold tabular-nums text-foreground'>
                      {program.progress}%
                    </span>
                    <span className='tabular-nums text-muted-foreground'>
                      ({c.requiredProgress(program.completion.requiredCompleted, program.completion.requiredTotal)}
                      {program.completion.electiveRequired > 0
                        ? ` · ${c.electiveProgress(program.completion.electiveCompleted, program.completion.electiveRequired)}`
                        : ''})
                    </span>
                  </div>
                ) : null}
              </div>

              {notice === 'ENROLLED' && program.enrolled ? (
                <p className='inline-flex items-center gap-1.5 text-sm font-medium text-success'>
                  <CheckCircle2 aria-hidden='true' className='size-4' />
                  {c.enrollSuccess}
                </p>
              ) : (notice === 'ENROLLED' || program.requestStatus === 'APPROVED') && needsCourseApprovalOrAssignment ? (
                <p className='text-sm text-muted-foreground' role='status'>
                  {c.programCoursePolicyNotice}
                </p>
              ) : notice === 'PENDING' ? (
                <p className='inline-flex items-center gap-1.5 text-sm font-medium text-warning'>
                  <CheckCircle2 aria-hidden='true' className='size-4' />
                  {c.requestSent}
                </p>
              ) : null}

              <div className='flex flex-wrap items-center gap-3 pt-1'>
                {sessionStatus !== 'authenticated' ? (
                  program.enrollmentMode === 'ASSIGNED_ONLY' ? (
                    <p className='inline-flex items-center gap-1.5 text-sm text-muted-foreground'>
                      <Lock aria-hidden='true' className='size-4' />
                      {c.assignedOnlyNotice}
                    </p>
                  ) : (
                    <Button asChild>
                      <Link href='/auth/signin'>{c.signInToEnroll}</Link>
                    </Button>
                  )
                ) : program.enrolled || (program.requestStatus === 'APPROVED' && !canApplyCourseRegistration) ? null : program.enrollmentMode === 'ASSIGNED_ONLY' ? (
                  <p className='inline-flex items-center gap-1.5 text-sm text-muted-foreground'>
                    <Lock aria-hidden='true' className='size-4' />
                    {c.assignedOnlyNotice}
                  </p>
                ) : program.requestStatus === 'PENDING' ? (
                  <Button type='button' variant='outline' disabled>
                    {c.pendingApprovalBadge}
                  </Button>
                ) : (
                  <ButtonLoading type='button' disabled={isRefreshing} loading={enrolling} loadingText={c.enrolling}
                    onClick={() => void enroll().catch((error) => toast.error(getLocalizedApiError(error, t, { fallback: t.courseDetail.enrollError })))}>
                    {program.enrollmentMode === 'APPROVAL_REQUIRED' && program.requestStatus !== 'APPROVED'
                        ? c.requestEnroll
                        : c.enrollProgram}
                    <ArrowRight aria-hidden='true' className='size-4' />
                  </ButtonLoading>
                )}
              </div>
                {program.description ? (
                  <SafeRichText
                    html={program.description}
                    className='text-sm text-muted-foreground'
                  />
                ) : null}
            </div>
          </div>
        </Card>

        {/* Courses in Program */}
        <section className='space-y-3'>
          <div className='flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between'>
            <h2 className='text-lg font-semibold text-foreground'>
              {c.programCoursesHeading} ({program.courses.length})
            </h2>
            {program.staged ? (
              <p className='inline-flex items-center gap-1.5 rounded-lg border border-warning/30 bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning'>
                <Lock aria-hidden='true' className='size-3.5 shrink-0' />
                <span>{c.stagedNotice}</span>
              </p>
            ) : null}
          </div>
          <Card className='overflow-hidden rounded-xl'>
            <CardContent className='divide-y p-0'>
              {program.courses.map((course, idx) => {
                const completed = course.status === 'COMPLETED';
                const locked = course.locked;
                const href =
                  course.enrolled && course.nextLessonId && !completed
                    ? `/courses/${course.courseId}/lessons/${course.nextLessonId}`
                    : `/courses/${course.courseId}`;
                const plainDesc = stripHtmlToText(course.description);
                return (
                  <div
                    key={course.courseId}
                    className={cn(
                      'grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3 p-3 sm:flex sm:p-4',
                      locked && 'bg-muted/30',
                    )}
                  >
                    <div className='relative flex items-center gap-3'>
                      <span
                        className={cn(
                          'absolute -top-2 -left-2 z-10 flex size-7 shrink-0 sm:static items-center justify-center rounded-full text-xs font-bold tabular-nums',
                          locked
                            ? 'bg-muted text-muted-foreground'
                            : completed
                              ? 'bg-success-soft text-success'
                              : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {locked ? (
                          <Lock aria-hidden='true' className='size-3.5' />
                        ) : completed ? (
                          <CheckCircle2 aria-hidden='true' className='size-4' />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <div className='relative shrink-0'>
                        <CourseCover
                          src={course.imageUrl}
                          title={course.title}
                          alt=''
                          className={cn('aspect-[4/3] w-16 sm:w-20 rounded-lg', locked && 'grayscale')}
                        />
                      </div>
                    </div>
                    <div className='min-w-0 flex-1 space-y-1.5'>
                      <div className='flex flex-wrap items-center gap-2'>
                        <h3 title={course.title} className={cn('line-clamp-2 text-sm font-semibold', locked ? 'text-muted-foreground' : 'text-foreground')}>
                          {course.title}
                        </h3>
                        <Badge variant={course.isRequired ? 'secondary' : 'outline'}>
                          {course.isRequired ? c.requiredCourse : c.electiveCourse}
                        </Badge>
                        {!course.enrolled && course.enrollmentMode === 'APPROVAL_REQUIRED' ? (
                          <Badge variant='warning'>{c.approvalRequiredBadge}</Badge>
                        ) : !course.enrolled && course.enrollmentMode === 'ASSIGNED_ONLY' ? (
                          <Badge variant='outline'>{c.assignedOnlyBadge}</Badge>
                        ) : null}
                        {locked ? (
                          <Badge variant='outline' className='gap-1 border-warning/40 text-warning'>
                            <Lock aria-hidden='true' className='size-3' />
                            {c.lockedBadge}
                          </Badge>
                        ) : course.enrolled ? (
                          <Badge variant={completed ? 'success' : 'outline'}>
                            {completed
                              ? d.common.statusCompleted
                              : course.status === 'IN_PROGRESS'
                                ? d.common.statusInProgress
                                : d.common.statusNotStarted}
                          </Badge>
                        ) : null}
                      </div>
                      {locked && course.lockedByCourseTitle ? (
                        <p className='inline-flex items-center gap-1.5 text-xs font-medium text-warning'>
                          <Lock aria-hidden='true' className='size-3 shrink-0' />
                          <span>{c.unlockAfter(course.lockedByCourseTitle)}</span>
                        </p>
                      ) : plainDesc ? (
                        <p className='line-clamp-1 text-xs text-muted-foreground'>{plainDesc}</p>
                      ) : null}
                      {!locked && course.enrolled ? (
                        <div className='flex items-center gap-3'>
                          <Progress
                            value={course.progress}
                            aria-label={`${course.title} ${d.common.progressLabel(course.progress)}`}
                            className='h-1.5 max-w-xs flex-1'
                          />
                          <span className='text-xs tabular-nums text-muted-foreground'>
                            {course.progress}% · {d.courseHistory.lessons(course.completedLessonCount, course.lessonCount)}
                          </span>
                        </div>
                      ) : (
                        <p className='text-xs text-muted-foreground'>
                          {c.lessonsCount(course.lessonCount)}
                        </p>
                      )}
                    </div>
                    <div className='col-span-2 flex shrink-0 items-center justify-end'>
                      {locked ? (
                        <Button
                          type='button'
                          size='sm'
                          variant='outline'
                          disabled
                          className='h-auto min-h-9 whitespace-normal'
                        >
                          <Lock aria-hidden='true' className='size-3.5' />
                          <span>{c.lockedBadge}</span>
                        </Button>
                      ) : (
                        <Button asChild size='sm' variant={completed ? 'outline' : 'secondary'} className='h-auto min-h-9 whitespace-normal'>
                          <Link href={href}>
                            {completed ? (
                              <RotateCcw aria-hidden='true' className='size-3.5' />
                            ) : (
                              <Play aria-hidden='true' className='size-3.5' />
                            )}
                            <span>
                              {!course.enrolled
                                ? c.viewCourse
                                : completed
                                  ? d.courseHistory.review
                                  : course.progress > 0
                                    ? d.courseHistory.continue
                                    : d.courseHistory.start}
                            </span>
                          </Link>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>
      </div>
    </main>
  );

  if (sessionStatus === 'authenticated') {
    return <LearningCenterShell unreadNotifications={0}>{body}</LearningCenterShell>;
  }

  return (
    <div className='flex flex-1 flex-col bg-background'>
      <MainNav />
      {body}
    </div>
  );
}
