'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ADMIN_NAV_ITEMS } from '@/lib/admin-nav';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/admin') return pathname === '/admin';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminSubNav({
  mobileMenuOpen,
  onCloseMobileMenu,
}: {
  mobileMenuOpen: boolean;
  onCloseMobileMenu: () => void;
}) {
  const pathname = usePathname();
  const { locale, t } = useLocale();
  const dict = t.shell;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollIndicators();
    window.addEventListener('resize', updateScrollIndicators);
    return () => window.removeEventListener('resize', updateScrollIndicators);
  }, [updateScrollIndicators, locale]);

  const scrollByAmount = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <>
      {/* Desktop / Tablet Tier-2 Horizontal Sub-Navigation (14 Modules) */}
      <div className='sticky top-14 z-30 hidden border-b bg-card lg:block'>
        <div className='relative mx-auto flex h-12 max-w-[1440px] items-center px-6'>
          {canScrollLeft ? (
            <button
              type='button'
              onClick={() => scrollByAmount(-240)}
              aria-label={dict.header.scrollLeft}
              className='absolute left-2 z-10 flex size-7 items-center justify-center rounded-full border bg-card/95 text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground'
            >
              <ChevronLeft aria-hidden='true' className='size-4' />
            </button>
          ) : null}

          <nav
            ref={scrollRef}
            onScroll={updateScrollIndicators}
            aria-label={dict.workspaces.console}
            className='no-scrollbar flex flex-1 items-center gap-1 overflow-x-auto py-1.5'
          >
            {ADMIN_NAV_ITEMS.map(item => {
              const active = isNavItemActive(pathname, item.href);
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active
                      ? 'bg-accent font-medium text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
                  )}
                >
                  {dict.nav[item.key]}
                </Link>
              );
            })}
          </nav>

          {canScrollRight ? (
            <button
              type='button'
              onClick={() => scrollByAmount(240)}
              aria-label={dict.header.scrollRight}
              className='absolute right-2 z-10 flex size-7 items-center justify-center rounded-full border bg-card/95 text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground'
            >
              <ChevronRight aria-hidden='true' className='size-4' />
            </button>
          ) : null}
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      <Sheet open={mobileMenuOpen} onOpenChange={open => !open && onCloseMobileMenu()}>
        <SheetContent closeLabel={dict.header.closeMenu} className='max-w-xs'>
          <SheetHeader>
            <SheetTitle>{dict.workspaces.console}</SheetTitle>
          </SheetHeader>
          <div className='flex-1 space-y-5 overflow-y-auto px-4 py-4'>
            <div className='flex flex-wrap gap-1.5 border-b pb-4'>
              <Link
                href='/dashboard'
                onClick={onCloseMobileMenu}
                className='rounded-md border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground'
              >
                {dict.workspaces.learning}
              </Link>
              <Link
                href='/organizations'
                onClick={onCloseMobileMenu}
                className='rounded-md border px-2.5 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground'
              >
                {dict.workspaces.group}
              </Link>
              <Link
                href='/admin'
                onClick={onCloseMobileMenu}
                className='rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-foreground'
              >
                {dict.workspaces.console}
              </Link>
            </div>

            <nav aria-label={dict.workspaces.console} className='space-y-1'>
              {ADMIN_NAV_ITEMS.map(item => {
                const active = isNavItemActive(pathname, item.href);
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    onClick={onCloseMobileMenu}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors',
                      active
                        ? 'bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                  >
                    <span>{dict.nav[item.key]}</span>
                    {!item.implemented ? (
                      <span className='rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground'>
                        P{item.phase}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
