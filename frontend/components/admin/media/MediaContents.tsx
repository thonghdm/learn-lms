'use client';
import { Folder, LockKeyhole, Pencil, Trash2, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { MediaAssetVisual } from './MediaAssetVisual';
import { useLocale } from '@/lib/i18n/use-locale';
import { formatMediaSize } from '@/lib/admin-media';
import type { MediaAsset, MediaFolder } from '@/types/admin-tags-media';

interface Props {
  folders: MediaFolder[];
  assets: MediaAsset[];
  view: 'list' | 'grid';
  selected: string[];
  busy: boolean;
  onFolder: (id: string) => void;
  onToggle: (id: string) => void;
  onRename: (folder: MediaFolder) => void;
  onDeleteFolder: (folder: MediaFolder) => void;
  onPreview: (asset: MediaAsset) => void;
  onSelect?: (asset: MediaAsset) => void;
}
export function MediaContents({
  folders,
  assets,
  view,
  selected,
  busy,
  onFolder,
  onToggle,
  onRename,
  onDeleteFolder,
  onPreview,
  onSelect,
}: Props) {
  const { t, intlTag } = useLocale();
  const d = t.media,
    c = t.common.admin;
  const folderActions = (folder: MediaFolder) =>
    !onSelect ? (
      <div className='flex gap-1'>
        <Button
          size='icon-sm'
          variant='ghost'
          disabled={busy || folder.isLocked}
          title={folder.isLocked ? d.locked : d.renameFolder}
          aria-label={`${d.renameFolder}: ${folder.name}`}
          onClick={() => onRename(folder)}
        >
          <Pencil aria-hidden />
        </Button>
        <Button
          size='icon-sm'
          variant='ghost'
          disabled={busy || folder.isLocked}
          title={folder.isLocked ? d.locked : c.delete}
          aria-label={`${c.delete}: ${folder.name}`}
          onClick={() => onDeleteFolder(folder)}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>
    ) : null;
  const assetActions = (asset: MediaAsset) => (
    <div className='flex items-center justify-end gap-1'>
      <Button
        size='icon-sm'
        variant='ghost'
        aria-label={`${d.preview}: ${asset.originalName}`}
        onClick={() => onPreview(asset)}
      >
        <Eye aria-hidden />
      </Button>
      {onSelect ? (
        <Button size='sm' variant='outline' disabled={busy} onClick={() => onSelect(asset)}>
          {d.choose}
        </Button>
      ) : null}
    </div>
  );
  const select = (asset: MediaAsset) =>
    !onSelect ? (
      <Checkbox
        disabled={busy}
        checked={selected.includes(asset.id)}
        aria-label={`${d.selectAsset}: ${asset.originalName}`}
        onCheckedChange={() => onToggle(asset.id)}
      />
    ) : null;
  const inUse = (asset: MediaAsset) =>
    asset.inUse ? <Badge variant='info'>{d.inUse}</Badge> : null;
  if (view === 'grid')
    return (
      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'>
        {folders.map(folder => (
          <div key={folder.id} className='flex items-center gap-2 rounded-xl border bg-card p-3'>
            <Button
              variant='ghost'
              className='min-w-0 flex-1 justify-start'
              onClick={() => onFolder(folder.id)}
            >
              <Folder aria-hidden />
              <span className='truncate'>{folder.name}</span>
              {folder.isLocked ? <LockKeyhole aria-label={d.locked} className='size-3.5' /> : null}
            </Button>
            {folderActions(folder)}
          </div>
        ))}
        {assets.map(asset => (
          <article key={asset.id} className='space-y-3 rounded-xl border bg-card p-3'>
            <button
              type='button'
              className='block w-full rounded-lg focus-visible:outline-2 focus-visible:outline-ring'
              aria-label={`${d.preview}: ${asset.originalName}`}
              onClick={() => onPreview(asset)}
            >
              <MediaAssetVisual asset={asset} large />
            </button>
            <div className='flex items-start gap-2'>
              {select(asset)}
              <p title={asset.originalName} className='min-w-0 flex-1 truncate text-sm font-medium'>
                {asset.originalName}
              </p>
            </div>
            <p className='text-xs text-muted-foreground'>
              {formatMediaSize(asset.sizeBytes, intlTag, d.units)} · {d.categories[asset.category]}
            </p>
            <div className='flex items-center justify-between gap-2'>
              {inUse(asset)}
              {assetActions(asset)}
            </div>
          </article>
        ))}
      </div>
    );
  return (
    <div className='overflow-hidden rounded-xl border bg-card'>
      <Table>
        <TableHeader className='bg-muted/40'>
          <TableRow>
            {[d.name, d.size, d.category, c.status, c.actions].map(label => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {folders.map(folder => (
            <TableRow key={folder.id}>
              <TableCell>
                <Button
                  variant='ghost'
                  className='max-w-80 justify-start'
                  onClick={() => onFolder(folder.id)}
                >
                  <Folder aria-hidden />
                  <span className='truncate'>{folder.name}</span>
                  {folder.isLocked ? (
                    <LockKeyhole className='size-3.5' aria-label={d.locked} />
                  ) : null}
                </Button>
              </TableCell>
              <TableCell>{c.none}</TableCell>
              <TableCell>{d.folder}</TableCell>
              <TableCell>
                {folder.isLocked ? <Badge variant='secondary'>{d.locked}</Badge> : null}
              </TableCell>
              <TableCell>{folderActions(folder)}</TableCell>
            </TableRow>
          ))}
          {assets.map(asset => (
            <TableRow
              key={asset.id}
              data-state={selected.includes(asset.id) ? 'selected' : undefined}
            >
              <TableCell>
                <div className='flex items-center gap-3'>
                  {select(asset)}
                  <MediaAssetVisual asset={asset} />
                  <button
                    type='button'
                    title={asset.originalName}
                    className='max-w-72 truncate text-left font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring'
                    onClick={() => onPreview(asset)}
                  >
                    {asset.originalName}
                  </button>
                </div>
              </TableCell>
              <TableCell className='whitespace-nowrap tabular-nums'>
                {formatMediaSize(asset.sizeBytes, intlTag, d.units)}
              </TableCell>
              <TableCell>{d.categories[asset.category]}</TableCell>
              <TableCell>{inUse(asset)}</TableCell>
              <TableCell>{assetActions(asset)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
