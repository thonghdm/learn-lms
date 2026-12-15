import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CertificateApprovalStatus, CertificateSource } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { hasPermission, RbacService } from '../rbac/rbac.service';
import { managedOrgUnitIds } from '../team-center/team-scope.service';
import { paginateArray } from '../common/pagination';
import type {
  CertificatesQueryDto,
  CreateExternalCertificateDto,
} from './learner-certificates.dto';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
};

export interface UploadedCertFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class LearnerCertificatesService {
  private readonly storageDir = resolve(
    process.cwd(),
    'uploads',
    'external-certificates',
  );

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  async list(userId: string, query: CertificatesQueryDto) {
    const sourceFilter =
      query.source === 'COURSE' || query.source === 'EXTERNAL'
        ? query.source
        : 'ALL';
    const q = (query.q ?? '').trim().toLowerCase();

    const rows = await this.db.certificate.findMany({
      where: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
      },
      orderBy: [{ createdAt: 'desc' }, { issuedAt: 'desc' }],
    });

    const courseIds = Array.from(
      new Set(
        rows
          .map((r) => r.courseId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const courses = courseIds.length
      ? await this.db.course.findMany({
          where: { id: { in: courseIds } },
          select: { id: true, imageUrl: true, code: true },
        })
      : [];
    const courseMap = new Map(courses.map((c) => [c.id, c]));

    const mapped = rows.map((row) => {
      const course = row.courseId ? courseMap.get(row.courseId) : undefined;
      return {
        id: row.id,
        source: row.source,
        approvalStatus: row.approvalStatus,
        title: row.courseTitle,
        courseId: row.courseId,
        courseCode: course?.code ?? null,
        courseImageUrl: course?.imageUrl ?? null,
        issuerName: row.issuerName,
        issuedAt: row.issuedAt?.toISOString() ?? null,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        reviewNote: row.reviewNote,
        hasFile: Boolean(row.fileStorageKey),
        fileName: row.fileName,
        fileMimeType: row.fileMimeType,
        createdAt: row.createdAt.toISOString(),
      };
    });

    const searched = q
      ? mapped.filter(
          (item) =>
            item.title.toLowerCase().includes(q) ||
            (item.issuerName?.toLowerCase().includes(q) ?? false) ||
            (item.courseCode?.toLowerCase().includes(q) ?? false),
        )
      : mapped;

    const counts = {
      all: searched.length,
      course: searched.filter((i) => i.source === CertificateSource.COURSE).length,
      external: searched.filter((i) => i.source === CertificateSource.EXTERNAL).length,
      pending: searched.filter((i) => i.approvalStatus === CertificateApprovalStatus.PENDING).length,
    };

    const filtered =
      sourceFilter === 'ALL'
        ? searched
        : searched.filter((i) => i.source === sourceFilter);

    const { items, pagination } = paginateArray(filtered, query, {
      defaultPageSize: 12,
    });

    return {
      items,
      pagination,
      counts,
    };
  }

  async createExternal(
    userId: string,
    dto: CreateExternalCertificateDto,
    file?: UploadedCertFile,
  ) {
    if (!file) {
      throw new BadRequestException('Certificate file is required');
    }
    if (file.size > MAX_FILE_BYTES) {
      throw new BadRequestException('File size must not exceed 10MB');
    }

    const mime = file.mimetype.toLowerCase();
    const ext = ALLOWED_MIME_EXT[mime];
    if (!ext) {
      throw new BadRequestException('Only PDF, JPG, and PNG files are allowed');
    }

    const issuedAt = new Date(dto.issuedAt);
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    if (Number.isNaN(issuedAt.getTime())) {
      throw new BadRequestException('Invalid issuedAt date');
    }
    if (expiresAt && Number.isNaN(expiresAt.getTime())) {
      throw new BadRequestException('Invalid expiresAt date');
    }
    if (expiresAt && expiresAt < issuedAt) {
      throw new BadRequestException('Expiry date must be on or after issue date');
    }

    const storageKey = `${randomUUID()}${ext}`;
    await mkdir(this.storageDir, { recursive: true });
    await writeFile(join(this.storageDir, storageKey), file.buffer);

    const safeName =
      file.originalname
        .replace(/[^\w.\-\s()]/g, '_')
        .trim()
        .slice(0, 140) || `certificate${extname(storageKey)}`;

    const created = await this.db.certificate.create({
      data: {
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
        courseId: null,
        courseTitle: dto.title.trim(),
        source: CertificateSource.EXTERNAL,
        approvalStatus: CertificateApprovalStatus.PENDING,
        issuerName: dto.issuerName.trim(),
        issuedAt,
        expiresAt,
        fileStorageKey: storageKey,
        fileName: safeName,
        fileMimeType: mime === 'image/jpg' ? 'image/jpeg' : mime,
        fileSizeBytes: file.size,
      },
    });

    return {
      id: created.id,
      source: created.source,
      approvalStatus: created.approvalStatus,
      title: created.courseTitle,
      issuerName: created.issuerName,
      issuedAt: created.issuedAt?.toISOString() ?? null,
      expiresAt: created.expiresAt?.toISOString() ?? null,
      fileName: created.fileName,
      fileMimeType: created.fileMimeType,
    };
  }

  async getFile(
    certificateId: string,
    actor: { id: string; role?: string },
  ) {
    const cert = await this.db.certificate.findFirst({
      where: { id: certificateId, organizationId: ACADEMIC_ORGANIZATION_ID },
      select: {
        id: true,
        userId: true,
        fileStorageKey: true,
        fileName: true,
        fileMimeType: true,
        user: { select: { orgUnitId: true } },
      },
    });

    if (!cert || !cert.fileStorageKey) {
      throw new NotFoundException('Certificate file not found');
    }
    if (cert.userId !== actor.id) {
      const rbacActor = await this.rbac.user(actor.id);
      const canViewByRbac = hasPermission(rbacActor, 'certificate', 'view');
      let canViewByTeam = false;
      if (!canViewByRbac && cert.user.orgUnitId) {
        const managed = await managedOrgUnitIds(this.db, actor.id);
        canViewByTeam = managed.includes(cert.user.orgUnitId);
      }
      if (!canViewByRbac && !canViewByTeam) {
        throw new ForbiddenException('You do not have access to this certificate file');
      }
    }

    // Prevent path traversal
    if (cert.fileStorageKey.includes('/') || cert.fileStorageKey.includes('\\') || cert.fileStorageKey.includes('..')) {
      throw new NotFoundException('Certificate file not found');
    }

    const fullPath = join(this.storageDir, cert.fileStorageKey);
    if (!existsSync(fullPath)) {
      throw new NotFoundException('Certificate file missing on disk');
    }

    return {
      stream: createReadStream(fullPath),
      fileName: cert.fileName ?? 'certificate',
      mimeType: cert.fileMimeType ?? 'application/octet-stream',
    };
  }

  async removeExternal(userId: string, certificateId: string) {
    const cert = await this.db.certificate.findFirst({
      where: {
        id: certificateId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        userId,
        source: CertificateSource.EXTERNAL,
      },
    });
    if (!cert) {
      throw new NotFoundException('External certificate not found');
    }
    if (cert.approvalStatus === CertificateApprovalStatus.APPROVED) {
      throw new ForbiddenException('Approved certificates cannot be deleted');
    }

    await this.db.certificate.delete({ where: { id: cert.id } });

    if (cert.fileStorageKey && !cert.fileStorageKey.includes('..')) {
      const fullPath = join(this.storageDir, cert.fileStorageKey);
      if (existsSync(fullPath)) {
        await unlink(fullPath).catch(() => undefined);
      }
    }

    return { deleted: true };
  }
}
