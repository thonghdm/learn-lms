'use client';

import Link from 'next/link';
import { ArrowLeft, BookOpen, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AdminModuleKey } from '@/lib/i18n';
import { useLocale } from '@/lib/i18n/use-locale';

export function AdminModuleRoadmap({
  moduleKey,
  phase,
}: {
  moduleKey: AdminModuleKey;
  phase: number;
}) {
  const { t } = useLocale();
  const dict = t.shell;

  return (
    <div className='surface mx-auto max-w-2xl p-8 text-center'>
      <div className='mx-auto mb-4 flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground'>
        <Layers aria-hidden='true' className='size-6' />
      </div>
      <div className='mb-3 flex justify-center'>
        <Badge variant='info'>{dict.roadmap.badge(phase)}</Badge>
      </div>
      <h1 className='text-xl font-semibold tracking-tight text-foreground'>
        {dict.nav[moduleKey]}
      </h1>
      <p className='mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground'>
        {dict.roadmap.description}
      </p>
      <div className='mt-6 flex flex-wrap items-center justify-center gap-2'>
        <Button variant='outline' asChild>
          <Link href='/admin'>
            <ArrowLeft aria-hidden='true' />
            {dict.roadmap.backToDashboard}
          </Link>
        </Button>
        <Button asChild>
          <Link href='/admin/courses'>
            <BookOpen aria-hidden='true' />
            {dict.roadmap.goToCourses}
          </Link>
        </Button>
      </div>
    </div>
  );
}
