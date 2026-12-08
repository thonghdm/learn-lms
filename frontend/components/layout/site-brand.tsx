/* eslint-disable @next/next/no-img-element -- Administrator-managed media URLs. */
"use client";
import { useState } from "react";
import { BookOpen } from "lucide-react";
import { useSiteSettings } from "@/lib/site-settings-context";
import { mediaUrl } from "@/lib/admin-media";

export function SiteBrand({ compact = false }: { compact?: boolean }) {
  const { settings } = useSiteSettings();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const logoSrc = settings.logoUrl ? mediaUrl(settings.logoUrl) : "";
  const showLogoImage = Boolean(logoSrc && failedUrl !== logoSrc);
  return (
    <>
      {settings.showLogo ? (
        showLogoImage ? (
          <img
            src={logoSrc}
            alt={settings.siteName}
            onError={() => setFailedUrl(logoSrc)}
            className="h-7 max-w-32 object-contain"
          />
        ) : (
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <BookOpen aria-hidden className="size-4" />
          </span>
        )
      ) : null}
      <span
        className={`${compact && settings.showLogo ? "hidden sm:inline" : ""} max-w-48 truncate font-semibold tracking-tight`}
      >
        {settings.siteName}
      </span>
    </>
  );
}
