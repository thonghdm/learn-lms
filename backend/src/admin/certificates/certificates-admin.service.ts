import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CertificateApprovalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CourseCompletionService } from '../../progress/course-completion.service';
import { CertificateSnapshotService } from '../../progress/certificate-snapshot.service';
import { Db, hasPermission, isAdmin, RbacService } from '../../rbac/rbac.service';
import {
  activeAcademicMembership,
  activeAcademicUser,
  managedOrgUnitIds,
} from '../../team-center/team-scope.service';
import {
  isAcademicCertificationsEnabled,
  isFutureUtcCalendarDate,
} from '../../learner/external-certificate-file.policy';
import { pagination, userSummary } from '../courses/course-builder.helpers';
import { ApprovalsQueryDto, ReviewCertificateDto } from './template.dto';
export interface CertificateScope {
  allowedOrgUnitIds?: string[];
  requestedOrgUnitId?: string;
  actorId?: string;
  enforceNonSelfReview?: boolean;
}

async function resolveLiveSubtree(
  db: Db,
  orgUnitId: string,
  managed: string[],
): Promise<string[]> {
  if (!managed.includes(orgUnitId)) {
    throw new ForbiddenException('Organization unit is outside your scope');
  }
  const managedSet = new Set(managed);
  const units = await db.orgUnit.findMany({
    where: { id: { in: managed } },
    select: { id: true, parentId: true },
  });
  const children = new Map<string, string[]>();
  for (const unit of units) {
    if (!unit.parentId || !managedSet.has(unit.parentId)) continue;
    const list = children.get(unit.parentId) ?? [];
    list.push(unit.id);
    children.set(unit.parentId, list);
  }
  const result = new Set<string>([orgUnitId]);
  const queue = [orgUnitId];
  while (queue.length) {
    for (const childId of children.get(queue.shift()!) ?? []) {
      if (result.has(childId)) continue;
      result.add(childId);
      queue.push(childId);
    }
  }
  return [...result];
}

async function resolveOrgUnitSubtree(
  db: Db,
  orgUnitId: string,
): Promise<string[]> {
  const units = await db.orgUnit.findMany({
    where: { active: true },
    select: { id: true, parentId: true },
  });
  const children = new Map<string, string[]>();
  for (const unit of units) {
    if (!unit.parentId) continue;
    const list = children.get(unit.parentId) ?? [];
    list.push(unit.id);
    children.set(unit.parentId, list);
  }
  const result = new Set<string>([orgUnitId]);
  const queue = [orgUnitId];
  while (queue.length) {
    for (const childId of children.get(queue.shift()!) ?? []) {
      if (result.has(childId)) continue;
      result.add(childId);
      queue.push(childId);
    }
  }
  return [...result];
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
    private readonly completion: CourseCompletionService,
    private readonly snapshots: CertificateSnapshotService,
  ) {}
  private async resolveAdminCertificateScope(
    db: Db,
    actorId: string,
    action: 'view' | 'create',
    requestedOrgUnitId?: string,
  ) {
    const actor = await this.rbac.user(actorId, db);
    if (!hasPermission(actor, 'certificate', action)) {
      throw new ForbiddenException('Insufficient permissions');
    }
    if (isAdmin(actor)) {
      return {
        actor,
        allowedOrgUnitIds: requestedOrgUnitId
          ? await resolveOrgUnitSubtree(db, requestedOrgUnitId)
          : undefined,
      };
    }
    const academicActor = await db.user.findFirst({
      where: { id: actorId, ...activeAcademicUser },
      select: { id: true },
    });
    if (!academicActor) {
      throw new ForbiddenException('Active academic membership required');
    }
    const liveManaged = await managedOrgUnitIds(db, actorId);
    if (!liveManaged.length) {
      throw new ForbiddenException(
        'User does not manage any active organization unit',
      );
    }
    const allowedOrgUnitIds = requestedOrgUnitId
      ? await resolveLiveSubtree(db, requestedOrgUnitId, liveManaged)
      : liveManaged;
    return { actor, allowedOrgUnitIds };
  }
  async list(
    query: ApprovalsQueryDto,
    scope?: CertificateScope,
    actorId?: string,
  ) {
    const effectiveActorId = scope?.actorId ?? actorId;
    const requestedOrgUnitId =
      query.orgUnitId && query.orgUnitId !== 'ALL'
        ? query.orgUnitId
        : undefined;
    const allowedOrgUnitIds = scope
      ? scope.allowedOrgUnitIds
      : effectiveActorId
        ? (
            await this.resolveAdminCertificateScope(
              this.db,
              effectiveActorId,
              'view',
              requestedOrgUnitId,
            )
          ).allowedOrgUnitIds
        : undefined;
    const { page, pageSize, status, search } = query;
    const where: Prisma.CertificateWhereInput = {
      organizationId: 'default-academic',
      ...(allowedOrgUnitIds
        ? { user: { orgUnitId: { in: allowedOrgUnitIds } } }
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
          ...(effectiveActorId
            ? { isSelf: item.userId === effectiveActorId }
            : {}),
          ...(scope
            ? {
                canReview:
                  item.approvalStatus === 'PENDING' &&
                  item.userId !== scope.actorId &&
                  isEligibleForTeamReview({ active, memberships }),
              }
            : {}),
        }),
      ),
      pagination: pagination(page, pageSize, total),
      counts,
      certificationsEnabled: await isAcademicCertificationsEnabled(this.db),
    };
  }
  async preview(id: string, scope?: CertificateScope, actorId?: string) {
    const effectiveScope =
      scope ??
      (actorId
        ? {
            allowedOrgUnitIds: (
              await this.resolveAdminCertificateScope(this.db, actorId, 'view')
            ).allowedOrgUnitIds,
          }
        : undefined);
    const certificate = await this.db.certificate.findFirst({
      where: { id, organizationId: 'default-academic' },
      include: {
        snapshot: true,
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
    this.assertScope(certificate.user.orgUnitId, effectiveScope);
    // Certificate has no Prisma relation to Course (courseId is a plain column).
    const course = certificate.courseId
      ? await this.db.course.findFirst({
          where: {
            id: certificate.courseId,
            organizationId: 'default-academic',
          },
          select: { trainingHours: true, certificateTemplateId: true },
        })
      : null;
    const template =
      (course?.certificateTemplateId
        ? await this.db.certificateTemplate.findUnique({
            where: { id: course.certificateTemplateId },
          })
        : null) ??
      (await this.db.certificateTemplate.findFirst({
        where: { isDefault: true, status: 'ACTIVE' },
      }));
    return {
      template,
      approvalStatus: certificate.approvalStatus,
      certificationsEnabled: await isAcademicCertificationsEnabled(this.db),
      snapshotVersion: certificate.snapshot?.snapshotVersion ?? null,
      renderContractVersion:
        certificate.snapshot?.renderContractVersion ?? null,
      snapshot: certificate.snapshot?.snapshotJson ?? null,
      isDynamicLegacyRender:
        certificate.approvalStatus === 'APPROVED' && !certificate.snapshot,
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
  async review(
    id: string,
    actorId: string,
    status: CertificateApprovalStatus,
    dto: ReviewCertificateDto,
    scope?: CertificateScope,
  ) {
    const preparedAssets =
      status === 'APPROVED'
        ? await this.snapshots.prepareForCertificateId(id)
        : undefined;
    return this.rbac.mutate(async (db) => {
      await db.$queryRaw`
        SELECT e."id" FROM "Enrollment" e
        JOIN "Certificate" c
          ON c."userId" = e."userId" AND c."courseId" = e."courseId"
        WHERE c."id" = ${id}
          AND c."organizationId" = 'default-academic'
          AND c."source" = 'COURSE'
        FOR UPDATE OF e
      `;
      await db.$queryRaw`SELECT "id" FROM "Certificate" WHERE "id" = ${id} FOR UPDATE`;
      let actorEmail = '';
      let liveAllowedOrgUnitIds: string[] | undefined;
      if (scope) {
        const actor = await db.user.findFirst({
          where: { id: actorId, ...activeAcademicUser },
          select: { email: true },
        });
        if (!actor) {
          throw new ForbiddenException('Active academic membership required');
        }
        actorEmail = actor.email;
        const liveManaged = await managedOrgUnitIds(db, actorId);
        if (!liveManaged.length) {
          throw new ForbiddenException(
            'Certificate is outside the managed scope',
          );
        }
        liveAllowedOrgUnitIds = scope.requestedOrgUnitId
          ? await resolveLiveSubtree(db, scope.requestedOrgUnitId, liveManaged)
          : liveManaged;
      } else {
        const resolved = await this.resolveAdminCertificateScope(
          db,
          actorId,
          'create',
        );
        actorEmail = resolved.actor.email;
        liveAllowedOrgUnitIds = resolved.allowedOrgUnitIds;
      }
      const certificate = await db.certificate.findFirst({
        where: { id, organizationId: 'default-academic' },
        include: {
          user: { select: { orgUnitId: true, ...reviewEligibility } },
        },
      });
      if (!certificate) throw new NotFoundException('Certificate not found');
      this.assertScope(certificate.user.orgUnitId, {
        allowedOrgUnitIds: liveAllowedOrgUnitIds,
      });
      if (certificate.userId === actorId)
        throw new ForbiddenException(
          'Reviewers cannot approve or reject their own certificate',
        );
      if (scope && !isEligibleForTeamReview(certificate.user))
        throw new ForbiddenException(
          'Only the admin console can review certificates for inactive employees',
        );
      if (certificate.approvalStatus !== 'PENDING')
        throw new ConflictException('Certificate is already reviewed');
      if (status === 'APPROVED' && certificate.source === 'COURSE') {
        if (!certificate.courseId) {
          throw new ConflictException(
            'Certificate is missing a valid course reference',
          );
        }
        const course = await db.course.findFirst({
          where: {
            id: certificate.courseId,
            organizationId: 'default-academic',
          },
          select: {
            status: true,
            certificationEnabled: true,
            organization: { select: { modules: true } },
          },
        });
        if (!course || course.status !== 'PUBLISHED') {
          throw new ConflictException(
            'Course is not published for certificate approval',
          );
        }
        const modules: unknown = JSON.parse(course.organization.modules);
        if (
          !course.certificationEnabled ||
          !Array.isArray(modules) ||
          !modules.includes('certifications')
        ) {
          throw new ConflictException(
            'Certificate issuance is currently disabled for this course',
          );
        }
        const evaluation = await this.completion.evaluateCourseCompletion(
          db,
          certificate.userId,
          certificate.courseId,
        );
        if (!evaluation.eligible) {
          throw new ConflictException(
            `Learner does not currently meet course completion requirements (${evaluation.reason})`,
          );
        }
      }
      if (status === 'APPROVED' && certificate.source === 'EXTERNAL') {
        if (!(await isAcademicCertificationsEnabled(db))) {
          throw new ConflictException(
            'Certifications module is currently disabled',
          );
        }
        if (
          certificate.issuedAt &&
          isFutureUtcCalendarDate(certificate.issuedAt)
        ) {
          throw new ConflictException(
            'External certificate issue date cannot be in the future',
          );
        }
      }
      const reviewed = await db.certificate.update({
        where: { id },
        data: {
          approvalStatus: status,
          approvedById: actorId,
          reviewedAt: new Date(),
          reviewNote: dto.reviewNote,
          issuedAt:
            status === 'APPROVED' && certificate.source === 'COURSE'
              ? new Date()
              : certificate.issuedAt,
        },
      });
      if (status === 'APPROVED') {
        await this.snapshots.createSnapshotInTx(
          db,
          reviewed.id,
          preparedAssets,
        );
      }
      await db.auditLog.create({
        data: {
          actorId,
          actorEmail,
          action:
            status === 'APPROVED'
              ? 'CERTIFICATE_APPROVE'
              : 'CERTIFICATE_REJECT',
          resourceType: 'Certificate',
          auditScope: 'ACADEMIC',
          organizationId: 'default-academic',
          resourceId: id,
          resourceName: certificate.courseTitle,
          source: 'HTTP',
          metadataJson: {
            previousStatus: certificate.approvalStatus,
            status,
            channel: scope ? 'TEAM_CENTER' : 'ADMIN',
          },
        },
      });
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
