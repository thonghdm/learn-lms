import { BadRequestException } from '@nestjs/common';
import { realpath } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { safeFilename } from '../admin/media/media-file-policy';

export const MAX_EXTERNAL_CERT_BYTES = 10 * 1024 * 1024;

export const EXTERNAL_CERT_MULTIPART_LIMITS = {
  fileSize: MAX_EXTERNAL_CERT_BYTES,
  files: 1,
  fields: 20,
  fieldSize: 32 * 1024,
} as const;

export const SAFE_INLINE_CERT_MIMES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

interface ExternalCertTypeRule {
  canonicalMime: string;
  canonicalExt: string;
  allowedMimes: string[];
  signature: Buffer;
}

const EXTERNAL_CERT_TYPES: Record<string, ExternalCertTypeRule> = {
  '.pdf': {
    canonicalMime: 'application/pdf',
    canonicalExt: '.pdf',
    allowedMimes: ['application/pdf'],
    signature: Buffer.from('%PDF-'),
  },
  '.jpg': {
    canonicalMime: 'image/jpeg',
    canonicalExt: '.jpg',
    allowedMimes: ['image/jpeg', 'image/jpg'],
    signature: Buffer.from([0xff, 0xd8, 0xff]),
  },
  '.jpeg': {
    canonicalMime: 'image/jpeg',
    canonicalExt: '.jpg',
    allowedMimes: ['image/jpeg', 'image/jpg'],
    signature: Buffer.from([0xff, 0xd8, 0xff]),
  },
  '.png': {
    canonicalMime: 'image/png',
    canonicalExt: '.png',
    allowedMimes: ['image/png'],
    signature: Buffer.from('89504e470d0a1a0a', 'hex'),
  },
};

export interface RawExternalCertFile {
  originalname?: unknown;
  mimetype?: unknown;
  size?: unknown;
  buffer?: unknown;
}

export interface ValidatedExternalCertFile {
  originalname: string;
  mimetype: string;
  extension: string;
  buffer: Buffer;
  size: number;
}

export function validateExternalCertificateFile(
  file?: RawExternalCertFile | null,
): ValidatedExternalCertFile {
  if (
    !file ||
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0 ||
    typeof file.originalname !== 'string'
  ) {
    throw new BadRequestException('Certificate file is required');
  }
  if (file.buffer.length > MAX_EXTERNAL_CERT_BYTES) {
    throw new BadRequestException('File size must not exceed 10MB');
  }

  const sanitizedName = safeFilename(file.originalname).slice(0, 140) || 'certificate';
  const extension = extname(sanitizedName).toLowerCase();
  const rule = EXTERNAL_CERT_TYPES[extension];
  const incomingMime =
    typeof file.mimetype === 'string' ? file.mimetype.trim().toLowerCase() : '';
  if (!rule || !rule.allowedMimes.includes(incomingMime)) {
    throw new BadRequestException('Only PDF, JPG, and PNG files are allowed');
  }

  const hasValidSignature =
    file.buffer.length >= rule.signature.length &&
    file.buffer.subarray(0, rule.signature.length).equals(rule.signature);
  if (!hasValidSignature) {
    throw new BadRequestException(
      'Certificate file content does not match its declared type',
    );
  }

  return {
    originalname: sanitizedName,
    mimetype: rule.canonicalMime,
    extension: rule.canonicalExt,
    buffer: file.buffer,
    size: file.buffer.length,
  };
}

export function resolveSafeExternalCertPath(
  storageDir: string,
  storageKey: string,
): string | null {
  if (!storageKey || storageKey.includes('..') || !/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    return null;
  }
  const rootDir = resolve(storageDir);
  const fullPath = resolve(rootDir, storageKey);
  if (!fullPath.startsWith(rootDir + sep)) {
    return null;
  }
  return fullPath;
}

export function buildContentDisposition(fileName: string, inline: boolean): string {
  const safeName = safeFilename(fileName).slice(0, 140) || 'certificate';
  const asciiFallback =
    safeName
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\;]/g, '_')
      .trim() || 'certificate';
  const disposition = inline ? 'inline' : 'attachment';
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/;

export function parseStrictCalendarDate(value: string, fieldName: string): Date {
  if (typeof value !== 'string') {
    throw new BadRequestException(`Invalid ${fieldName} date`);
  }
  const trimmed = value.trim();
  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  const isoMatch = dateOnlyMatch ?? ISO_DATETIME_PATTERN.exec(trimmed);
  if (!isoMatch) {
    throw new BadRequestException(`Invalid ${fieldName} date`);
  }

  const year = Number(isoMatch[1]);
  const month = Number(isoMatch[2]);
  const day = Number(isoMatch[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() + 1 !== month ||
    utcDate.getUTCDate() !== day
  ) {
    throw new BadRequestException(`Invalid ${fieldName} date`);
  }

  if (dateOnlyMatch) {
    return utcDate;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Invalid ${fieldName} date`);
  }
  return parsed;
}

export function isFutureUtcCalendarDate(date: Date, now = new Date()): boolean {
  const candidateUtcDay = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
  );
  const currentUtcDay = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return candidateUtcDay > currentUtcDay;
}

export async function isAcademicCertificationsEnabled(db: {
  organization: {
    findUnique(args: {
      where: { id: string };
      select: { modules: true };
    }): Promise<{ modules: string } | null>;
  };
}): Promise<boolean> {
  const org = await db.organization.findUnique({
    where: { id: 'default-academic' },
    select: { modules: true },
  });
  if (!org?.modules) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(org.modules);
    return Array.isArray(parsed) && parsed.includes('certifications');
  } catch {
    return false;
  }
}

export async function verifyRealpathContainment(
  storageDir: string,
  fullPath: string,
): Promise<boolean> {
  try {
    const [realRoot, realFile] = await Promise.all([
      realpath(storageDir),
      realpath(fullPath),
    ]);
    return realFile.startsWith(realRoot + sep);
  } catch {
    return false;
  }
}
