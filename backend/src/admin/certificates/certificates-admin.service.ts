import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CertificateApprovalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RbacService } from '../../rbac/rbac.service';
import {
  activeAcademicMembership,
  activeAcademicUser,
} from '../../team-center/team-scope.service';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import { ApprovalsQueryDto, ReviewCertificateDto } from './template.dto';
export interface CertificateScope {
  allowedOrgUnitIds?: string[];
  actorId?: string;
  enforceNonSelfReview?: boolean;
}

const reviewEligibility = {
  active: true,
  memberships: { where: activeAcademicMembership, select: { id: true } },
} satisfies Prisma.UserSelect;

function isEligibleForTeamReview(user: {
  active: boolean;
  memberships: { id: string }[];
}) {
  return user.active && user.memberships.length > 0;
}
@Injectable()
export class CertificatesAdminService {
  constructor(
    private readonly db: PrismaService,
    private readonly rbac: RbacService,
  ) {}
  async list(query: ApprovalsQueryDto, scope?: CertificateScope) {
    const { page, pageSize, status, search } = query;
    const where: Prisma.CertificateWhereInput = {
      organizationId: 'default-academic',
      ...(scope?.allowedOrgUnitIds
        ? { user: { orgUnitId: { in: scope.allowedOrgUnitIds } } }
        : {}),
      ...(query.source && query.source !== 'ALL'
        ? { source: query.source }
        : {}),
      ...(search?.trim()
        ? {
            OR: [
              { id: { contains: search.trim(), mode: 'insensitive' } },
              { courseTitle: { contains: search.trim(), mode: 'insensitive' } },
              {
                user: {
                  OR: [
                    'username',
                    'email',
                    'firstName',
                    'lastName',
                    'employeeCode',
                  ].map((key) => ({
                    [key]: { contains: search.trim(), mode: 'insensitive' },
                  })),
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
        include: {
          user: {
            select: {
              ...userSummary,
              employeeCode: true,
              orgUnit: { select: { nameI18n: true } },
              ...(scope ? reviewEligibility : {}),
            },
          },
        },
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
    return {
      items: items.map(
        ({ user: { active, memberships, ...user }, ...item }) => ({
          ...item,
          user,
          ...(scope
            ? {
                canReview:
                  item.approvalStatus === 'PENDING' &&
                  item.userId !== scope.actorId &&
                  isEligibleForTeamReview({ active, memberships }),
                isSelf: item.userId === scope.actorId,
              }
            : {}),
        }),
      ),
      pagination: pagination(page, pageSize, total),
      counts,
    };
  }
  async preview(id: string, scope?: CertificateScope) {
    const certificate = await this.db.certificate.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        user: {
          select: {
            ...userSummary,
            employeeCode: true,
            orgUnitId: true,
            orgUnit: { select: { nameI18n: true } },
          },
        },
      },
    });
    if (!certificate) throw new NotFoundException('Certificate not found');
    this.assertScope(certificate.user.orgUnitId, scope);
    // Certificate has no Prisma relation to Course (courseId is a plain column).
    const course = certificate.courseId
      ? await this.db.course.findFirst({
          where: {
            id: certificate.courseId,
            organizationId: 'default-academic',
          },
          select: { trainingHours: true },
        })
      : null;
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
        courseHours: course?.trainingHours ?? null,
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
    scope?: CertificateScope,
  ) {
    return this.rbac.mutate(async (db) => {
      const actor = scope
        ? await db.user.findFirst({
            where: { id: actorId, ...activeAcademicUser },
            select: { email: true },
          })
        : null;
      if (scope && !actor) {
        throw new ForbiddenException('Active academic membership required');
      }
      const certificate = await db.certificate.findFirst({
        where: { id, organizationId: 'default-academic' },
        include: {
          user: { select: { orgUnitId: true, ...reviewEligibility } },
        },
      });
      if (!certificate) throw new NotFoundException('Certificate not found');
      this.assertScope(certificate.user.orgUnitId, scope);
      if (scope?.enforceNonSelfReview && certificate.userId === actorId)
        throw new ForbiddenException(
          'Managers cannot approve or reject their own certificate',
        );
      if (scope && !isEligibleForTeamReview(certificate.user))
        throw new ForbiddenException(
          'Only the admin console can review certificates for inactive employees',
        );
      if (certificate.approvalStatus !== 'PENDING')
        throw new ConflictException('Certificate is already reviewed');
      const reviewed = await db.certificate.update({
        where: { id },
        data: {
          approvalStatus: status,
          approvedById: actorId,
          reviewedAt: new Date(),
          reviewNote: dto.reviewNote,
          issuedAt: status === 'APPROVED' ? new Date() : certificate.issuedAt,
        },
      });
      if (actor) {
        await db.auditLog.create({
          data: {
            actorId,
            actorEmail: actor.email,
            action:
              status === 'APPROVED'
                ? 'CERTIFICATE_APPROVE'
                : 'CERTIFICATE_REJECT',
            resourceType: 'Certificate',
            resourceId: id,
            resourceName: certificate.courseTitle,
            source: 'HTTP',
            metadataJson: {
              previousStatus: certificate.approvalStatus,
              status,
            },
          },
        });
      }
      return reviewed;
    });
  }
  private assertScope(orgUnitId: string | null, scope?: CertificateScope) {
    if (
      scope?.allowedOrgUnitIds &&
      (!orgUnitId || !scope.allowedOrgUnitIds.includes(orgUnitId))
    )
      throw new ForbiddenException('Certificate is outside the managed scope');
  }
}
