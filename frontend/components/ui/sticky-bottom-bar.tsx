"use client";

import type { ReactNode } from "react";
import { useVirtualKeyboardOpen } from "@/hooks/useVirtualKeyboardOpen";
import { cn } from "@/lib/utils";

export function StickyBottomBar({
  children,
  hidden = false,
  className,
}: {
  children: ReactNode;
  hidden?: boolean;
  className?: string;
}) {
  const keyboardOpen = useVirtualKeyboardOpen();

  if (hidden || keyboardOpen) return null;

  return (
    <div
      data-slot="sticky-bottom-bar"
      className={cn(
        "[body:has([role=dialog][data-state=open])_&]:hidden fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-md backdrop-blur-md lg:hidden",
        className,
      )}
    >
      {children}
    </div>
  );
}
