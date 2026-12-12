'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

const learnerRoutes = new Set([
  '/',
  '/courses',
  '/dashboard',
  '/dashboard/courses',
  '/dashboard/assessments',
  '/dashboard/certificates',
  '/dashboard/notifications',
  '/profile',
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
    /^\/(courses|programs|personality\/results)\/[^/]+$/.test(pathname);

  return (
    <div
      data-brand={useLearnerTheme ? 'v2' : undefined}
      className="flex flex-1 flex-col"
    >
      {children}
    </div>
  );
}
