import { BadRequestException } from '@nestjs/common';
import { basename } from 'node:path';
import type { StorageFile } from '../../media-storage/media-storage.service';

export const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
export const ALLOWED_MEDIA_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'video/mp4',
  'video/webm',
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  `${OFFICE}wordprocessingml.document`,
  `${OFFICE}spreadsheetml.sheet`,
  `${OFFICE}presentationml.presentation`,
  'text/plain',
  'text/csv',
]);
export const inlineMedia = (mime: string) =>
  /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm)|application\/pdf)$/.test(
    mime,
  );
export function safeFilename(name: string) {
  return (
    basename(name.replace(/\\/g, '/'))
      .replace(/[\x00-\x1f\x7f"<>]/g, '_')
      .slice(0, 240) || 'file'
  );
}
export function validateMediaFile(file: StorageFile): StorageFile {
  if (!file || !Buffer.isBuffer(file.buffer) || !file.buffer.length)
    throw new BadRequestException('A non-empty file is required');
  if (file.buffer.length > MAX_MEDIA_BYTES)
    throw new BadRequestException('File exceeds 25 MB');
  const mime = file.mimetype?.toLowerCase();
  if (!ALLOWED_MEDIA_TYPES.has(mime) || typeof file.originalname !== 'string')
    throw new BadRequestException('Unsupported file type');
  const name = safeFilename(file.originalname);
  if (
    /\.(svg|html?|js|mjs|cjs|exe|dll|bat|cmd|com|ps1|sh|msi|scr)$/i.test(name)
  )
    throw new BadRequestException('Unsafe file extension');
  const b = file.buffer,
    ascii = b.subarray(0, 512).toString('latin1');
  const matches =
    mime === 'image/png'
      ? b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : mime === 'image/jpeg'
        ? b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
        : mime === 'image/gif'
          ? /^GIF8[79]a/.test(ascii)
          : mime === 'image/webp'
            ? ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP'
            : mime === 'application/pdf'
              ? ascii.startsWith('%PDF-')
              : mime.endsWith('/mp4')
                ? ascii.slice(4, 8) === 'ftyp'
                : mime === 'video/webm'
                  ? b.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex'))
                  : mime === 'audio/wav'
                    ? ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE'
                    : mime === 'audio/mpeg'
                      ? ascii.startsWith('ID3') ||
                        (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)
                      : mime.startsWith(OFFICE)
                        ? ascii.startsWith('PK\x03\x04')
                        : !b.includes(0) &&
                          !/^\s*(?:<!doctype\s+html|<html|<svg|<script|#!|MZ)/i.test(
                            ascii,
                          );
  if (!matches)
    throw new BadRequestException('File content does not match its MIME type');
  return { originalname: name, mimetype: mime, buffer: b };
}
