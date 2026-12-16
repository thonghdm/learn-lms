import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CertificateApprovalStatus,
  CertificateSource,
  Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { Db, isAdmin, RbacService } from '../rbac/rbac.service';
import {
  activeAcademicUser,
  managedOrgUnitIds,
} from '../team-center/team-scope.service';
import { paginateArray } from '../common/pagination';
import {
  isAcademicCertificationsEnabled,
  isFutureUtcCalendarDate,
  parseStrictCalendarDate,
  resolveSafeExternalCertPath,
  SAFE_INLINE_CERT_MIMES,
  validateExternalCertificateFile,
  verifyRealpathContainment,
} from './external-certificate-file.policy';
import type {
  CertificatesQueryDto,
  CreateExternalCertificateDto,
} from './learner-certificates.dto';

const ACADEMIC_ORGANIZATION_ID = 'default-academic';

export interface UploadedCertFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class LearnerCertificatesService {
  private readonly logger = new Logger(LearnerCertificatesService.name);
  private readonly storageDir = resolve(
    process.cwd(),
    'uploads',
    'external-certificates',
  );

  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}

  private async assertActiveAcademicLearner(
    db: Db,
    userId: string,
    sessionId?: string,
  ): Promise<{ id: string; email: string }> {
    if (sessionId) {
      const session = await db.authSession.findFirst({
        where: {
          id: sessionId,
          userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          user: { active: true },
        },
        select: { id: true },
      });
      if (!session) {
        throw new UnauthorizedException('Session invalid or expired');
      }
    }

    const learner = await db.user.findFirst({
      where: { id: userId, ...activeAcademicUser },
      select: { id: true, email: true },
    });
    if (!learner) {
      throw new ForbiddenException('Active academic membership required');
    }
    return learner;
  }

  private async removeUnreferencedFile(storageKey: string): Promise<boolean> {
    const fullPath = resolveSafeExternalCertPath(this.storageDir, storageKey);
    if (!fullPath) {
      return false;
    }

    let refs: number;
    try {
      refs = await this.db.certificate.count({
        where: { fileStorageKey: storageKey },
      });
    } catch {
      return false;
    }
    if (refs > 0) {
      return false;
    }

    try {
      const stats = await lstat(fullPath);
      if (stats.isSymbolicLink() || !stats.isFile()) {
        return false;
      }
      if (!(await verifyRealpathContainment(this.storageDir, fullPath))) {
        return false;
      }
      await unlink(fullPath);
      return true;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code === 'ENOENT') {
        return true;
      }
      return false;
    }
  }

  async list(userId: string, query: CertificatesQueryDto) {
    await this.assertActiveAcademicLearner(this.db, userId);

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

    const certificationsEnabled = await isAcademicCertificationsEnabled(this.db);
    return {
      items,
      pagination,
      counts,
      certificationsEnabled,
    };
  }

  async createExternal(
    userId: string,
    dto: CreateExternalCertificateDto,
    file?: UploadedCertFile,
    sessionId?: string,
  ) {
    const title = typeof dto.title === 'string' ? dto.title.trim() : '';
    const issuerName =
      typeof dto.issuerName === 'string' ? dto.issuerName.trim() : '';
    if (!title || title.length > 200) {
      throw new BadRequestException('Certificate title is required');
    }
    if (!issuerName || issuerName.length > 160) {
      throw new BadRequestException('Issuing organization is required');
    }

    const issuedAt = parseStrictCalendarDate(dto.issuedAt, 'issuedAt');
    if (isFutureUtcCalendarDate(issuedAt)) {
      throw new BadRequestException('Issue date cannot be in the future');
    }
    const expiresAt =
      dto.expiresAt && dto.expiresAt.trim()
        ? parseStrictCalendarDate(dto.expiresAt, 'expiresAt')
        : null;
    if (expiresAt && expiresAt < issuedAt) {
      throw new BadRequestException('Expiry date must be on or after issue date');
    }

    const validatedFile = validateExternalCertificateFile(file);
    await this.assertActiveAcademicLearner(this.db, userId, sessionId);
    if (!(await isAcademicCertificationsEnabled(this.db))) {
      throw new ConflictException(
        'Certifications module is currently disabled',
      );
    }

    const storageKey = `${randomUUID()}${validatedFile.extension}`;
    await mkdir(this.storageDir, { recursive: true });
    try {
      await writeFile(join(this.storageDir, storageKey), validatedFile.buffer, {
        flag: 'wx',
      });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | null)?.code;
      if (code !== 'EEXIST') {
        await this.removeUnreferencedFile(storageKey);
      }
      throw error;
    }

    let commitPending = false;
    try {
      const created = await this.db.$transaction(
        async (tx) => {
          const learner = await this.assertActiveAcademicLearner(
            tx,
            userId,
            sessionId,
          );
          if (!(await isAcademicCertificationsEnabled(tx))) {
            throw new ConflictException(
              'Certifications module is currently disabled',
            );
          }
          const record = await tx.certificate.create({
            data: {
              organizationId: ACADEMIC_ORGANIZATION_ID,
              userId,
              courseId: null,
              courseTitle: title,
              source: CertificateSource.EXTERNAL,
              approvalStatus: CertificateApprovalStatus.PENDING,
              approvedById: null,
              reviewedAt: null,
              reviewNote: null,
              issuerName,
              issuedAt,
              expiresAt,
              fileStorageKey: storageKey,
              fileName: validatedFile.originalname,
              fileMimeType: validatedFile.mimetype,
              fileSizeBytes: validatedFile.size,
            },
          });
          await tx.auditLog.create({
            data: {
              actorId: userId,
              actorEmail: learner.email,
              action: 'CERTIFICATE_EXTERNAL_CREATE',
              resourceType: 'Certificate',
              resourceId: record.id,
              resourceName: record.courseTitle,
              source: 'HTTP',
              auditScope: 'ACADEMIC',
              organizationId: 'default-academic',
            },
          });
          commitPending = true;
          return record;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );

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
    } catch (error) {
      if (!commitPending) {
        const cleaned = await this.removeUnreferencedFile(storageKey);
        if (!cleaned) {
          this.logger.warn(
            `External certificate rollback cleanup skipped or failed for key ${storageKey}`,
          );
        }
      }
      throw error;
    }
  }

  async getFile(
    certificateId: string,
    actor: { id: string; role?: string; sessionId?: string },
  ) {
    const cert = await this.db.certificate.findFirst({
      where: {
        id: certificateId,
        organizationId: ACADEMIC_ORGANIZATION_ID,
        source: CertificateSource.EXTERNAL,
      },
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

    if (cert.userId === actor.id) {
      await this.assertActiveAcademicLearner(this.db, actor.id, actor.sessionId);
    } else {
      const rbacActor = await this.rbac.user(actor.id);
      if (!rbacActor.active) {
        throw new ForbiddenException(
          'You do not have access to this certificate file',
        );
      }
      const isSystemAdmin = isAdmin(rbacActor);
      let canViewByTeam = false;
      if (!isSystemAdmin && cert.user.orgUnitId) {
        const managed = await managedOrgUnitIds(this.db, actor.id);
        canViewByTeam = managed.includes(cert.user.orgUnitId);
      }
      if (!isSystemAdmin && !canViewByTeam) {
        throw new ForbiddenException(
          'You do not have access to this certificate file',
        );
      }
    }

    const fullPath = resolveSafeExternalCertPath(
      this.storageDir,
      cert.fileStorageKey,
    );
    if (!fullPath) {
      throw new NotFoundException('Certificate file not found');
    }

    let stats;
    try {
      stats = await lstat(fullPath);
    } catch {
      throw new NotFoundException('Certificate file missing on disk');
    }
    if (
      stats.isSymbolicLink() ||
      !stats.isFile() ||
      !(await verifyRealpathContainment(this.storageDir, fullPath))
    ) {
      throw new NotFoundException('Certificate file missing on disk');
    }

    const rawMime = (cert.fileMimeType ?? '').trim().toLowerCase();
    const inline = SAFE_INLINE_CERT_MIMES.has(rawMime);

    return {
      stream: createReadStream(fullPath),
      fileName: cert.fileName ?? 'certificate',
      mimeType: inline ? rawMime : 'application/octet-stream',
      inline,
    };
  }

  async removeExternal(
    userId: string,
    certificateId: string,
    sessionId?: string,
  ) {
    const deleted = await this.rbac.mutate(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Certificate" WHERE "id" = ${certificateId} FOR UPDATE`;
      const learner = await this.assertActiveAcademicLearner(
        tx,
        userId,
        sessionId,
      );

      const cert = await tx.certificate.findFirst({
        where: {
          id: certificateId,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId,
          source: CertificateSource.EXTERNAL,
        },
        select: {
          id: true,
          courseTitle: true,
          approvalStatus: true,
          fileStorageKey: true,
        },
      });
      if (!cert) {
        throw new NotFoundException('External certificate not found');
      }
      if (cert.approvalStatus === CertificateApprovalStatus.APPROVED) {
        throw new ForbiddenException('Approved certificates cannot be deleted');
      }

      const removed = await tx.certificate.deleteMany({
        where: {
          id: cert.id,
          organizationId: ACADEMIC_ORGANIZATION_ID,
          userId,
          source: CertificateSource.EXTERNAL,
          approvalStatus: {
            in: [
              CertificateApprovalStatus.PENDING,
              CertificateApprovalStatus.REJECTED,
            ],
          },
        },
      });
      if (removed.count !== 1) {
        throw new ConflictException('Certificate state changed');
      }

      await tx.auditLog.create({
        data: {
          actorId: userId,
          actorEmail: learner.email,
          action: 'CERTIFICATE_EXTERNAL_DELETE',
          resourceType: 'Certificate',
          resourceId: cert.id,
          resourceName: cert.courseTitle,
          source: 'HTTP',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          metadataJson: { previousStatus: cert.approvalStatus },
        },
      });

      return { fileStorageKey: cert.fileStorageKey };
    });

    if (deleted.fileStorageKey) {
      const cleaned = await this.removeUnreferencedFile(deleted.fileStorageKey);
      if (!cleaned) {
        this.logger.warn(
          `External certificate file cleanup incomplete for key ${deleted.fileStorageKey}`,
        );
      }
    }

    return { deleted: true };
  }
}
