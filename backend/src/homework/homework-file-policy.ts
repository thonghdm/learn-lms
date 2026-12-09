import { BadRequestException } from '@nestjs/common';
import { extname } from 'node:path';
import {
  MAX_MEDIA_BYTES,
  safeFilename,
} from '../admin/media/media-file-policy';
import type { StorageFile } from '../media-storage/media-storage.service';

interface HomeworkFileTypeRule {
  canonicalMime: string;
  allowedMimes: string[];
  signatures: Buffer[];
}

const DOCUMENT_TYPES: Record<string, HomeworkFileTypeRule> = {
  '.pdf': {
    canonicalMime: 'application/pdf',
    allowedMimes: ['application/pdf'],
    signatures: [Buffer.from('%PDF-')],
  },
  '.doc': {
    canonicalMime: 'application/msword',
    allowedMimes: ['application/msword'],
    signatures: [Buffer.from('d0cf11e0a1b11ae1', 'hex')],
  },
  '.docx': {
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    signatures: [Buffer.from('504b0304', 'hex')],
  },
  '.ppt': {
    canonicalMime: 'application/vnd.ms-powerpoint',
    allowedMimes: ['application/vnd.ms-powerpoint'],
    signatures: [Buffer.from('d0cf11e0a1b11ae1', 'hex')],
  },
  '.pptx': {
    canonicalMime:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    allowedMimes: [
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    signatures: [Buffer.from('504b0304', 'hex')],
  },
  '.zip': {
    canonicalMime: 'application/zip',
    allowedMimes: [
      'application/zip',
      'application/x-zip-compressed',
      'application/x-zip',
      'multipart/x-zip',
      'application/octet-stream',
      '',
    ],
    signatures: [
      Buffer.from('504b0304', 'hex'),
      Buffer.from('504b0506', 'hex'),
      Buffer.from('504b0708', 'hex'),
    ],
  },
  '.rar': {
    canonicalMime: 'application/vnd.rar',
    allowedMimes: [
      'application/vnd.rar',
      'application/x-rar-compressed',
      'application/x-rar',
      'application/rar',
      'application/octet-stream',
      '',
    ],
    signatures: [
      Buffer.from('526172211a0700', 'hex'), // RAR v4
      Buffer.from('526172211a070100', 'hex'), // RAR v5
    ],
  },
};

export function validateHomeworkFile(file: StorageFile): StorageFile {
  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0 ||
    typeof file.originalname !== 'string'
  ) {
    throw new BadRequestException('A non-empty homework document is required');
  }
  if (file.buffer.length > MAX_MEDIA_BYTES) {
    throw new BadRequestException('Homework file exceeds 25 MiB');
  }

  const originalname = safeFilename(file.originalname);
  const extension = extname(originalname).toLowerCase();
  const documentType = DOCUMENT_TYPES[extension];
  const incomingMime = (file.mimetype ?? '').trim().toLowerCase();
  if (!documentType || !documentType.allowedMimes.includes(incomingMime)) {
    throw new BadRequestException('Unsupported homework document type');
  }
  const hasValidSignature = documentType.signatures.some(
    (sig) =>
      file.buffer.length >= sig.length &&
      file.buffer.subarray(0, sig.length).equals(sig),
  );
  if (!hasValidSignature) {
    throw new BadRequestException(
      'Homework file content does not match its type',
    );
  }

  return {
    originalname,
    mimetype: documentType.canonicalMime,
    buffer: file.buffer,
  };
}
