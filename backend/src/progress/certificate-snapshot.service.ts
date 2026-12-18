import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { lstat, mkdir, open, readFile, realpath } from 'node:fs/promises';
import { isIP } from 'node:net';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { isAdmin, RbacService } from '../rbac/rbac.service';
import { managedOrgUnitIds } from '../team-center/team-scope.service';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

type Db = PrismaService | Prisma.TransactionClient;

export type StagedAssetInfo = {
  frozenAssetId: string;
  assetHash: string;
  mimeType: string;
  sizeBytes: number;
  role: 'BACKGROUND' | 'ELEMENT_IMAGE';
};

export type PreparedCertificateAssets = Map<string, StagedAssetInfo>;

const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const RENDER_CONTRACT_VERSION = 'cert-v1';
const PINNED_FONTS = [
  { family: 'Inter', weight: '400;600;700', subset: 'latin,vietnamese' },
  { family: 'Noto Sans TC', weight: '400;600;700', subset: 'chinese-traditional' },
  { family: 'Playfair Display', weight: '600;700', subset: 'latin,vietnamese' },
];

function isPrivateOrReservedIp(ip: string): boolean {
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

function detectImageMagicBytes(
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

function formatDisplayName(user: {
  firstName?: string | null;
  lastName?: string | null;
  username: string;
}): string {
  const full = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
  return full || user.username;
}

function collectTemplateAssetUrls(template: {
  backgroundUrl?: string | null;
  configJson: Prisma.JsonValue;
}): Array<{ url: string; role: 'BACKGROUND' | 'ELEMENT_IMAGE' }> {
  const urls: Array<{ url: string; role: 'BACKGROUND' | 'ELEMENT_IMAGE' }> = [];
  if (template.backgroundUrl?.trim()) {
    urls.push({ url: template.backgroundUrl.trim(), role: 'BACKGROUND' });
  }
  const config =
    template.configJson &&
    typeof template.configJson === 'object' &&
    !Array.isArray(template.configJson)
      ? (template.configJson as Record<string, unknown>)
      : null;
  if (config && Array.isArray(config.elements)) {
    for (const el of config.elements) {
      if (!el || typeof el !== 'object') continue;
      const item = el as Record<string, unknown>;
      for (const key of ['src', 'imageUrl', 'url']) {
        const val = item[key];
        if (typeof val === 'string' && val.trim()) {
          urls.push({ url: val.trim(), role: 'ELEMENT_IMAGE' });
        }
      }
    }
  }
  return urls;
}

@Injectable()
export class CertificateSnapshotService {
  private readonly logger = new Logger(CertificateSnapshotService.name);
  private readonly localRoot: string;
  private readonly frontendPublicRoot: string;

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {
    this.localRoot = resolve(
      process.env.MEDIA_LOCAL_DIR || resolve(process.cwd(), 'uploads'),
    );
    this.frontendPublicRoot = resolve(
      process.cwd(),
      '..',
      'frontend',
      'public',
    );
  }

  private async readSafeLocalFile(root: string, relPath: string): Promise<Buffer> {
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

  private async fetchSafeRemoteAsset(url: string): Promise<Buffer> {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BadRequestException('Invalid certificate asset URL');
    }
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password
    ) {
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

  private async loadAssetBuffer(url: string): Promise<Buffer> {
    if (url.startsWith('/images/')) {
      return this.readSafeLocalFile(this.frontendPublicRoot, url);
    }
    if (url.startsWith('/uploads/') || url.startsWith('/media/')) {
      const stripped = url.replace(/^\/(uploads|media)\//, '');
      return this.readSafeLocalFile(this.localRoot, stripped);
    }
    if (url.startsWith('https://')) {
      return this.fetchSafeRemoteAsset(url);
    }
    throw new BadRequestException('Unsupported certificate asset URL');
  }

  async stageAssetUrl(
    url: string,
    role: 'BACKGROUND' | 'ELEMENT_IMAGE',
  ): Promise<StagedAssetInfo> {
    const buffer = await this.loadAssetBuffer(url);
    const detected = detectImageMagicBytes(buffer);
    if (!detected) {
      throw new BadRequestException(
        'Unsupported or invalid certificate image asset',
      );
    }
    const assetHash = createHash('sha256').update(buffer).digest('hex');
    const storageKey = `certificate-snapshots/${assetHash}.${detected.ext}`;
    const fullPath = resolve(this.localRoot, storageKey);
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

    const existing = await this.db.frozenAsset.findUnique({
      where: { assetHash },
      select: { id: true },
    });
    const record = existing
      ? existing
      : await this.db.frozenAsset.upsert({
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

  async prepareTemplateAssetsByTemplateId(
    templateId?: string | null,
  ): Promise<PreparedCertificateAssets> {
    const prepared: PreparedCertificateAssets = new Map();
    const template = templateId
      ? await this.db.certificateTemplate.findUnique({
          where: { id: templateId },
        })
      : await this.db.certificateTemplate.findFirst({
          where: { isDefault: true, status: 'ACTIVE' },
          orderBy: { createdAt: 'asc' },
        });
    if (!template) return prepared;
    for (const entry of collectTemplateAssetUrls(template)) {
      if (prepared.has(entry.url)) continue;
      const staged = await this.stageAssetUrl(entry.url, entry.role);
      prepared.set(entry.url, staged);
    }
    return prepared;
  }

  async prepareForCourseId(
    courseId: string,
  ): Promise<PreparedCertificateAssets> {
    const course = await this.db.course.findUnique({
      where: { id: courseId },
      select: { certificateTemplateId: true },
    });
    return this.prepareTemplateAssetsByTemplateId(
      course?.certificateTemplateId ?? null,
    );
  }

  async prepareForCertificateId(
    certificateId: string,
  ): Promise<PreparedCertificateAssets> {
    const cert = await this.db.certificate.findUnique({
      where: { id: certificateId },
      select: { source: true, courseId: true },
    });
    if (!cert || cert.source !== 'COURSE' || !cert.courseId) {
      return new Map();
    }
    const course = await this.db.course.findUnique({
      where: { id: cert.courseId },
      select: { certificateTemplateId: true },
    });
    return this.prepareTemplateAssetsByTemplateId(
      course?.certificateTemplateId ?? null,
    );
  }

  private rewriteLayoutWithFrozenAssets(
    certificateId: string,
    configJson: Prisma.JsonValue,
    assetMap: Map<string, StagedAssetInfo>,
  ): Prisma.JsonValue {
    if (!configJson || typeof configJson !== 'object' || Array.isArray(configJson)) {
      return configJson;
    }
    const clone = JSON.parse(JSON.stringify(configJson)) as Record<
      string,
      unknown
    >;
    if (Array.isArray(clone.elements)) {
      clone.elements = clone.elements.map((el) => {
        if (!el || typeof el !== 'object') return el;
        const item = { ...(el as Record<string, unknown>) };
        for (const key of ['src', 'imageUrl', 'url']) {
          const val = item[key];
          if (typeof val === 'string' && assetMap.has(val.trim())) {
            const info = assetMap.get(val.trim())!;
            item[key] = `/learner/certificates/${certificateId}/snapshot-assets/${info.assetHash}`;
          }
        }
        return item;
      });
    }
    return clone as Prisma.JsonValue;
  }

  async createSnapshotInTx(
    tx: Db,
    certificateId: string,
    preparedAssets?: PreparedCertificateAssets,
  ) {
    const existing = await tx.certificateSnapshot.findUnique({
      where: { certificateId },
      select: { id: true },
    });
    if (existing) return existing;

    const cert = await tx.certificate.findUnique({
      where: { id: certificateId },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            orgUnitId: true,
            orgUnit: { select: { id: true, code: true, nameI18n: true } },
          },
        },
      },
    });
    if (!cert || cert.approvalStatus !== 'APPROVED') return null;

    const approver = cert.approvedById
      ? await tx.user.findUnique({
          where: { id: cert.approvedById },
          select: { id: true, username: true, firstName: true, lastName: true },
        })
      : null;

    if (cert.source === 'EXTERNAL') {
      return tx.certificateSnapshot.create({
        data: {
          certificateId: cert.id,
          snapshotVersion: 1,
          renderContractVersion: 'external-v1',
          snapshotJson: {
            schemaVersion: 1,
            renderContractVersion: 'external-v1',
            certificateId: cert.id,
            source: 'EXTERNAL',
            organizationId: cert.organizationId,
            learnerDisplayName: formatDisplayName(cert.user),
            username: cert.user.username,
            employeeCode: cert.user.employeeCode ?? null,
            orgUnitId: cert.user.orgUnit?.id ?? null,
            orgUnitCode: cert.user.orgUnit?.code ?? null,
            orgUnitNameI18n: cert.user.orgUnit?.nameI18n ?? null,
            courseTitle: cert.courseTitle,
            issuerName: cert.issuerName ?? null,
            issuedAt: cert.issuedAt?.toISOString() ?? null,
            expiresAt: cert.expiresAt?.toISOString() ?? null,
            reviewedAt: cert.reviewedAt?.toISOString() ?? null,
            approvedById: approver?.id ?? cert.approvedById ?? null,
            approvedByDisplayName: approver
              ? formatDisplayName(approver)
              : null,
            reviewNote: cert.reviewNote ?? null,
            fileStorageKey: cert.fileStorageKey ?? null,
            fileName: cert.fileName ?? null,
            fileMimeType: cert.fileMimeType ?? null,
            fileSizeBytes: cert.fileSizeBytes ?? null,
          } as Prisma.InputJsonValue,
        },
      });
    }

    const course = cert.courseId
      ? await tx.course.findFirst({
          where: { id: cert.courseId, organizationId: ACADEMIC_ORGANIZATION_ID },
          select: {
            id: true,
            title: true,
            code: true,
            trainingHours: true,
            certificateTemplateId: true,
            author: { select: { username: true, firstName: true, lastName: true } },
          },
        })
      : null;

    const template =
      (course?.certificateTemplateId
        ? await tx.certificateTemplate.findUnique({
            where: { id: course.certificateTemplateId },
          })
        : null) ??
      (await tx.certificateTemplate.findFirst({
        where: { isDefault: true, status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
      }));

    const assetMap: PreparedCertificateAssets = new Map(preparedAssets ?? []);
    if (template) {
      for (const entry of collectTemplateAssetUrls(template)) {
        if (assetMap.has(entry.url)) continue;
        const staged = await this.stageAssetUrl(entry.url, entry.role);
        assetMap.set(entry.url, staged);
      }
    }

    const bgInfo =
      template?.backgroundUrl && assetMap.has(template.backgroundUrl.trim())
        ? assetMap.get(template.backgroundUrl.trim())!
        : null;
    const frozenBackgroundUrl = bgInfo
      ? `/learner/certificates/${cert.id}/snapshot-assets/${bgInfo.assetHash}`
      : template?.backgroundUrl ?? null;

    const layoutConfig = template
      ? this.rewriteLayoutWithFrozenAssets(cert.id, template.configJson, assetMap)
      : {};

    const snapshotJson = {
      schemaVersion: 1,
      renderContractVersion: RENDER_CONTRACT_VERSION,
      pinnedFonts: PINNED_FONTS,
      certificateId: cert.id,
      source: 'COURSE',
      organizationId: cert.organizationId,
      learnerDisplayName: formatDisplayName(cert.user),
      username: cert.user.username,
      employeeCode: cert.user.employeeCode ?? null,
      orgUnitId: cert.user.orgUnit?.id ?? null,
      orgUnitCode: cert.user.orgUnit?.code ?? null,
      orgUnitNameI18n: cert.user.orgUnit?.nameI18n ?? null,
      courseId: cert.courseId ?? null,
      courseTitle: course?.title ?? cert.courseTitle,
      courseCode: course?.code ?? null,
      trainingHours: course?.trainingHours ?? null,
      instructorName: course?.author
        ? formatDisplayName(course.author)
        : null,
      completedAt: cert.createdAt.toISOString(),
      issuedAt: cert.issuedAt?.toISOString() ?? null,
      expiresAt: cert.expiresAt?.toISOString() ?? null,
      reviewedAt: cert.reviewedAt?.toISOString() ?? null,
      approvedById: approver?.id ?? cert.approvedById ?? null,
      approvedByDisplayName: approver ? formatDisplayName(approver) : null,
      reviewNote: cert.reviewNote ?? null,
      templateId: template?.id ?? null,
      templateNameI18n: template?.nameI18n ?? null,
      backgroundUrl: frozenBackgroundUrl,
      layoutConfig,
      frozenAssetHashes: [...assetMap.values()].map((a) => ({
        assetHash: a.assetHash,
        role: a.role,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
      })),
    };

    const snapshot = await tx.certificateSnapshot.create({
      data: {
        certificateId: cert.id,
        snapshotVersion: 1,
        renderContractVersion: RENDER_CONTRACT_VERSION,
        snapshotJson: snapshotJson as Prisma.InputJsonValue,
      },
    });

    const seenAssets = new Set<string>();
    for (const info of assetMap.values()) {
      const dedupeKey = `${info.frozenAssetId}:${info.role}`;
      if (seenAssets.has(dedupeKey)) continue;
      seenAssets.add(dedupeKey);
      await tx.certificateSnapshotAsset.create({
        data: {
          snapshotId: snapshot.id,
          frozenAssetId: info.frozenAssetId,
          role: info.role,
        },
      });
      await tx.frozenAsset.update({
        where: { id: info.frozenAssetId },
        data: { status: 'ACTIVE' },
      });
    }

    return snapshot;
  }

  async getSnapshotAsset(
    certificateId: string,
    assetHash: string,
    actor: { id: string; sessionId?: string },
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const cert = await this.db.certificate.findFirst({
      where: {
        id: certificateId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        approvalStatus: 'APPROVED',
      },
      include: {
        user: { select: { orgUnitId: true } },
        snapshot: {
          include: {
            assets: {
              include: { frozenAsset: true },
            },
          },
        },
      },
    });
    if (!cert || !cert.snapshot) {
      throw new NotFoundException('Certificate snapshot asset not found');
    }

    const rbacActor = await this.rbac.user(actor.id, this.db);
    if (!rbacActor.active) {
      throw new ForbiddenException('Permission denied');
    }
    if (cert.userId !== actor.id && !isAdmin(rbacActor)) {
      const allowedOrgUnitIds = await managedOrgUnitIds(this.db, actor.id);
      if (
        !cert.user.orgUnitId ||
        !allowedOrgUnitIds.includes(cert.user.orgUnitId)
      ) {
        throw new ForbiddenException('Permission denied');
      }
    }

    const link = cert.snapshot.assets.find(
      (a) => a.frozenAsset.assetHash === assetHash,
    );
    if (!link) {
      throw new NotFoundException('Certificate snapshot asset not found');
    }

    let buffer: Buffer;
    try {
      buffer = await this.readSafeLocalFile(
        this.localRoot,
        link.frozenAsset.storageKey,
      );
    } catch {
      this.logger.warn(
        `Missing frozen certificate asset ${link.frozenAsset.storageKey} for certificate ${certificateId}`,
      );
      throw new InternalServerErrorException(
        'Frozen certificate asset is missing',
      );
    }

    const actualHash = createHash('sha256').update(buffer).digest('hex');
    if (actualHash !== link.frozenAsset.assetHash) {
      this.logger.warn(
        `Corrupted frozen certificate asset ${link.frozenAsset.storageKey} for certificate ${certificateId}`,
      );
      throw new InternalServerErrorException(
        'Frozen certificate asset integrity check failed',
      );
    }

    return { buffer, mimeType: link.frozenAsset.mimeType };
  }

  async cleanupStagedOrphanAssets(ttlMs = 24 * 60 * 60 * 1000) {
    const cutoff = new Date(Date.now() - ttlMs);
    const orphans = await this.db.frozenAsset.findMany({
      where: {
        status: 'STAGED',
        createdAt: { lt: cutoff },
        certificates: { none: {} },
      },
      select: { id: true, storageKey: true },
    });
    let removed = 0;
    for (const orphan of orphans) {
      const deleted = await this.db.frozenAsset.deleteMany({
        where: {
          id: orphan.id,
          status: 'STAGED',
          certificates: { none: {} },
        },
      });
      if (deleted.count === 1) {
        removed += 1;
      }
    }
    return { removed };
  }
}
