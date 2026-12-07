'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AdminSubNav } from '@/components/admin/AdminSubNav';
import { AdminTopHeader } from '@/components/admin/AdminTopHeader';
import { LoadingRegion, Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/lib/i18n/use-locale';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const { t } = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isLoading && (!user || user.role !== 'admin')) {
      router.push('/auth/signin');
    }
  }, [user, isLoading, router]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  if (isLoading) {
    return (
      <LoadingRegion
        label={t.common.loadingAdmin}
        className='admin-console-theme min-h-screen bg-background'
      >
        <div className='flex h-14 items-center justify-between border-b bg-card px-6'>
          <Skeleton className='h-6 w-44' />
          <Skeleton className='h-8 w-36' />
        </div>
        <div className='hidden h-12 items-center gap-3 border-b bg-card px-6 lg:flex'>
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className='h-6 w-24' />
          ))}
        </div>
        <div className='mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8'>
          <Skeleton className='h-8 w-56' />
          <div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className='h-28 rounded-xl' />
            ))}
          </div>
        </div>
      </LoadingRegion>
    );
  }

  if (!user || user.role !== 'admin') {
    return null;
  }

  return (
    <div className='admin-console-theme min-h-screen w-full bg-background text-foreground'>
      <AdminTopHeader
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen(open => !open)}
      />
      <AdminSubNav
        mobileMenuOpen={mobileMenuOpen}
        onCloseMobileMenu={() => setMobileMenuOpen(false)}
      />
      <main id='main-content' className='mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8'>
        {children}
      </main>
    </div>
  );
}
