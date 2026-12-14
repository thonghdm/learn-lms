'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';

const learnerRoutes = new Set([
  '/',
  '/courses',
  '/organizations',
  '/dashboard',
  '/dashboard/courses',
  '/dashboard/assessments',
  '/dashboard/certificates',
  '/dashboard/notifications',
  '/profile',
  '/team-center',
  '/attendance/scan',
  '/auth/signin',
  '/auth/signup',
  '/personality',
  '/about',
  '/contact',
  '/help',
  '/privacy',
  '/terms',
]);

export function LearnerThemeScope({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const useLearnerTheme =
    learnerRoutes.has(pathname) ||
    /^\/courses\/[^/]+\/(certificate|lessons\/[^/]+)$/.test(pathname) ||
    /^\/dashboard\/assessments\/[^/]+$/.test(pathname) ||
    /^\/organizations\/[^/]+(\/certificates\/[^/]+)?$/.test(pathname) ||
    /^\/(courses|programs|personality\/results)\/[^/]+$/.test(pathname);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!useLearnerTheme || !viewport) return;
    const style = document.body.style;
    const sync = () => {
      style.setProperty('--visible-height', viewport.height + 'px');
      style.setProperty('--visible-top', viewport.offsetTop + 'px');
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      style.removeProperty('--visible-height');
      style.removeProperty('--visible-top');
    };
  }, [useLearnerTheme]);

  return (
    <div
      data-brand={useLearnerTheme ? 'v2' : undefined}
      className="flex flex-1 flex-col"
    >
      {children}
    </div>
  );
}
