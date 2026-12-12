'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Award, Bell, BookOpen, ClipboardCheck, GraduationCap, LayoutDashboard } from 'lucide-react';
import { cn } from '@/lib/utils';
import { MainNav } from '@/components/layout/main-nav';
import { MobileBottomNav } from '@/components/learner/MobileBottomNav';
import { useLocale } from '@/lib/i18n/use-locale';
import { useNotificationRealtime } from './NotificationRealtimeProvider';

function isTabActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function LearningCenterShell({
  unreadNotifications,
  children,
}: {
  unreadNotifications: number;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  const { unreadCount: liveUnread } = useNotificationRealtime();
  const pathname = usePathname();
  const [openPath, setOpenPath] = useState<string | null>(null);
  const drawerOpen = openPath === pathname;
  const d = t.learningCenter;
  const effectiveUnread = Math.max(unreadNotifications, liveUnread);

  const items = [
    { href: '/dashboard', label: d.nav.dashboard, icon: LayoutDashboard },
    { href: '/dashboard/courses', label: d.nav.courses, icon: BookOpen },
    { href: '/dashboard/assessments', label: d.nav.assessments, icon: ClipboardCheck },
    { href: '/dashboard/certificates', label: d.nav.certificates, icon: Award },
    { href: '/courses', label: d.nav.registration, icon: GraduationCap },
    { href: '/dashboard/notifications', label: d.nav.notifications, icon: Bell, badge: effectiveUnread },
  ];

  return (
    <div className='flex flex-1 flex-col bg-background pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0'>
      <MainNav
        mobileMenuOpen={drawerOpen}
        onMobileMenuOpenChange={(open) => setOpenPath(open ? pathname : null)}
        unreadCountOverride={effectiveUnread}
      />
      <nav
        className='sticky top-16 z-30 hidden border-b bg-card/95 backdrop-blur-sm md:block'
        aria-label={d.nav.aria}
      >
        <div className='container-page no-scrollbar flex h-12 items-center gap-1 overflow-x-auto'>
          {items.map(({ href, label, icon: Icon, badge }) => {
            const active = isTabActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition-all duration-150 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2',
                  active
                    ? 'bg-accent text-accent-foreground shadow-2xs ring-1 ring-inset ring-accent-foreground/65'
                    : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                )}
              >
                <Icon
                  aria-hidden='true'
                  className={cn(
                    'size-4 transition-colors',
                    active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                />
                <span>{label}</span>
                {badge ? (
                  <span className='inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 py-0.5 text-[11px] font-semibold leading-none text-destructive-foreground tabular-nums'>
                    {badge > 99 ? '99+' : badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>
      {children}
      <MobileBottomNav
        unreadCount={effectiveUnread}
        onOpenMore={() => setOpenPath(pathname)}
      />
    </div>
  );
}
