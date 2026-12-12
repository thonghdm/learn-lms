'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import themeStyles from '@/components/learner/registration-center-theme.module.css';

export function LearnerThemeScope({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const useLearnerTheme =
    pathname === '/dashboard' || /^\/courses\/[^/]+$/.test(pathname);

  return (
    <div className={cn('flex flex-1 flex-col', useLearnerTheme && themeStyles.routeTheme)}>
      {children}
    </div>
  );
}
