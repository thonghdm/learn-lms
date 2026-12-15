import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';

export type StorageEnvironment = 'production' | 'staging' | 'development' | 'test';
export type StorageDriverType = 'local' | 'b2';
export type StorageKeyClassification =
  | 'STRUCTURED'
  | 'LEGACY_B2'
  | 'LEGACY_LOCAL'
  | 'UNEXPECTED';

export const STORAGE_UPLOAD_PURPOSES = [
  'LIBRARY_IMAGE',
  'LIBRARY_VIDEO',
  'LIBRARY_DOCUMENT',
  'COURSE_COVER',
  'LESSON_VIDEO',
  'LESSON_IMAGE',
  'LESSON_ATTACHMENT',
  'PROGRAM_COVER',
  'HOMEWORK_SUBMISSION',
  'HOMEWORK_ATTACHMENT',
  'CERTIFICATE_TEMPLATE',
  'CERTIFICATE_EXTERNAL',
  'ATTENDANCE_SIGNATURE',
  'USER_AVATAR',
  'SITE_LOGO',
  'SITE_BANNER',
  'TEMPORARY',
] as const;

export type StorageUploadPurpose = (typeof STORAGE_UPLOAD_PURPOSES)[number];

export type StorageStagingScope =
  | 'course-covers'
  | 'lesson-videos'
  | 'lesson-images'
  | 'lesson-attachments'
  | 'program-covers';

export interface StorageKeyContext {
  purpose: StorageUploadPurpose;
  workspaceId?: string;
  courseId?: string;
  lessonId?: string;
  programId?: string;
  assignmentId?: string;
  submissionId?: string;
  sessionId?: string;
  userId?: string;
  stagingScope?: StorageStagingScope;
}

const DEFAULT_WORKSPACE_ID = 'default-academic';
const APP_PREFIX_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;
const WORKSPACE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/i;
const UUID_V4_OR_ANY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_SEGMENT_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const FILENAME_UUID_V4_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const LEGACY_B2_KEY_PATTERN = new RegExp(
  `^lets-learn\\/\\d{4}-\\d{2}-\\d{2}\\/${FILENAME_UUID_V4_PATTERN}(?:\\.[a-z0-9]{1,10})?$`,
);
const LEGACY_LOCAL_KEY_PATTERN = new RegExp(
  `^${FILENAME_UUID_V4_PATTERN}(?:\\.[a-z0-9]{1,10})?$`,
);
const UNSAFE_EXTENSION_PATTERN =
  /^\.(svg|html?|js|mjs|cjs|exe|dll|bat|cmd|com|ps1|sh|msi|scr)$/i;
const SAFE_EXTENSION_PATTERN = /^\.[a-z0-9]{1,10}$/;
const STRUCTURED_PURPOSE_PATTERNS = [
  'library\\/(?:images|videos|documents)',
  `courses\\/${UUID_SEGMENT_PATTERN}\\/covers`,
  `courses\\/${UUID_SEGMENT_PATTERN}\\/lessons\\/${UUID_SEGMENT_PATTERN}\\/(?:videos|images|attachments)`,
  `programs\\/${UUID_SEGMENT_PATTERN}\\/covers`,
  `homework\\/${UUID_SEGMENT_PATTERN}\\/(?:${UUID_SEGMENT_PATTERN}|attachments)`,
  'certificates\\/(?:templates|external)',
  `attendance\\/${UUID_SEGMENT_PATTERN}\\/signatures`,
  `users\\/${UUID_SEGMENT_PATTERN}\\/avatars`,
  'site\\/(?:logos|banners)',
  'temporary(?:\\/(?:course-covers|lesson-videos|lesson-images|lesson-attachments|program-covers))?',
].join('|');
const ALLOWED_ENVIRONMENTS: ReadonlySet<StorageEnvironment> = new Set([
  'production',
  'staging',
  'development',
  'test',
]);

function normalizeEnvironment(raw?: string): StorageEnvironment {
  const normalized = raw?.trim().toLowerCase();
  if (!normalized) return 'development';
  if (normalized === 'prod') return 'production';
  if (normalized === 'stage') return 'staging';
  if (normalized === 'dev') return 'development';
  if (ALLOWED_ENVIRONMENTS.has(normalized as StorageEnvironment)) {
    return normalized as StorageEnvironment;
  }
  throw new BadRequestException(`Invalid storage environment: ${raw}`);
}

function parseTrustedReadPrefixes(raw?: string): string[] {
  if (!raw || !raw.trim()) return [];
  const seen = new Set<string>();
  const prefixes: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/^\/+/, '');
    if (!trimmed) continue;
    const normalized = trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
    const match = /^([a-z0-9][a-z0-9-]{0,31})\/(production|staging|development|test)\/$/.exec(
      normalized,
    );
    if (!match) {
      throw new BadRequestException(
        `Invalid STORAGE_TRUSTED_READ_PREFIXES entry: ${part.trim()}`,
      );
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      prefixes.push(normalized);
    }
  }
  return prefixes;
}

@Injectable()
export class StorageKeyFactory {
  readonly appPrefix: string;
  readonly env: StorageEnvironment;
  readonly trustedReadPrefixes: readonly string[];
  readonly allowLegacyB2Delete: boolean;

  constructor(@Optional() private readonly config?: ConfigService) {
    const rawPrefix =
      this.config?.get<string>('STORAGE_APP_PREFIX')?.trim() ||
      process.env.STORAGE_APP_PREFIX?.trim() ||
      'lms';
    if (!APP_PREFIX_PATTERN.test(rawPrefix)) {
      throw new BadRequestException('Invalid STORAGE_APP_PREFIX');
    }
    this.appPrefix = rawPrefix;

    const nodeEnv = (
      this.config?.get<string>('NODE_ENV')?.trim() ||
      process.env.NODE_ENV?.trim()
    )?.toLowerCase();
    const explicitStorageEnv =
      this.config?.get<string>('STORAGE_ENV')?.trim() ||
      process.env.STORAGE_ENV?.trim();
    if (nodeEnv === 'production' && !explicitStorageEnv) {
      throw new BadRequestException(
        'STORAGE_ENV must be explicitly configured in production',
      );
    }
    const rawEnv = explicitStorageEnv || nodeEnv;
    this.env = normalizeEnvironment(rawEnv);
    this.trustedReadPrefixes = parseTrustedReadPrefixes(
      this.config?.get<string>('STORAGE_TRUSTED_READ_PREFIXES') ??
        process.env.STORAGE_TRUSTED_READ_PREFIXES,
    );
    const rawLegacyDelete = (
      this.config?.get<string>('STORAGE_ALLOW_LEGACY_DELETE') ??
      process.env.STORAGE_ALLOW_LEGACY_DELETE
    )
      ?.trim()
      .toLowerCase();
    if (rawLegacyDelete === 'true') {
      this.allowLegacyB2Delete = true;
    } else if (rawLegacyDelete === 'false') {
      this.allowLegacyB2Delete = false;
    } else {
      this.allowLegacyB2Delete = this.env === 'production';
    }
  }

  resolveLibraryPurpose(mimeType: string): StorageUploadPurpose {
    const mime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
    if (mime.startsWith('image/')) return 'LIBRARY_IMAGE';
    if (mime.startsWith('video/')) return 'LIBRARY_VIDEO';
    return 'LIBRARY_DOCUMENT';
  }

  validateWorkspaceId(workspaceId?: string): string {
    const value = workspaceId === undefined ? DEFAULT_WORKSPACE_ID : workspaceId.trim();
    if (
      !value ||
      value.includes('..') ||
      value.includes('/') ||
      value.includes('\\') ||
      value.includes('\0') ||
      !WORKSPACE_ID_PATTERN.test(value)
    ) {
      throw new BadRequestException('Invalid workspace identifier');
    }
    return value;
  }

  private requireUuid(value: string | undefined, field: string): string {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (
      !trimmed ||
      trimmed.includes('..') ||
      trimmed.includes('/') ||
      trimmed.includes('\\') ||
      trimmed.includes('\0') ||
      !UUID_V4_OR_ANY_PATTERN.test(trimmed)
    ) {
      throw new BadRequestException(`Invalid or missing ${field}`);
    }
    return trimmed.toLowerCase();
  }

  private resolvePurposePath(context: StorageKeyContext): string {
    switch (context.purpose) {
      case 'LIBRARY_IMAGE':
        return 'library/images';
      case 'LIBRARY_VIDEO':
        return 'library/videos';
      case 'LIBRARY_DOCUMENT':
        return 'library/documents';
      case 'COURSE_COVER':
        return `courses/${this.requireUuid(context.courseId, 'courseId')}/covers`;
      case 'LESSON_VIDEO':
        return `courses/${this.requireUuid(context.courseId, 'courseId')}/lessons/${this.requireUuid(context.lessonId, 'lessonId')}/videos`;
      case 'LESSON_IMAGE':
        return `courses/${this.requireUuid(context.courseId, 'courseId')}/lessons/${this.requireUuid(context.lessonId, 'lessonId')}/images`;
      case 'LESSON_ATTACHMENT':
        return `courses/${this.requireUuid(context.courseId, 'courseId')}/lessons/${this.requireUuid(context.lessonId, 'lessonId')}/attachments`;
      case 'PROGRAM_COVER':
        return `programs/${this.requireUuid(context.programId, 'programId')}/covers`;
      case 'HOMEWORK_SUBMISSION':
        return `homework/${this.requireUuid(context.assignmentId, 'assignmentId')}/${this.requireUuid(context.submissionId, 'submissionId')}`;
      case 'HOMEWORK_ATTACHMENT':
        return `homework/${this.requireUuid(context.assignmentId, 'assignmentId')}/attachments`;
      case 'CERTIFICATE_TEMPLATE':
        return 'certificates/templates';
      case 'CERTIFICATE_EXTERNAL':
        return 'certificates/external';
      case 'ATTENDANCE_SIGNATURE':
        return `attendance/${this.requireUuid(context.sessionId, 'sessionId')}/signatures`;
      case 'USER_AVATAR':
        return `users/${this.requireUuid(context.userId, 'userId')}/avatars`;
      case 'SITE_LOGO':
        return 'site/logos';
      case 'SITE_BANNER':
        return 'site/banners';
      case 'TEMPORARY':
        return context.stagingScope
          ? `temporary/${context.stagingScope}`
          : 'temporary';
      default:
        throw new BadRequestException('Unsupported upload purpose');
    }
  }

  buildPrefix(context: StorageKeyContext): string {
    const workspaceId = this.validateWorkspaceId(context.workspaceId);
    const purposePath = this.resolvePurposePath(context);
    if (workspaceId === DEFAULT_WORKSPACE_ID) {
      return `${this.appPrefix}/${this.env}/${purposePath}`;
    }
    return `${this.appPrefix}/${this.env}/workspaces/${workspaceId}/${purposePath}`;
  }

  extractSafeExtension(originalName: string): string {
    if (typeof originalName !== 'string' || !originalName.trim() || originalName.includes('\0')) {
      throw new BadRequestException('A valid filename is required');
    }
    const base = basename(originalName.replace(/\\/g, '/').trim());
    const extension = extname(base).toLowerCase();
    if (!extension) return '';
    if (UNSAFE_EXTENSION_PATTERN.test(extension)) {
      throw new BadRequestException('Unsafe file extension');
    }
    return SAFE_EXTENSION_PATTERN.test(extension) ? extension : '';
  }

  buildKey(
    context: StorageKeyContext,
    originalName: string,
    options?: { driver?: StorageDriverType },
  ): string {
    if (context.purpose === 'CERTIFICATE_EXTERNAL' && options?.driver === 'b2') {
      throw new BadRequestException(
        'External certificates must remain in local storage',
      );
    }
    const prefix = this.buildPrefix(context);
    const safeExtension = this.extractSafeExtension(originalName);
    return `${prefix}/${randomUUID()}${safeExtension}`;
  }

  private hasUnsafeKeyCharacters(key: string): boolean {
    if (typeof key !== 'string' || !key) return true;
    if (
      key.startsWith('/') ||
      key.endsWith('/') ||
      key.includes('\\') ||
      key.includes('//') ||
      key.includes('\0') ||
      key.includes('..') ||
      key.includes('://')
    ) {
      return true;
    }
    return false;
  }

  private isExternalCertificateKey(key: string): boolean {
    return /\/certificates\/external\/[^/]+$/.test(key);
  }

  isStructuredKey(
    key: string,
    options?: {
      appPrefix?: string;
      env?: StorageEnvironment;
    },
  ): boolean {
    if (this.hasUnsafeKeyCharacters(key)) return false;
    const prefixSegment = options?.appPrefix ?? this.appPrefix;
    const envSegment = options?.env ?? this.env;
    const pattern = new RegExp(
      `^${prefixSegment}\\/${envSegment}\\/(?:workspaces\\/[a-z0-9][a-z0-9_-]{1,63}\\/)?(?:${STRUCTURED_PURPOSE_PATTERNS})\\/${FILENAME_UUID_V4_PATTERN}(?:\\.[a-z0-9]{1,10})?$`,
      'i',
    );
    return pattern.test(key);
  }

  private matchesTrustedReadPrefix(key: string): boolean {
    if (!this.trustedReadPrefixes.length || this.hasUnsafeKeyCharacters(key)) {
      return false;
    }
    return this.trustedReadPrefixes.some((prefix) => {
      if (!key.startsWith(prefix)) return false;
      const [appPrefix, env] = prefix.slice(0, -1).split('/');
      return this.isStructuredKey(key, {
        appPrefix,
        env: env as StorageEnvironment,
      });
    });
  }

  isLegacyB2Key(key: string): boolean {
    return !this.hasUnsafeKeyCharacters(key) && LEGACY_B2_KEY_PATTERN.test(key);
  }

  isLegacyLocalKey(key: string): boolean {
    return !this.hasUnsafeKeyCharacters(key) && LEGACY_LOCAL_KEY_PATTERN.test(key);
  }

  isReadableB2Key(key: string): boolean {
    if (this.hasUnsafeKeyCharacters(key) || this.isExternalCertificateKey(key)) {
      return false;
    }
    if (this.isStructuredKey(key, { env: this.env })) return true;
    if (this.isLegacyB2Key(key)) return true;
    return this.matchesTrustedReadPrefix(key);
  }

  isDeletableB2Key(key: string): boolean {
    if (this.hasUnsafeKeyCharacters(key) || this.isExternalCertificateKey(key)) {
      return false;
    }
    if (this.isStructuredKey(key, { env: this.env })) return true;
    return this.allowLegacyB2Delete && this.isLegacyB2Key(key);
  }

  isReadableLocalKey(key: string): boolean {
    if (this.hasUnsafeKeyCharacters(key)) return false;
    return (
      this.isStructuredKey(key, { env: this.env }) ||
      this.isLegacyLocalKey(key) ||
      this.matchesTrustedReadPrefix(key)
    );
  }

  isDeletableLocalKey(key: string): boolean {
    if (this.hasUnsafeKeyCharacters(key)) return false;
    return (
      this.isStructuredKey(key, { env: this.env }) ||
      this.isLegacyLocalKey(key)
    );
  }

  isManagedB2Key(key: string): boolean {
    return this.isReadableB2Key(key);
  }

  isManagedLocalKey(key: string): boolean {
    return this.isReadableLocalKey(key);
  }

  isWritableKey(key: string, driver: StorageDriverType): boolean {
    if (!this.isStructuredKey(key, { env: this.env })) return false;
    if (driver === 'b2' && this.isExternalCertificateKey(key)) return false;
    return true;
  }

  classifyKey(driver: string, key: string): StorageKeyClassification {
    if (this.isStructuredKey(key, { env: this.env })) return 'STRUCTURED';
    if (driver === 'b2' && this.isLegacyB2Key(key)) return 'LEGACY_B2';
    if (driver === 'local' && this.isLegacyLocalKey(key)) return 'LEGACY_LOCAL';
    return 'UNEXPECTED';
  }

  ownedB2Namespaces(): string[] {
    const namespaces = [`${this.appPrefix}/${this.env}/`];
    if (this.env === 'production') {
      namespaces.push('lets-learn/');
    }
    for (const prefix of this.trustedReadPrefixes) {
      if (!namespaces.includes(prefix)) {
        namespaces.push(prefix);
      }
    }
    return namespaces;
  }

  isOwnedB2Prefix(prefix: string): boolean {
    if (typeof prefix !== 'string' || !prefix || this.hasUnsafeKeyCharacters(prefix.replace(/\/$/, ''))) {
      return false;
    }
    return this.ownedB2Namespaces().some((ns) => prefix.startsWith(ns));
  }
}
