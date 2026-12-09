'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLocale } from '@/lib/i18n/use-locale';
import { cn } from '@/lib/utils';

export interface ImageLightboxProps {
  src: string | null;
  alt?: string;
  onClose: () => void;
}

const MIN_SCALE = 0.5;
const MAX_SCALE = 3;
const STEP = 0.25;

/**
 * Fullscreen image lightbox with zoom controls, double-click zoom, wheel zoom,
 * Escape-to-close, and open-original action.
 */
export function ImageLightbox({ src, alt, onClose }: ImageLightboxProps) {
  const { t } = useLocale();
  const v = t.learningCenter.imageViewer;
  const [scale, setScale] = useState(1);

  const zoomIn = useCallback(
    () => setScale((s) => Math.min(MAX_SCALE, Math.round((s + STEP) * 100) / 100)),
    [],
  );
  const zoomOut = useCallback(
    () => setScale((s) => Math.max(MIN_SCALE, Math.round((s - STEP) * 100) / 100)),
    [],
  );
  const reset = useCallback(() => setScale(1), []);

  useEffect(() => {
    if (!src) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        zoomIn();
      } else if (e.key === '-') {
        zoomOut();
      } else if (e.key === '0') {
        reset();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [src, onClose, zoomIn, zoomOut, reset]);

  if (!src || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role='dialog'
      aria-modal='true'
      aria-label={alt || v.zoomIn}
      className='fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/88 p-4 backdrop-blur-sm animate-in fade-in duration-150'
      onClick={onClose}
      onWheel={(e) => {
        if (e.deltaY < 0) zoomIn();
        else zoomOut();
      }}
    >
      {/* Floating top toolbar */}
      <div
        className='fixed top-4 right-4 z-10 flex items-center gap-1 rounded-full border border-white/15 bg-black/70 px-2 py-1 text-white shadow-lg backdrop-blur-md'
        onClick={(e) => e.stopPropagation()}
      >
        <Button
          type='button'
          size='icon-sm'
          variant='ghost'
          onClick={zoomOut}
          disabled={scale <= MIN_SCALE}
          aria-label={v.zoomOut}
          className='rounded-full text-white hover:bg-white/15 hover:text-white'
        >
          <ZoomOut aria-hidden='true' className='size-4' />
        </Button>
        <span className='min-w-12 text-center font-mono text-xs tabular-nums text-white/90'>
          {Math.round(scale * 100)}%
        </span>
        <Button
          type='button'
          size='icon-sm'
          variant='ghost'
          onClick={zoomIn}
          disabled={scale >= MAX_SCALE}
          aria-label={v.zoomIn}
          className='rounded-full text-white hover:bg-white/15 hover:text-white'
        >
          <ZoomIn aria-hidden='true' className='size-4' />
        </Button>
        <Button
          type='button'
          size='icon-sm'
          variant='ghost'
          onClick={reset}
          disabled={scale === 1}
          aria-label={v.reset}
          className='rounded-full text-white hover:bg-white/15 hover:text-white'
        >
          <RotateCcw aria-hidden='true' className='size-3.5' />
        </Button>
        <a
          href={src}
          target='_blank'
          rel='noopener noreferrer'
          aria-label={v.openOriginal}
          title={v.openOriginal}
          className='inline-flex size-8 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15'
        >
          <ExternalLink aria-hidden='true' className='size-4' />
        </a>
        <span aria-hidden='true' className='mx-0.5 h-4 w-px bg-white/20' />
        <Button
          type='button'
          size='icon-sm'
          variant='ghost'
          onClick={onClose}
          aria-label={v.close}
          className='rounded-full text-white hover:bg-white/15 hover:text-white'
        >
          <X aria-hidden='true' className='size-4' />
        </Button>
      </div>

      {/* Image viewport */}
      <div
        className='flex max-h-[85vh] max-w-[92vw] items-center justify-center overflow-auto'
        onClick={(e) => e.stopPropagation()}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt ?? ''}
          onDoubleClick={() => setScale((s) => (s === 1 ? 2 : 1))}
          style={{ transform: `scale(${scale})` }}
          className={cn(
            'max-h-[82vh] max-w-[90vw] rounded-xl object-contain shadow-2xl transition-transform duration-150 select-none',
            scale > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in',
          )}
        />
      </div>

      {/* Optional caption */}
      {alt ? (
        <p
          className='mt-3 max-w-2xl truncate rounded-full bg-black/60 px-4 py-1.5 text-xs text-white/90 backdrop-blur-sm'
          onClick={(e) => e.stopPropagation()}
        >
          {alt}
        </p>
      ) : null}
    </div>,
    document.body,
  );
}

/**
 * Drop-in wrapper for any standalone image to make it clickable for fullscreen zoom.
 */
export function ZoomableImage({
  src,
  alt = '',
  className,
}: {
  src: string;
  alt?: string;
  className?: string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type='button'
        onClick={() => setOpen(true)}
        aria-label={alt || t.learningCenter.imageViewer.clickToZoom}
        title={t.learningCenter.imageViewer.clickToZoom}
        className='group relative inline-block cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={cn(
            'block transition-transform duration-200 group-hover:scale-[1.02]',
            className,
          )}
        />
        <span
          aria-hidden='true'
          className='pointer-events-none absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-full bg-black/60 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100'
        >
          <ZoomIn className='size-3.5' />
        </span>
      </button>
      <ImageLightbox src={open ? src : null} alt={alt} onClose={() => setOpen(false)} />
    </>
  );
}
