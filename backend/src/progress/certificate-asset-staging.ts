import { BadRequestException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises';
import { isIP } from 'node:net';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export type StagedAssetInfo = {
  frozenAssetId: string;
  assetHash: string;
  mimeType: string;
  sizeBytes: number;
  role: 'BACKGROUND' | 'ELEMENT_IMAGE';
};

export type PreparedCertificateAssets = Map<string, StagedAssetInfo>;

export type CertificateAssetRoots = {
  localRoot: string;
  frontendPublicRoot: string;
};

export const MAX_ASSET_BYTES = 10 * 1024 * 1024;

export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().replace(/^::ffff:/, '');
  if (isIP(normalized) === 4) {
    const parts = normalized.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (normalized === '::' || normalized === '::1') return true;
  if (
    normalized.startsWith('fc') ||
    normalized.startsWith('fd') ||
    normalized.startsWith('fe80') ||
    normalized.startsWith('ff')
  ) {
    return true;
  }
  return false;
}

export function detectImageMagicBytes(
  buffer: Buffer,
): { mimeType: 'image/png' | 'image/jpeg' | 'image/webp'; ext: string } | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export async function readSafeLocalAssetFile(
  root: string,
  relPath: string,
): Promise<Buffer> {
  const cleaned = relPath.replace(/^\/+/, '');
  const target = resolve(root, cleaned);
  const rel = relative(root, target);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new BadRequestException('Invalid local asset path');
  }
  const stat = await lstat(target);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new BadRequestException('Invalid local asset file');
  }
  const realRoot = await realpath(root);
  const realTarget = await realpath(target);
  const realRel = relative(realRoot, realTarget);
  if (!realRel || realRel.startsWith('..') || isAbsolute(realRel)) {
    throw new BadRequestException('Invalid local asset path');
  }
  if (stat.size <= 0 || stat.size > MAX_ASSET_BYTES) {
    throw new BadRequestException('Invalid certificate asset size');
  }
  return readFile(realTarget);
}

export async function fetchSafeRemoteAsset(url: string): Promise<Buffer> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BadRequestException('Invalid certificate asset URL');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    throw new BadRequestException('Unsupported certificate asset URL scheme');
  }
  const resolved = await lookup(parsed.hostname, { all: true });
  if (
    !resolved.length ||
    resolved.some((entry) => isPrivateOrReservedIp(entry.address))
  ) {
    throw new BadRequestException('Blocked private or invalid asset host');
  }
  const res = await fetch(parsed.toString(), {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new BadRequestException('Unable to fetch certificate asset');
  }
  const contentLength = Number(res.headers.get('content-length') ?? '0');
  if (contentLength > MAX_ASSET_BYTES) {
    throw new BadRequestException('Certificate asset exceeds size limit');
  }
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!buffer.length || buffer.length > MAX_ASSET_BYTES) {
    throw new BadRequestException('Invalid certificate asset size');
  }
  return buffer;
}

export async function loadCertificateAssetBuffer(
  url: string,
  roots: CertificateAssetRoots,
): Promise<Buffer> {
  if (url.startsWith('/images/')) {
    return readSafeLocalAssetFile(roots.frontendPublicRoot, url);
  }
  if (url.startsWith('/uploads/') || url.startsWith('/media/')) {
    const stripped = url.replace(/^\/(uploads|media)\//, '');
    return readSafeLocalAssetFile(roots.localRoot, stripped);
  }
  if (url.startsWith('https://')) {
    return fetchSafeRemoteAsset(url);
  }
  throw new BadRequestException('Unsupported certificate asset URL');
}

export async function stageCertificateAssetUrl(
  db: Pick<PrismaClient, 'frozenAsset'>,
  roots: CertificateAssetRoots,
  url: string,
  role: 'BACKGROUND' | 'ELEMENT_IMAGE',
): Promise<StagedAssetInfo> {
  const buffer = await loadCertificateAssetBuffer(url, roots);
  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new BadRequestException(
      'Unsupported or invalid certificate image asset',
    );
  }
  const assetHash = createHash('sha256').update(buffer).digest('hex');
  const storageKey = `certificate-snapshots/${assetHash}.${detected.ext}`;
  const fullPath = resolve(roots.localRoot, storageKey);
  await mkdir(dirname(fullPath), { recursive: true });
  try {
    const handle = await open(fullPath, 'wx');
    try {
      await handle.writeFile(buffer);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if ((error as { code?: string })?.code !== 'EEXIST') {
      throw error;
    }
  }

  const existing = await db.frozenAsset.findUnique({
    where: { assetHash },
    select: { id: true },
  });
  const record = existing
    ? existing
    : await db.frozenAsset.upsert({
        where: { assetHash },
        create: {
          assetHash,
          storageDriver: 'local',
          storageKey,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
          status: 'STAGED',
        },
        update: {},
        select: { id: true },
      });
  return {
    frozenAssetId: record.id,
    assetHash,
    mimeType: detected.mimeType,
    sizeBytes: buffer.length,
    role,
  };
}
