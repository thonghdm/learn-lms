"use client";

import Link from "next/link";
import { ChevronDown, LogOut, User } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function UserAccountMenu({
  displayName,
  roleLabel,
  email,
  profileLabel,
  signOutLabel,
  signingOutLabel,
  isSigningOut,
  onSignOut,
  compactOnMd = false,
}: {
  displayName: string;
  roleLabel: string;
  email?: string;
  profileLabel: string;
  signOutLabel: string;
  signingOutLabel: string;
  isSigningOut: boolean;
  onSignOut: () => void;
  compactOnMd?: boolean;
}) {
  const avatarInitial = displayName.trim().slice(0, 1).toUpperCase() || "U";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`${displayName} · ${roleLabel}`}
          className="flex h-9 items-center gap-2 rounded-full border border-border bg-card py-1 pl-1.5 pr-2.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:outline-offset-2"
        >
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {avatarInitial}
          </span>
          <div
            className={cn(
              "min-w-0 flex-col items-start",
              compactOnMd ? "hidden lg:flex" : "hidden sm:flex",
            )}
          >
            <span className="max-w-32 truncate text-xs font-semibold leading-tight text-foreground">
              {displayName}
            </span>
            <span className="max-w-32 truncate text-[11px] leading-tight text-muted-foreground">
              {roleLabel}
            </span>
          </div>
          <ChevronDown
            aria-hidden="true"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="px-2 py-1.5">
          <p className="truncate text-xs font-semibold text-foreground">
            {displayName}
          </p>
          <p className="truncate text-[11px] font-medium text-muted-foreground">
            {roleLabel}
          </p>
          {email ? (
            <p className="truncate text-[11px] text-muted-foreground">{email}</p>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/profile">
            <User aria-hidden="true" />
            {profileLabel}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isSigningOut}
          onSelect={onSignOut}
          className="text-destructive focus:bg-destructive-soft focus:text-destructive"
        >
          <LogOut aria-hidden="true" />
          {isSigningOut ? signingOutLabel : signOutLabel}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
