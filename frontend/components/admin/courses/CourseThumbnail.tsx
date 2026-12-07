"use client";

import { useState } from "react";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { mediaUrl } from "@/lib/admin-media";

export function CourseThumbnail({
  src,
  alt,
  size = "sm",
  className,
}: {
  src?: string | null;
  alt: string;
  size?: "sm" | "lg";
  className?: string;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolvedSrc = src ? mediaUrl(src.trim()) : "";
  const showImage = Boolean(resolvedSrc && failedSrc !== resolvedSrc);

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden rounded-md border bg-muted/60",
        size === "sm" ? "h-10 w-16" : "aspect-video w-full rounded-lg",
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={resolvedSrc}
          alt={alt}
          onError={() => setFailedSrc(resolvedSrc)}
          className="size-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground/70">
          <BookOpen
            aria-hidden="true"
            className={size === "sm" ? "size-4" : "size-8"}
          />
        </div>
      )}
    </div>
  );
}
