import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CertificateApprovalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import { ApprovalsQueryDto, ReviewCertificateDto } from './template.dto';
@Injectable()
export class CertificatesAdminService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list(query: ApprovalsQueryDto) {
    const { page, pageSize, status, search } = query;
    const where: Prisma.CertificateWhereInput = {
      organizationId: 'default-academic',
      ...(search?.trim()
        ? {
            OR: [
              { courseTitle: { contains: search.trim(), mode: 'insensitive' } },
              {
                user: {
                  OR: ['username', 'email', 'firstName', 'lastName'].map(
                    (key) => ({
                      [key]: { contains: search.trim(), mode: 'insensitive' },
                    }),
                  ),
                },
              },
            ],
          }
        : {}),
    };
    const filtered = {
      ...where,
      ...(status && status !== 'ALL' ? { approvalStatus: status } : {}),
    };
    const [items, total, grouped] = await this.db.$transaction([
      this.db.certificate.findMany({
        where: filtered,
        include: { user: { select: userSummary } },
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { id: 'asc' },
      }),
      this.db.certificate.count({ where: filtered }),
      this.db.certificate.groupBy({
        by: ['approvalStatus'],
        where,
        _count: { _all: true },
      }),
    ]);
    const counts = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
    for (const group of grouped)
      counts[group.approvalStatus] = group._count._all;
    return { items, pagination: pagination(page, pageSize, total), counts };
  }
  async preview(id: string) {
    const certificate = await this.db.certificate.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        user: {
          select: {
            ...userSummary,
            employeeCode: true,
            orgUnit: { select: { nameI18n: true } },
          },
        },
      },
    });
    if (!certificate) throw new NotFoundException('Certificate not found');
    const template = await this.db.certificateTemplate.findFirst({
      where: { isDefault: true, status: 'ACTIVE' },
    });
    return {
      template,
      approvalStatus: certificate.approvalStatus,
      values: {
        studentName:
          [certificate.user.firstName, certificate.user.lastName]
            .filter(Boolean)
            .join(' ') || certificate.user.username,
        employeeCode: certificate.user.employeeCode,
        orgUnitNameI18n: certificate.user.orgUnit?.nameI18n ?? null,
        courseTitle: certificate.courseTitle,
        courseHours: null,
        issuedAt: certificate.issuedAt,
        expiresAt: certificate.expiresAt,
        certificateCode: certificate.id,
      },
    };
  }
  review(
    id: string,
    actorId: string,
    status: CertificateApprovalStatus,
    dto: ReviewCertificateDto,
  ) {
    return this.rbac.mutate(async (db) => {
      const certificate = await db.certificate.findFirst({
        where: { id, organizationId: 'default-academic' },
      });
      if (!certificate) throw new NotFoundException('Certificate not found');
      if (certificate.approvalStatus !== 'PENDING')
        throw new ConflictException('Certificate is already reviewed');
      return db.certificate.update({
        where: { id },
        data: {
          approvalStatus: status,
          approvedById: actorId,
          reviewedAt: new Date(),
          reviewNote: dto.reviewNote,
          issuedAt: status === 'APPROVED' ? new Date() : certificate.issuedAt,
        },
      });
    });
  }
}
