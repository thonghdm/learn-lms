'use client';

import { useState } from 'react';
import { sanitizeRichHtml, stripHtmlToText } from '@/lib/html-text';
import { cn } from '@/lib/utils';
import { ImageLightbox } from '@/components/ui/image-lightbox';

export function SafeRichText({
  html,
  fallback,
  className,
}: {
  html: string | null | undefined;
  fallback?: string;
  className?: string;
}) {
  const [zoomImage, setZoomImage] = useState<{ src: string; alt: string } | null>(null);
  const sanitized = sanitizeRichHtml(html);
  const hasContent = Boolean(stripHtmlToText(sanitized) || /<img\b/i.test(sanitized));

  if (!hasContent) {
    return fallback ? (
      <p className={cn('text-sm text-muted-foreground', className)}>
        {fallback}
      </p>
    ) : null;
  }

  return (
    <>
      <div
        className={cn('admin-rich-content', className)}
        onClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.tagName === 'IMG') {
            const img = target as HTMLImageElement;
            if (img.src) {
              setZoomImage({ src: img.src, alt: img.alt || '' });
            }
          }
        }}
        dangerouslySetInnerHTML={{ __html: sanitized }}
      />
      <ImageLightbox
        key={zoomImage?.src ?? 'closed'}
        src={zoomImage?.src ?? null}
        alt={zoomImage?.alt}
        onClose={() => setZoomImage(null)}
      />
    </>
  );
}
