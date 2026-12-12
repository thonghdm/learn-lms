"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const query = "(width < 48rem)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function MobileLayout({
  mobile,
  children,
}: {
  mobile: ReactNode;
  children: ReactNode;
}) {
  const isMobile = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
  return isMobile ? mobile : children;
}
