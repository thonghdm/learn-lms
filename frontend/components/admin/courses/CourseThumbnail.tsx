'use client';

import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';

export function CourseThumbnail({
  src,
  alt,
  size = 'sm',
  className,
}: {
  src?: string | null;
  alt: string;
  size?: 'sm' | 'lg';
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(src && src.trim() && !failed);

  return (
    <div
      className={cn(
        'relative shrink-0 overflow-hidden rounded-md border bg-muted/60',
        size === 'sm' ? 'h-10 w-16' : 'aspect-video w-full rounded-lg',
        className,
      )}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src!}
          alt={alt}
          onError={() => setFailed(true)}
          className='size-full object-cover'
          loading='lazy'
        />
      ) : (
        <div className='flex size-full items-center justify-center text-muted-foreground/70'>
          <BookOpen aria-hidden='true' className={size === 'sm' ? 'size-4' : 'size-8'} />
        </div>
      )}
    </div>
  );
}
