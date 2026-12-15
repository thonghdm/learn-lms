/* eslint-disable @next/next/no-img-element -- Covers accept administrator-managed local and remote media. */
"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSiteSettings } from "@/lib/site-settings-context";
import { resolveDefaultCover } from "@/lib/site-settings";
import { mediaUrl } from "@/lib/admin-media";

export function CourseCover({
  src,
  title,
  alt = "",
  className = "",
  fallbackClassName,
  kind = "course",
}: {
  src?: string | null;
  title: string;
  alt?: string;
  className?: string;
  fallbackClassName?: string;
  kind?: "course" | "program";
}) {
  const { settings } = useSiteSettings();
  const primary = src?.trim() || null;
  const fallbackDefault = resolveDefaultCover(
    null,
    kind === "program"
      ? settings.defaultProgramCoverUrl
      : settings.defaultCourseCoverUrl,
  );
  const [failedUrls, setFailedUrls] = useState<string[]>([]);
  const resolved =
    primary && !failedUrls.includes(primary)
      ? primary
      : fallbackDefault && !failedUrls.includes(fallbackDefault)
        ? fallbackDefault
        : null;
  return (
    <div
      className={cn("overflow-hidden bg-muted", className)}
      data-title={title}
    >
      {resolved ? (
        <img
          src={mediaUrl(resolved)}
          alt={alt}
          width={1200}
          height={675}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover"
          onError={() =>
            setFailedUrls((prev) =>
              prev.includes(resolved) ? prev : [...prev, resolved],
            )
          }
        />
      ) : (
        <div
          className={cn(
            "flex h-full min-h-32 items-center justify-center bg-cover-placeholder text-cover-icon",
            fallbackClassName,
          )}
        >
          <BookOpen className="size-10 opacity-70" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
