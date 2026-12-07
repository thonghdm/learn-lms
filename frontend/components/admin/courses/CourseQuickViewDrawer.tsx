'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Calendar,
  FileText,
  ListVideo,
  Pencil,
  Tag,
  User,
  Users,
  Video,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { Separator } from '@/components/ui/separator';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { getErrorMessage } from '@/components/admin/admin-ui';
import { AdminCoursesDictionary } from '@/lib/i18n/admin-courses';
import api from '@/lib/api';
import { AdminCourseDetail, AdminCourseItem } from '@/types';
import { CourseStatusBadge } from './CourseStatusBadge';
import { CourseThumbnail } from './CourseThumbnail';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function formatDateTime(iso: string, intlTag: string): string {
  return new Intl.DateTimeFormat(intlTag, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function CourseQuickViewDrawer({
  courseId,
  initialCourse,
  open,
  onOpenChange,
  onEdit,
  dict,
  intlTag,
}: {
  courseId: string | null;
  initialCourse: AdminCourseItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit: (course: AdminCourseItem) => void;
  dict: AdminCoursesDictionary;
  intlTag: string;
}) {
  const [detail, setDetail] = useState<AdminCourseDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<AdminCourseDetail>(`/admin/courses/${id}`);
        setDetail(res.data);
      } catch (err) {
        setError(getErrorMessage(err, dict.drawer.loadError));
      } finally {
        setLoading(false);
      }
    },
    [dict.drawer.loadError],
  );

  useEffect(() => {
    if (!open || !courseId) {
      setDetail(null);
      setError(null);
      return;
    }
    void loadDetail(courseId);
  }, [open, courseId, loadDetail]);

  const active = detail ?? initialCourse;
  const authorName = active?.author
    ? [active.author.firstName, active.author.lastName].filter(Boolean).join(' ') ||
      active.author.username
    : dict.table.unassignedInstructor;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent closeLabel={dict.drawer.closeButton}>
        <SheetHeader>
          <div className='flex flex-wrap items-center gap-2'>
            {active ? <CourseStatusBadge status={active.status} dict={dict} /> : null}
            {active?.code ? (
              <span className='inline-flex items-center gap-1 rounded-md border bg-muted/50 px-2 py-0.5 font-mono text-xs text-muted-foreground'>
                <Tag aria-hidden='true' className='size-3' />
                {active.code}
              </span>
            ) : null}
          </div>
          <SheetTitle className='mt-1'>{active?.title || dict.drawer.titleFallback}</SheetTitle>
          <SheetDescription>{dict.drawer.subtitle}</SheetDescription>
        </SheetHeader>

        <div className='flex-1 space-y-6 overflow-y-auto px-6 py-5'>
          {error ? (
            <ErrorState
              title={dict.drawer.loadError}
              message={error}
              onRetry={() => courseId && void loadDetail(courseId)}
            />
          ) : active ? (
            <>
              <CourseThumbnail
                key={active.imageUrl || active.id}
                src={active.imageUrl}
                alt={active.title}
                size='lg'
              />

              <section className='space-y-2'>
                <h3 className='text-xs font-semibold uppercase tracking-wide text-muted-foreground'>
                  {dict.drawer.descriptionHeading}
                </h3>
                <p className='whitespace-pre-line text-sm leading-relaxed text-foreground/90'>
                  {active.description || dict.drawer.noDescription}
                </p>
              </section>

              <Separator />

              <section className='grid grid-cols-2 gap-4 text-sm'>
                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <User aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.instructor}
                  </p>
                  <p className='font-medium text-foreground'>{authorName}</p>
                </div>

                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <Tag aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.price}
                  </p>
                  <p className='font-medium tabular-nums text-foreground'>
                    {active.price > 0 ? currency.format(active.price) : dict.table.free}
                  </p>
                </div>

                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <BookOpen aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.lessons}
                  </p>
                  <p className='font-medium tabular-nums text-foreground'>
                    {dict.table.lessonsCount(active._count?.lessons ?? detail?.lessons.length ?? 0)}
                  </p>
                </div>

                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <Users aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.learners}
                  </p>
                  <p className='font-medium tabular-nums text-foreground'>
                    {dict.table.learnersCount(active._count?.enrollments ?? 0)}
                  </p>
                </div>

                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <Calendar aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.createdAt}
                  </p>
                  <p className='text-foreground'>{formatDateTime(active.createdAt, intlTag)}</p>
                </div>

                <div className='space-y-1'>
                  <p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
                    <Calendar aria-hidden='true' className='size-3.5' />
                    {dict.drawer.metadata.updatedAt}
                  </p>
                  <p className='text-foreground'>{formatDateTime(active.updatedAt, intlTag)}</p>
                </div>
              </section>

              <Separator />

              <section className='space-y-3'>
                <div className='flex items-center justify-between'>
                  <h3 className='text-xs font-semibold uppercase tracking-wide text-muted-foreground'>
                    {dict.drawer.lessonsHeading(detail?.lessons.length ?? active._count?.lessons ?? 0)}
                  </h3>
                </div>

                {loading && !detail ? (
                  <div className='space-y-2'>
                    <Skeleton className='h-10 w-full' />
                    <Skeleton className='h-10 w-full' />
                    <Skeleton className='h-10 w-full' />
                  </div>
                ) : detail && detail.lessons.length > 0 ? (
                  <ol className='divide-y rounded-lg border bg-card'>
                    {detail.lessons.map(lesson => (
                      <li
                        key={lesson.id}
                        className='flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm'
                      >
                        <div className='flex min-w-0 items-center gap-2.5'>
                          <span className='flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-medium tabular-nums text-muted-foreground'>
                            {lesson.order}
                          </span>
                          <span className='truncate font-medium text-foreground'>
                            {lesson.title}
                          </span>
                        </div>
                        <span className='inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground'>
                          {lesson.videoUrl ? (
                            <>
                              <Video aria-hidden='true' className='size-3.5' />
                              {dict.drawer.lessonVideo}
                            </>
                          ) : (
                            <>
                              <FileText aria-hidden='true' className='size-3.5' />
                              {dict.drawer.lessonText}
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className='rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground'>
                    {dict.drawer.noLessons}
                  </p>
                )}
              </section>
            </>
          ) : (
            <div className='space-y-4'>
              <Skeleton className='aspect-video w-full rounded-lg' />
              <Skeleton className='h-4 w-3/4' />
              <Skeleton className='h-20 w-full' />
            </div>
          )}
        </div>

        <SheetFooter>
          <Button type='button' variant='outline' asChild>
            <Link href='/admin/lessons'>
              <ListVideo aria-hidden='true' className='size-4' />
              {dict.drawer.manageLessonsButton}
            </Link>
          </Button>
          {active ? (
            <Button
              type='button'
              onClick={() => {
                onOpenChange(false);
                onEdit(active);
              }}
            >
              <Pencil aria-hidden='true' className='size-4' />
              {dict.drawer.editButton}
            </Button>
          ) : null}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
