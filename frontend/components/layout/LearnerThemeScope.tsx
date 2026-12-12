'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

export function LearnerThemeScope({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const useLearnerTheme =
    pathname === '/courses' ||
    pathname === '/dashboard' ||
    /^\/courses\/[^/]+$/.test(pathname);

  return (
    <div
      data-brand={useLearnerTheme ? 'v2' : undefined}
      className="flex flex-1 flex-col"
    >
      {children}
    </div>
  );
}
