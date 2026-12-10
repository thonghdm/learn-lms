"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { WorkspaceNavItem } from "@/hooks/useWorkspaceNav";
import { cn } from "@/lib/utils";

export function WorkspaceTabs({
  items,
  label,
}: {
  items: WorkspaceNavItem[];
  label: string;
}) {
  const pathname = usePathname();
  if (!items.length) return null;

  return (
    <nav
      aria-label={label}
      className="hidden items-center gap-1 rounded-lg bg-muted/70 p-0.5 md:flex"
    >
      {items.map(({ path, name }) => {
        const active = pathname === path || pathname.startsWith(`${path}/`);
        return (
          <Link
            key={path}
            href={path}
            aria-current={active ? "page" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {name}
          </Link>
        );
      })}
    </nav>
  );
}
