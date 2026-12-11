"use client";

import { useLocale } from "@/lib/i18n/use-locale";

export function Footer() {
  const { t } = useLocale();

  return (
    <footer className="w-full border-t bg-card px-4 py-4 text-center text-xs text-muted-foreground print:hidden">
      {t.common.footerCopyright}
    </footer>
  );
}
