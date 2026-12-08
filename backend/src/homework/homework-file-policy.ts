import { BadRequestException } from '@nestjs/common';
import { extname } from 'node:path';
import {
  MAX_MEDIA_BYTES,
  safeFilename,
} from '../admin/media/media-file-policy';
import type { StorageFile } from '../media-storage/media-storage.service';

const DOCUMENT_TYPES: Record<string, { mime: string; signature: Buffer }> = {
  '.pdf': { mime: 'application/pdf', signature: Buffer.from('%PDF-') },
  '.doc': {
    mime: 'application/msword',
    signature: Buffer.from('d0cf11e0a1b11ae1', 'hex'),
  },
  '.docx': {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    signature: Buffer.from('504b0304', 'hex'),
  },
  '.ppt': {
    mime: 'application/vnd.ms-powerpoint',
    signature: Buffer.from('d0cf11e0a1b11ae1', 'hex'),
  },
  '.pptx': {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    signature: Buffer.from('504b0304', 'hex'),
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
  if (!documentType || file.mimetype?.toLowerCase() !== documentType.mime) {
    throw new BadRequestException('Unsupported homework document type');
  }
  if (
    !file.buffer
      .subarray(0, documentType.signature.length)
      .equals(documentType.signature)
  ) {
    throw new BadRequestException(
      'Homework file content does not match its type',
    );
  }

  return {
    originalname,
    mimetype: documentType.mime,
    buffer: file.buffer,
  };
}
