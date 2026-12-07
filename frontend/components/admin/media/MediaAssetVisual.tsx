'use client';
import { useState } from 'react';
import Image from 'next/image';
import { File, FileText, Film, Music } from 'lucide-react';
import { mediaUrl } from '@/lib/admin-media';
import type { MediaAsset } from '@/types/admin-tags-media';

export function MediaAssetVisual({ asset, large = false }: { asset: MediaAsset; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const Icon = asset.mimeType.startsWith('video/')
    ? Film
    : asset.mimeType.startsWith('audio/')
      ? Music
      : asset.mimeType.includes('pdf') || asset.mimeType.includes('document')
        ? FileText
        : File;
  return (
    <div
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted ${large ? 'aspect-video w-full' : 'size-10'}`}
    >
      {asset.mimeType.startsWith('image/') && !failed ? (
        <Image
          src={mediaUrl(asset.url)}
          alt={asset.originalName}
          width={large ? 480 : 80}
          height={large ? 270 : 80}
          unoptimized
          onError={() => setFailed(true)}
          className='size-full object-cover'
        />
      ) : (
        <Icon
          aria-hidden
          className={large ? 'size-10 text-muted-foreground' : 'size-5 text-muted-foreground'}
        />
      )}
    </div>
  );
}
