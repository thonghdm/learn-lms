"use client";

import Link from "next/link";
import {
  Bell,
  ChevronDown,
  Globe,
  LogOut,
  Menu,
  Star,
  User as UserIcon,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useAuth } from "@/hooks/useAuth";
import { SUPPORTED_LOCALES } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n/use-locale";
import type { WorkspaceNavItem } from "@/hooks/useWorkspaceNav";
import { cn } from "@/lib/utils";
import { SiteBrand } from "@/components/layout/site-brand";
import { WorkspaceTabs } from "@/components/layout/WorkspaceTabs";

export function AdminTopHeader({
  navItems,
  mobileMenuOpen,
  onToggleMobileMenu,
}: {
  navItems: WorkspaceNavItem[];
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
}) {
  const { user, logout, isLoggingOut } = useAuth();
  const { locale, setLocale, t } = useLocale();
  const dict = t.shell;

  const currentLocaleMeta =
    SUPPORTED_LOCALES.find((item) => item.value === locale) ??
    SUPPORTED_LOCALES[0];

  return (
    <header className="sticky top-0 z-40 w-full border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onToggleMobileMenu}
            className="lg:hidden"
            aria-expanded={mobileMenuOpen}
            aria-label={
              mobileMenuOpen ? dict.header.closeMenu : dict.header.openMenu
            }
          >
            {mobileMenuOpen ? (
              <X aria-hidden="true" className="size-4" />
            ) : (
              <Menu aria-hidden="true" className="size-4" />
            )}
          </Button>

          <Link
            href="/admin"
            className="flex shrink-0 items-center gap-2 rounded-md text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
          >
            <SiteBrand compact />
          </Link>

          <WorkspaceTabs items={navItems} label={t.common.workspacesLabel} />
        </div>

        {/* Right: Language switcher + Theme + Bell + User profile badge */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label={dict.header.language}
                className="h-8 gap-1.5 rounded-full px-3 text-xs font-medium"
              >
                <Globe
                  aria-hidden="true"
                  className="size-3.5 text-muted-foreground"
                />
                <span>{currentLocaleMeta.label}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-3 text-muted-foreground"
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              {SUPPORTED_LOCALES.map((item) => (
                <DropdownMenuItem
                  key={item.value}
                  onSelect={() => setLocale(item.value)}
                  className={cn(
                    "justify-between text-xs",
                    locale === item.value &&
                      "bg-accent font-medium text-accent-foreground",
                  )}
                >
                  <span>{item.label}</span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {item.shortLabel}
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <ThemeToggle />

          <Button
            variant="ghost"
            size="icon-sm"
            asChild
            aria-label={dict.header.notifications}
            title={dict.header.notifications}
            className="rounded-full"
          >
            <Link href="/admin/audit-logs">
              <Bell
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
            </Link>
          </Button>

          {user ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
                >
                  <div className="hidden min-w-0 flex-col items-end sm:flex">
                    <div className="flex items-center gap-1.5">
                      <span className="max-w-32 truncate text-xs font-semibold text-foreground">
                        {user.name || user.username}
                      </span>
                      <Badge variant="warning" className="gap-1 px-1.5 py-0 text-[11px]">
                        <Star
                          aria-hidden="true"
                          className="size-2.5 fill-current"
                        />
                        {dict.header.roleAdmin}
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      {dict.header.headquarters}
                    </span>
                  </div>
                  <span className="flex size-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary sm:hidden">
                    {user.username.slice(0, 1).toUpperCase()}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-3.5 text-muted-foreground"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link href="/profile">
                    <UserIcon aria-hidden="true" />
                    {dict.header.profile}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={isLoggingOut}
                  onSelect={() => {
                    void logout();
                  }}
                  className="text-destructive focus:bg-destructive-soft focus:text-destructive"
                >
                  <LogOut aria-hidden="true" />
                  {dict.header.signOut}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
    </header>
  );
}
