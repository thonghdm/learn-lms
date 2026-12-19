import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { isAdmin, RbacService } from '../rbac/rbac.service';
import { managedOrgUnitIds } from '../team-center/team-scope.service';
import {
  type CertificateAssetRoots,
  type PreparedCertificateAssets,
  type StagedAssetInfo,
  readSafeLocalAssetFile,
  stageCertificateAssetUrl,
} from './certificate-asset-staging';
import { collectTemplateAssetUrls } from './certificate-layout-assets';
import {
  RENDER_CONTRACT_VERSION,
  buildCourseCertificateSnapshotPayload,
  buildExternalCertificateSnapshotPayload,
} from './certificate-snapshot-payload';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

type Db = PrismaService | Prisma.TransactionClient;

export type { PreparedCertificateAssets, StagedAssetInfo };

@Injectable()
export class CertificateSnapshotService {
  private readonly logger = new Logger(CertificateSnapshotService.name);
  private readonly roots: CertificateAssetRoots;

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {
    this.roots = {
      localRoot: resolve(
        process.env.MEDIA_LOCAL_DIR || resolve(process.cwd(), 'uploads'),
      ),
      frontendPublicRoot: resolve(process.cwd(), '..', 'frontend', 'public'),
    };
  }

  async stageAssetUrl(
    url: string,
    role: 'BACKGROUND' | 'ELEMENT_IMAGE',
  ): Promise<StagedAssetInfo> {
    return stageCertificateAssetUrl(this.db, this.roots, url, role);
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
          snapshotJson: buildExternalCertificateSnapshotPayload({
            cert,
            approver,
          }),
        },
      });
    }

    const course = cert.courseId
      ? await tx.course.findFirst({
          where: {
            id: cert.courseId,
            organizationId: ACADEMIC_ORGANIZATION_ID,
          },
          select: {
            id: true,
            title: true,
            code: true,
            trainingHours: true,
            certificateTemplateId: true,
            author: {
              select: { username: true, firstName: true, lastName: true },
            },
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

    const snapshotJson = buildCourseCertificateSnapshotPayload({
      cert,
      course,
      template,
      approver,
      assetMap,
    });

    const snapshot = await tx.certificateSnapshot.create({
      data: {
        certificateId: cert.id,
        snapshotVersion: 1,
        renderContractVersion: RENDER_CONTRACT_VERSION,
        snapshotJson,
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
      buffer = await readSafeLocalAssetFile(
        this.roots.localRoot,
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
