'use client';

import { useEffect } from 'react';

export function VisualViewportSync() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.body.style;
    const sync = () => {
      style.setProperty('--visible-height', viewport.height + 'px');
      style.setProperty('--visible-top', viewport.offsetTop + 'px');
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      style.removeProperty('--visible-height');
      style.removeProperty('--visible-top');
    };
  }, []);

  return null;
}
