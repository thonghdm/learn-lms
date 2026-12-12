"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  LayoutDashboard,
  Menu,
} from "lucide-react";
import { useVirtualKeyboardOpen } from "@/hooks/useVirtualKeyboardOpen";
import { useLocale } from "@/lib/i18n/use-locale";
import { cn } from "@/lib/utils";

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function MobileBottomNav({
  unreadCount,
  onOpenMore,
}: {
  unreadCount: number;
  onOpenMore: () => void;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  const d = t.learningCenter.nav;
  const keyboardOpen = useVirtualKeyboardOpen();

  if (keyboardOpen) return null;

  const items = [
    { href: "/dashboard", label: d.shortDashboard, icon: LayoutDashboard },
    { href: "/dashboard/courses", label: d.shortCourses, icon: BookOpen },
    {
      href: "/dashboard/assessments",
      label: d.shortAssessments,
      icon: ClipboardCheck,
    },
    { href: "/courses", label: d.shortRegistration, icon: GraduationCap },
  ];

  const moreActive =
    pathname.startsWith("/dashboard/certificates") ||
    pathname.startsWith("/dashboard/notifications") ||
    pathname.startsWith("/profile");

  return (
    <nav
      data-mobile-bottom-nav=""
      aria-label={d.mobileNavAria}
      className="[body:has([role=dialog][data-state=open])_&]:hidden fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-md backdrop-blur-md md:hidden"
    >
      <div className="grid h-[3.75rem] grid-cols-5 items-stretch">
        {items.map(({ href, label, icon: Icon }) => {
          const active = isNavItemActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2",
                active
                  ? "text-primary font-semibold"
                  : "text-foreground/85 hover:text-foreground",
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn("size-5 shrink-0", active && "text-primary")}
              />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-haspopup="dialog"
          className={cn(
            "relative flex min-h-11 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2",
            moreActive
              ? "text-primary font-semibold"
              : "text-foreground/85 hover:text-foreground",
          )}
        >
          <span className="relative inline-flex">
            <Menu aria-hidden="true" className="size-5 shrink-0" />
            {unreadCount > 0 ? (
              <span className="absolute -top-1.5 -right-2.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 py-0.5 text-[11px] font-semibold leading-none text-destructive-foreground tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            ) : null}
          </span>
          <span className="max-w-full truncate">{d.shortMore}</span>
        </button>
      </div>
    </nav>
  );
}
