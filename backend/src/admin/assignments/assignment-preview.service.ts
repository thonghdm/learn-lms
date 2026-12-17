import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentPolicy,
  AssignmentPreviewActionType,
  AssignmentTargetType,
  CourseEnrollmentMode,
  CourseStatus,
  Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { Db, hasPermission, SessionActor } from '../../rbac/rbac.service';
import { academic, pagination } from '../courses/course-builder.helpers';
import { academicRules } from '../../enrollments/mandatory-course';
import { EnrollmentTargetsService } from './enrollment-targets.service';
import {
  DeleteAssignmentPreviewDto,
  EditAssignmentPreviewDto,
  PreviewItemsQueryDto,
  ValidateAssignmentPreviewDto,
} from './assignment-preview.dto';

const PREVIEW_TTL_MS = 15 * 60 * 1000;
const USER_CHUNK_SIZE = 1_000;
const ITEM_INSERT_BATCH_SIZE = 2_000;

export type PrimaryProtectionCategory =
  | 'COMPLETED_OR_CERTIFIED'
  | 'OFFLINE_ACTIVE_OR_ATTENDED'
  | 'OFFLINE_REGISTERED_SEAT'
  | 'ACTIVE_ASSESSMENT_TIMER'
  | 'ASSESSMENT_ATTEMPT'
  | 'HOMEWORK_SUBMISSION'
  | 'IN_PROGRESS_LEARNING'
  | 'OTHER_ACTIVE_SOURCE'
  | 'LEGACY_UNKNOWN'
  | 'ADMIN_MANUAL_EXCLUDED';

export type PairOutcome =
  | 'POTENTIAL_NEW_GRANT'
  | 'REVOKE_CANDIDATE'
  | 'PROTECTED_OTHER_SOURCE'
  | 'PROTECTED_LEGACY_UNKNOWN'
  | 'PROTECTED_LEARNING'
  | 'EXCLUDED_ADMIN_MANUAL'
  | 'DEADLINE_CHANGE'
  | 'PENDING_REQUEST_AFFECTED'
  | 'UNCHANGED'
  | 'NO_ACCESS_CHANGE';

interface CanonicalProposedPayload {
  action: 'EDIT' | 'DELETE';
  targetType: AssignmentTargetType;
  orgUnitIds: string[];
  roleIds: string[];
  userIds: string[];
  policy: AssignmentPolicy;
  dueAt: string | null;
  note: string | null;
}

interface ComputedPreviewItem {
  userId: string;
  courseId: string;
  pairOutcome: PairOutcome;
  primaryProtectionCategory: PrimaryProtectionCategory | null;
  protectionReasons: string[];
  validOtherSources: string[];
  currentDueAt: Date | null;
  proposedDueAt: Date | null;
  effectiveDeadlineChanged: boolean;
  pendingRequestIds: string[];
  offlineSessionIds: string[];
}

interface PreviewSummary {
  ruleId: string;
  ruleRevision: number;
  actionType: AssignmentPreviewActionType;
  targetContentType: 'COURSE' | 'PROGRAM';
  targetContentId: string;
  targetContentTitle: string;
  audience: {
    currentEligibleUsers: number;
    proposedEligibleUsers: number;
    addedUsers: number;
    removedUsers: number;
    unchangedUsers: number;
  };
  courses: {
    totalCoveredCourses: number;
    publishedCourses: number;
    draftCourses: number;
    archivedCourses: number;
    addedCourseIds: string[];
    removedCourseIds: string[];
  };
  pairs: {
    totalAffectedPairs: number;
    uniqueAffectedEmployees: number;
    existingActiveEnrollments: number;
    potentialNewGrants: number;
    potentiallyRevocable: number;
    protectedByOtherValidSource: number;
    protectedByLegacyUnknown: number;
    protectedByLearning: number;
    excludedAdminManual: number;
    effectiveDeadlineChanges: number;
    affectedPendingRequests: number;
    unchangedPairs: number;
  };
  protectionBreakdown: Record<PrimaryProtectionCategory, number>;
  sourceBreakdown: {
    COURSE_ASSIGNMENT: number;
    PROGRAM_ASSIGNMENT: number;
    APPROVAL_REQUEST: number;
    SELF_ENROLLMENT: number;
    ADMIN_MANUAL: number;
    MANUAL_RETENTION: number;
    LEGACY_UNKNOWN: number;
  };
  offlineImpact: {
    registeredSeatPairs: number;
    activeOrAttendedPairs: number;
    totalAffectedSessions: number;
  };
  requiredConfirmPermissions: string[];
}

const PROTECTION_PRECEDENCE: PrimaryProtectionCategory[] = [
  'COMPLETED_OR_CERTIFIED',
  'OFFLINE_ACTIVE_OR_ATTENDED',
  'OFFLINE_REGISTERED_SEAT',
  'ACTIVE_ASSESSMENT_TIMER',
  'ASSESSMENT_ATTEMPT',
  'HOMEWORK_SUBMISSION',
  'IN_PROGRESS_LEARNING',
  'OTHER_ACTIVE_SOURCE',
  'LEGACY_UNKNOWN',
];

function sha256(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function sortedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((v): v is string => typeof v === 'string')),
  ].sort();
}

function hasTimezoneOffset(value: string): boolean {
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value.trim());
}

function normalizeIsoOrNull(
  value: string | Date | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

function minDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

@Injectable()
export class AssignmentPreviewService {
  constructor(
    private readonly db: PrismaService,
    private readonly targets: EnrollmentTargetsService,
  ) {}

  async createEditPreview(
    actor: SessionActor,
    ruleId: string,
    dto: EditAssignmentPreviewDto,
  ) {
    return this.buildAndStorePreview(actor, ruleId, 'EDIT', dto);
  }

  async createDeletePreview(
    actor: SessionActor,
    ruleId: string,
    dto: DeleteAssignmentPreviewDto,
  ) {
    return this.buildAndStorePreview(actor, ruleId, 'DELETE', dto);
  }

  async getPreview(actor: SessionActor, previewId: string) {
    await this.requireAuthorizedActor(this.db, actor, 'view');
    const preview = await this.db.assignmentChangePreview.findFirst({
      where: { id: previewId, organizationId: academic },
    });
    if (!preview) {
      throw new NotFoundException('Assignment change preview not found');
    }
    if (preview.actorId !== actor.id) {
      throw new ForbiddenException('Preview belongs to another administrator.');
    }
    return this.formatPreviewResponse(preview);
  }

  async listPreviewItems(
    actor: SessionActor,
    previewId: string,
    query: PreviewItemsQueryDto,
  ) {
    await this.requireAuthorizedActor(this.db, actor, 'view');
    const preview = await this.db.assignmentChangePreview.findFirst({
      where: { id: previewId, organizationId: academic },
      select: { id: true, actorId: true, expiresAt: true },
    });
    if (!preview) {
      throw new NotFoundException('Assignment change preview not found');
    }
    if (preview.actorId !== actor.id) {
      throw new ForbiddenException('Preview belongs to another administrator.');
    }

    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);
    const search = query.search?.trim().toLowerCase() ?? '';

    const where: Prisma.AssignmentChangePreviewItemWhereInput = {
      previewId: preview.id,
      ...(query.outcome ? { pairOutcome: query.outcome } : {}),
      ...(query.protectionCategory
        ? { primaryProtectionCategory: query.protectionCategory }
        : {}),
      ...(query.afterUserId && query.afterCourseId
        ? {
            OR: [
              { userId: { gt: query.afterUserId } },
              {
                userId: query.afterUserId,
                courseId: { gt: query.afterCourseId },
              },
            ],
          }
        : {}),
    };

    if (search) {
      const matchingUsers = await this.db.user.findMany({
        where: {
          memberships: { some: { organizationId: academic } },
          OR: [
            { username: { contains: search, mode: 'insensitive' } },
            { firstName: { contains: search, mode: 'insensitive' } },
            { lastName: { contains: search, mode: 'insensitive' } },
            { employeeCode: { contains: search, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 500,
      });
      const matchingCourses = await this.db.course.findMany({
        where: {
          organizationId: academic,
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { code: { contains: search, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
        take: 200,
      });
      const uIds = matchingUsers.map((u) => u.id);
      const cIds = matchingCourses.map((c) => c.id);
      where.AND = [
        {
          OR: [
            ...(uIds.length ? [{ userId: { in: uIds } }] : []),
            ...(cIds.length ? [{ courseId: { in: cIds } }] : []),
          ],
        },
      ];
      if (!uIds.length && !cIds.length) {
        return {
          items: [],
          pagination: pagination(0, page, pageSize),
          nextCursor: null,
        };
      }
    }

    const [rows, total] = await Promise.all([
      this.db.assignmentChangePreviewItem.findMany({
        where,
        orderBy: [{ userId: 'asc' }, { courseId: 'asc' }],
        skip: query.afterUserId ? 0 : (page - 1) * pageSize,
        take: pageSize,
      }),
      this.db.assignmentChangePreviewItem.count({ where }),
    ]);

    const userIds = [...new Set(rows.map((r) => r.userId))];
    const courseIds = [...new Set(rows.map((r) => r.courseId))];

    const [users, courses] = await Promise.all([
      userIds.length
        ? this.db.user.findMany({
            where: { id: { in: userIds } },
            select: {
              id: true,
              username: true,
              firstName: true,
              lastName: true,
              employeeCode: true,
              orgUnit: { select: { id: true, nameI18n: true } },
            },
          })
        : Promise.resolve([]),
      courseIds.length
        ? this.db.course.findMany({
            where: { id: { in: courseIds } },
            select: { id: true, code: true, title: true },
          })
        : Promise.resolve([]),
    ]);

    const userMap = new Map(users.map((u) => [u.id, u]));
    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const last = rows[rows.length - 1];

    return {
      items: rows.map((row) => {
        const user = userMap.get(row.userId);
        const course = courseMap.get(row.courseId);
        return {
          userId: row.userId,
          courseId: row.courseId,
          user: user
            ? {
                id: user.id,
                username: user.username,
                firstName: user.firstName,
                lastName: user.lastName,
                employeeCode: user.employeeCode,
                orgUnit: user.orgUnit,
              }
            : null,
          course: course ?? null,
          pairOutcome: row.pairOutcome,
          primaryProtectionCategory: row.primaryProtectionCategory,
          protectionReasons: row.protectionReasons,
          validOtherSources: row.validOtherSources,
          currentDueAt: row.currentDueAt,
          proposedDueAt: row.proposedDueAt,
          effectiveDeadlineChanged: row.effectiveDeadlineChanged,
          pendingRequestIds: row.pendingRequestIds,
          offlineSessionIds: row.offlineSessionIds,
        };
      }),
      pagination: pagination(total, page, pageSize),
      nextCursor: last
        ? { afterUserId: last.userId, afterCourseId: last.courseId }
        : null,
    };
  }

  async validatePreview(
    actor: SessionActor,
    previewId: string,
    dto: ValidateAssignmentPreviewDto,
  ) {
    const preview = await this.db.assignmentChangePreview.findFirst({
      where: { id: previewId, organizationId: academic },
    });
    if (!preview) {
      throw new NotFoundException('Assignment change preview not found');
    }
    if (preview.actorId !== actor.id) {
      throw new ForbiddenException('Preview belongs to another administrator.');
    }

    const requiredAction =
      preview.actionType === 'DELETE' ? 'delete' : 'update';
    await this.requireAuthorizedActor(this.db, actor, requiredAction);

    if (preview.expiresAt.getTime() <= Date.now()) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_EXPIRED',
        message: 'Assignment preview has expired. Please refresh the preview.',
      });
    }

    if (preview.previewHash !== dto.previewHash) {
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'PREVIEW_HASH_MISMATCH',
        message: 'Preview hash does not match the server snapshot.',
      });
    }

    if (preview.ruleRevision !== dto.expectedRevision) {
      const refreshed = await this.tryBuildRefreshedPreview(actor, preview);
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'RULE_REVISION_CHANGED',
        message:
          'Assignment rule revision has changed since preview generation.',
        ...(refreshed ? { refreshedPreview: refreshed } : {}),
      });
    }

    const storedProposed =
      preview.proposedPayload as unknown as CanonicalProposedPayload;
    if (dto.proposedPayload !== undefined) {
      const rule = await this.db.courseAssignmentRule.findFirst({
        where: { id: preview.targetRuleId, ...academicRules },
      });
      if (!rule) {
        throw new ConflictException({
          code: 'PREVIEW_STALE',
          reason: 'RULE_DELETED',
          message: 'Assignment rule no longer exists.',
        });
      }
      const candidateHash =
        preview.actionType === 'DELETE'
          ? sha256({ action: 'DELETE' })
          : sha256(
              await this.canonicalizeEditPayload(
                this.db,
                rule,
                dto.proposedPayload as unknown as EditAssignmentPreviewDto,
                { skipDbValidation: true },
              ),
            );
      if (candidateHash !== preview.proposedPayloadHash) {
        throw new ConflictException({
          code: 'PREVIEW_STALE',
          reason: 'PAYLOAD_MISMATCH',
          message: 'Proposed payload differs from the preview snapshot.',
        });
      }
    }

    const recomputed = await this.db.$transaction(
      async (tx) => {
        const rule = await tx.courseAssignmentRule.findFirst({
          where: { id: preview.targetRuleId, ...academicRules },
        });
        if (!rule) {
          return { staleReason: 'RULE_DELETED' as const };
        }
        if (rule.revision !== preview.ruleRevision) {
          return { staleReason: 'RULE_REVISION_CHANGED' as const };
        }
        const computed = await this.computePreviewInTx(
          tx,
          actor.id,
          rule,
          preview.actionType,
          storedProposed,
          preview.proposedPayloadHash,
        );
        return { staleReason: null, computed };
      },
      { isolationLevel: 'RepeatableRead' },
    );

    if (recomputed.staleReason) {
      const refreshed =
        recomputed.staleReason === 'RULE_REVISION_CHANGED'
          ? await this.tryBuildRefreshedPreview(actor, preview)
          : null;
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: recomputed.staleReason,
        message: 'Assignment state changed since preview generation.',
        ...(refreshed ? { refreshedPreview: refreshed } : {}),
      });
    }

    if (recomputed.computed.previewHash !== preview.previewHash) {
      const refreshed = await this.storeComputedPreview(
        actor.id,
        preview.targetRuleId,
        preview.actionType,
        recomputed.computed,
      );
      throw new ConflictException({
        code: 'PREVIEW_STALE',
        reason: 'OUTCOME_DRIFT',
        message:
          'Affected enrollments, learning progress, or eligibility changed since preview generation.',
        refreshedPreview: this.formatPreviewResponse(refreshed),
      });
    }

    const validatedAt = new Date();
    await this.db.assignmentChangePreview.update({
      where: { id: preview.id },
      data: { validatedAt },
    });

    return {
      valid: true,
      previewId: preview.id,
      previewHash: preview.previewHash,
      ruleRevision: preview.ruleRevision,
      actionType: preview.actionType,
      validatedAt,
      executionEnabled: false,
      summary: preview.summaryJson,
    };
  }

  private async tryBuildRefreshedPreview(
    actor: SessionActor,
    previous: {
      targetRuleId: string;
      actionType: AssignmentPreviewActionType;
      proposedPayload: Prisma.JsonValue;
    },
  ) {
    const rule = await this.db.courseAssignmentRule.findFirst({
      where: { id: previous.targetRuleId, ...academicRules },
    });
    if (!rule) return null;
    const storedProposed =
      previous.proposedPayload as unknown as CanonicalProposedPayload;
    const nextPayload: CanonicalProposedPayload =
      previous.actionType === 'DELETE'
        ? {
            action: 'DELETE',
            targetType: rule.targetType,
            orgUnitIds: [],
            roleIds: [],
            userIds: [],
            policy: rule.policy,
            dueAt: null,
            note: null,
          }
        : storedProposed;
    const proposedHash =
      previous.actionType === 'DELETE'
        ? sha256({ action: 'DELETE' })
        : sha256(nextPayload);
    const computed = await this.db.$transaction(
      (tx) =>
        this.computePreviewInTx(
          tx,
          actor.id,
          rule,
          previous.actionType,
          nextPayload,
          proposedHash,
        ),
      { isolationLevel: 'RepeatableRead' },
    );
    const stored = await this.storeComputedPreview(
      actor.id,
      rule.id,
      previous.actionType,
      computed,
    );
    return this.formatPreviewResponse(stored);
  }

  private async buildAndStorePreview(
    actor: SessionActor,
    ruleId: string,
    actionType: AssignmentPreviewActionType,
    dto: EditAssignmentPreviewDto | DeleteAssignmentPreviewDto,
  ) {
    const requiredAction = actionType === 'DELETE' ? 'delete' : 'update';
    await this.requireAuthorizedActor(this.db, actor, requiredAction);

    const computed = await this.db.$transaction(
      async (tx) => {
        const rule = await tx.courseAssignmentRule.findFirst({
          where: { id: ruleId, ...academicRules },
        });
        if (!rule) {
          throw new NotFoundException('Assignment rule not found');
        }
        if (rule.revision !== dto.expectedRevision) {
          throw new ConflictException({
            code: 'ASSIGNMENT_REVISION_CONFLICT',
            message: 'Assignment rule was modified by another administrator.',
            currentRevision: rule.revision,
          });
        }

        const canonicalProposed: CanonicalProposedPayload =
          actionType === 'DELETE'
            ? {
                action: 'DELETE',
                targetType: rule.targetType,
                orgUnitIds: [],
                roleIds: [],
                userIds: [],
                policy: rule.policy,
                dueAt: null,
                note: null,
              }
            : await this.canonicalizeEditPayload(
                tx,
                rule,
                dto as EditAssignmentPreviewDto,
              );

        const proposedPayloadHash =
          actionType === 'DELETE'
            ? sha256({ action: 'DELETE' })
            : sha256(canonicalProposed);

        return this.computePreviewInTx(
          tx,
          actor.id,
          rule,
          actionType,
          canonicalProposed,
          proposedPayloadHash,
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );

    await this.cleanupExpiredPreviews();
    const stored = await this.storeComputedPreview(
      actor.id,
      ruleId,
      actionType,
      computed,
    );
    return this.formatPreviewResponse(stored);
  }

  private async canonicalizeEditPayload(
    db: Db,
    rule: {
      targetType: AssignmentTargetType;
      orgUnitIds: Prisma.JsonValue;
      roleIds: Prisma.JsonValue;
      userIds: Prisma.JsonValue;
      policy: AssignmentPolicy;
      dueAt: Date | null;
      note: string | null;
    },
    dto: EditAssignmentPreviewDto,
    options?: { skipDbValidation?: boolean },
  ): Promise<CanonicalProposedPayload> {
    const targetType = dto.targetType ?? rule.targetType;
    const rawOrgUnitIds =
      dto.orgUnitIds !== undefined
        ? dto.orgUnitIds
        : targetType === 'GROUP'
          ? sortedIds(rule.orgUnitIds)
          : [];
    const rawRoleIds =
      dto.roleIds !== undefined
        ? dto.roleIds
        : targetType === 'GROUP'
          ? sortedIds(rule.roleIds)
          : [];
    const rawUserIds =
      dto.userIds !== undefined
        ? dto.userIds
        : targetType === 'INDIVIDUAL'
          ? sortedIds(rule.userIds)
          : [];

    const orgUnitIds = targetType === 'GROUP' ? sortedIds(rawOrgUnitIds) : [];
    const roleIds = targetType === 'GROUP' ? sortedIds(rawRoleIds) : [];
    const userIds = targetType === 'INDIVIDUAL' ? sortedIds(rawUserIds) : [];

    if (!options?.skipDbValidation) {
      if (
        targetType === 'GROUP' &&
        rawUserIds.length > 0 &&
        dto.userIds !== undefined
      ) {
        throw new BadRequestException(
          'GROUP assignments cannot specify individual userIds.',
        );
      }
      if (
        targetType === 'INDIVIDUAL' &&
        ((rawOrgUnitIds.length > 0 && dto.orgUnitIds !== undefined) ||
          (rawRoleIds.length > 0 && dto.roleIds !== undefined))
      ) {
        throw new BadRequestException(
          'INDIVIDUAL assignments cannot specify orgUnitIds or roleIds.',
        );
      }
      await this.targets.validate(db, {
        targetType,
        orgUnitIds,
        roleIds,
        userIds,
      });
    }

    const policy = dto.policy ?? rule.policy;
    let dueAt: string | null;
    if (dto.dueAt !== undefined) {
      if (dto.dueAt === null) {
        dueAt = null;
      } else {
        if (!options?.skipDbValidation && !hasTimezoneOffset(dto.dueAt)) {
          throw new BadRequestException(
            'dueAt must be an ISO-8601 timestamp with timezone offset.',
          );
        }
        dueAt = normalizeIsoOrNull(dto.dueAt);
      }
    } else {
      dueAt = normalizeIsoOrNull(rule.dueAt);
    }

    const note =
      dto.note !== undefined
        ? dto.note === null
          ? null
          : dto.note.trim() || null
        : rule.note?.trim() || null;

    return {
      action: 'EDIT',
      targetType,
      orgUnitIds,
      roleIds,
      userIds,
      policy,
      dueAt,
      note,
    };
  }

  private async computePreviewInTx(
    tx: Prisma.TransactionClient,
    actorId: string,
    rule: {
      id: string;
      courseId: string | null;
      programId: string | null;
      targetType: AssignmentTargetType;
      orgUnitIds: Prisma.JsonValue;
      roleIds: Prisma.JsonValue;
      userIds: Prisma.JsonValue;
      policy: AssignmentPolicy;
      dueAt: Date | null;
      note: string | null;
      revision: number;
    },
    actionType: AssignmentPreviewActionType,
    proposedPayload: CanonicalProposedPayload,
    proposedPayloadHash: string,
  ) {
    const content = await this.resolveRuleContent(tx, rule);
    const allUnits = await tx.orgUnit.findMany({
      select: { id: true, parentId: true },
    });

    const currentExpandedUnits = this.expandOrgUnits(
      allUnits,
      rule.targetType === 'GROUP' ? sortedIds(rule.orgUnitIds) : [],
    );
    const proposedExpandedUnits = this.expandOrgUnits(
      allUnits,
      actionType === 'DELETE' || proposedPayload.targetType !== 'GROUP'
        ? []
        : proposedPayload.orgUnitIds,
    );

    const [currentAudienceList, proposedAudienceList] = await Promise.all([
      this.targets.users(tx, {
        targetType: rule.targetType,
        orgUnitIds: sortedIds(rule.orgUnitIds),
        roleIds: sortedIds(rule.roleIds),
        userIds: sortedIds(rule.userIds),
      }),
      actionType === 'DELETE'
        ? Promise.resolve([])
        : this.targets.users(tx, {
            targetType: proposedPayload.targetType,
            orgUnitIds: proposedPayload.orgUnitIds,
            roleIds: proposedPayload.roleIds,
            userIds: proposedPayload.userIds,
          }),
    ]);

    const currentAudienceSet = new Set(currentAudienceList.map((u) => u.id));
    const proposedAudienceSet = new Set(proposedAudienceList.map((u) => u.id));

    const addedUserIds = [...proposedAudienceSet]
      .filter((id) => !currentAudienceSet.has(id))
      .sort();
    const removedUserIds = [...currentAudienceSet]
      .filter((id) => !proposedAudienceSet.has(id))
      .sort();
    const unchangedUserIds = [...currentAudienceSet]
      .filter((id) => proposedAudienceSet.has(id))
      .sort();

    const sourceLinkedUsers = await tx.enrollmentSource.findMany({
      where: {
        organizationId: academic,
        assignmentRuleId: rule.id,
        status: 'ACTIVE',
      },
      select: { enrollment: { select: { userId: true } } },
    });

    const pendingRequestUsers = await tx.enrollmentRequest.findMany({
      where: {
        status: 'PENDING',
        ...(rule.courseId
          ? { courseId: rule.courseId }
          : { programId: rule.programId }),
      },
      select: { userId: true },
    });

    const allUserIdSet = new Set<string>([
      ...currentAudienceSet,
      ...proposedAudienceSet,
      ...sourceLinkedUsers.map((s) => s.enrollment.userId),
      ...pendingRequestUsers.map((r) => r.userId),
    ]);
    const allUserIds = [...allUserIdSet].sort();

    const coveredCourseIds = content.courses.map((c) => c.id).sort();
    const courseInfoMap = new Map(content.courses.map((c) => [c.id, c]));

    const otherAutoRules = coveredCourseIds.length
      ? await tx.courseAssignmentRule.findMany({
          where: {
            id: { not: rule.id },
            policy: 'AUTO_ENROLL',
            AND: [
              academicRules,
              {
                OR: [
                  { courseId: { in: coveredCourseIds } },
                  {
                    program: {
                      status: 'PUBLISHED',
                      courses: { some: { courseId: { in: coveredCourseIds } } },
                    },
                  },
                ],
              },
            ],
          },
          select: {
            id: true,
            courseId: true,
            programId: true,
            targetType: true,
            orgUnitIds: true,
            roleIds: true,
            userIds: true,
            dueAt: true,
            program: {
              select: {
                status: true,
                courses: {
                  where: { courseId: { in: coveredCourseIds } },
                  select: { courseId: true },
                },
              },
            },
          },
        })
      : [];

    const otherRuleExpandedUnits = new Map<string, Set<string>>();
    const otherRuleCourseSet = new Map<string, Set<string>>();
    for (const r of otherAutoRules) {
      otherRuleExpandedUnits.set(
        r.id,
        this.expandOrgUnits(
          allUnits,
          r.targetType === 'GROUP' ? sortedIds(r.orgUnitIds) : [],
        ),
      );
      const cSet = new Set<string>();
      if (r.courseId) cSet.add(r.courseId);
      if (r.program) {
        for (const pc of r.program.courses) cSet.add(pc.courseId);
      }
      otherRuleCourseSet.set(r.id, cSet);
    }

    const activeOpsOnOtherRules = otherAutoRules.length
      ? await tx.assignmentOperation.findMany({
          where: {
            organizationId: academic,
            ruleId: { in: otherAutoRules.map((r) => r.id) },
            status: {
              in: [
                'PENDING',
                'READY',
                'PROCESSING',
                'RETRY_PENDING',
                'NEEDS_REVIEW',
              ],
            },
          },
          select: {
            id: true,
            ruleId: true,
            proposedConfig: true,
            items: {
              where: { status: 'APPLIED' },
              select: { userId: true, courseId: true },
            },
          },
        })
      : [];

    const appliedOverrideMap = new Map<string, Date | null>();
    for (const op of activeOpsOnOtherRules) {
      if (!op.ruleId) continue;
      const cfg = op.proposedConfig as { dueAt?: string | null } | null;
      const overrideDueAt = cfg?.dueAt ? new Date(cfg.dueAt) : null;
      for (const item of op.items) {
        appliedOverrideMap.set(
          `${op.ruleId}:${item.userId}:${item.courseId}`,
          overrideDueAt,
        );
      }
    }

    const items: ComputedPreviewItem[] = [];
    const uniqueAffectedEmployees = new Set<string>();
    const affectedSessionIds = new Set<string>();
    const protectionBreakdown: Record<PrimaryProtectionCategory, number> = {
      COMPLETED_OR_CERTIFIED: 0,
      OFFLINE_ACTIVE_OR_ATTENDED: 0,
      OFFLINE_REGISTERED_SEAT: 0,
      ACTIVE_ASSESSMENT_TIMER: 0,
      ASSESSMENT_ATTEMPT: 0,
      HOMEWORK_SUBMISSION: 0,
      IN_PROGRESS_LEARNING: 0,
      OTHER_ACTIVE_SOURCE: 0,
      LEGACY_UNKNOWN: 0,
      ADMIN_MANUAL_EXCLUDED: 0,
    };
    const sourceBreakdown = {
      COURSE_ASSIGNMENT: 0,
      PROGRAM_ASSIGNMENT: 0,
      APPROVAL_REQUEST: 0,
      SELF_ENROLLMENT: 0,
      ADMIN_MANUAL: 0,
      MANUAL_RETENTION: 0,
      LEGACY_UNKNOWN: 0,
    };
    let existingActiveEnrollments = 0;
    let potentialNewGrants = 0;
    let potentiallyRevocable = 0;
    let protectedByOtherValidSource = 0;
    let protectedByLegacyUnknown = 0;
    let protectedByLearning = 0;
    let excludedAdminManual = 0;
    let effectiveDeadlineChanges = 0;
    let affectedPendingRequests = 0;
    let unchangedPairs = 0;
    let registeredSeatPairs = 0;
    let activeOrAttendedPairs = 0;

    const proposedRuleDueAt =
      actionType === 'DELETE'
        ? null
        : proposedPayload.dueAt
          ? new Date(proposedPayload.dueAt)
          : null;
    const now = new Date();

    for (
      let offset = 0;
      offset < allUserIds.length;
      offset += USER_CHUNK_SIZE
    ) {
      const chunkUserIds = allUserIds.slice(offset, offset + USER_CHUNK_SIZE);
      if (!chunkUserIds.length || !coveredCourseIds.length) continue;

      const [
        chunkUsers,
        chunkEnrollments,
        chunkSources,
        chunkCertificates,
        chunkVideoProgress,
        chunkHomework,
        chunkAttempts,
        chunkTimers,
        chunkOfflineAttendances,
        chunkPendingRequests,
      ] = await Promise.all([
        tx.user.findMany({
          where: { id: { in: chunkUserIds } },
          select: {
            id: true,
            active: true,
            orgUnitId: true,
            memberships: {
              where: { organizationId: academic, active: true },
              select: { id: true },
            },
            userRoles: { select: { roleId: true } },
          },
        }),
        tx.$queryRaw<
          Array<{
            id: string;
            userId: string;
            courseId: string;
            status: string;
            cancellationReason: string | null;
            progress: number;
            dueAt: Date | null;
            independentDueAt: Date | null;
          }>
        >`
          SELECT
            e."id",
            e."userId",
            e."courseId",
            e."status"::text AS "status",
            e."cancellationReason"::text AS "cancellationReason",
            e."progress",
            e."dueAt",
            e."independentDueAt"
          FROM "Enrollment" e
          WHERE e."userId" = ANY(${chunkUserIds}::text[])
            AND e."courseId" = ANY(${coveredCourseIds}::text[])
        `,
        tx.$queryRaw<
          Array<{
            enrollmentId: string;
            sourceType: string;
            sourceKey: string;
            assignmentRuleId: string | null;
            enrollmentRequestId: string | null;
          }>
        >`
          SELECT
            es."enrollmentId",
            es."sourceType"::text AS "sourceType",
            es."sourceKey",
            es."assignmentRuleId",
            es."enrollmentRequestId"
          FROM "EnrollmentSource" es
          INNER JOIN "Enrollment" e ON e."id" = es."enrollmentId"
          WHERE e."userId" = ANY(${chunkUserIds}::text[])
            AND e."courseId" = ANY(${coveredCourseIds}::text[])
            AND es."organizationId" = ${academic}
            AND es."status" = 'ACTIVE'::"EnrollmentSourceStatus"
        `,
        tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
          SELECT DISTINCT "userId", "courseId"
          FROM "Certificate"
          WHERE "organizationId" = ${academic}
            AND "userId" = ANY(${chunkUserIds}::text[])
            AND "courseId" = ANY(${coveredCourseIds}::text[])
            AND "source" = 'COURSE'::"CertificateSource"
            AND "approvalStatus" = 'APPROVED'::"CertificateApprovalStatus"
        `,
        tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
          SELECT DISTINCT "userId", "courseId"
          FROM "VideoProgress"
          WHERE "userId" = ANY(${chunkUserIds}::text[])
            AND "courseId" = ANY(${coveredCourseIds}::text[])
            AND ("watchTime" > 0 OR "completed" = TRUE OR "viewCount" > 0)
        `,
        tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
          SELECT DISTINCT hs."userId", ha."courseId"
          FROM "HomeworkSubmission" hs
          INNER JOIN "HomeworkAssignment" ha ON ha."id" = hs."assignmentId"
          WHERE hs."userId" = ANY(${chunkUserIds}::text[])
            AND ha."courseId" = ANY(${coveredCourseIds}::text[])
        `,
        tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
          SELECT DISTINCT aa."userId", cal."courseId"
          FROM "AssessmentAttempt" aa
          INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = aa."assessmentId"
          WHERE aa."userId" = ANY(${chunkUserIds}::text[])
            AND cal."courseId" = ANY(${coveredCourseIds}::text[])
        `,
        tx.$queryRaw<Array<{ userId: string; courseId: string }>>`
          SELECT DISTINCT at."userId", cal."courseId"
          FROM "AssessmentTimer" at
          INNER JOIN "CourseAssessmentLink" cal ON cal."assessmentId" = at."assessmentId"
          WHERE at."userId" = ANY(${chunkUserIds}::text[])
            AND cal."courseId" = ANY(${coveredCourseIds}::text[])
            AND (at."expiresAt" > ${now} OR (at."startedAt" IS NOT NULL AND at."expiresAt" IS NULL))
        `,
        tx.$queryRaw<
          Array<{
            userId: string;
            status: string;
            checkedInAt: Date | null;
            checkedOutAt: Date | null;
            learnerSignatureKey: string | null;
            sessionId: string;
            courseId: string;
            sessionStatus: string;
          }>
        >`
          SELECT
            oa."userId",
            oa."status"::text AS "status",
            oa."checkedInAt",
            oa."checkedOutAt",
            oa."learnerSignatureKey",
            os."id" AS "sessionId",
            os."courseId",
            os."status"::text AS "sessionStatus"
          FROM "OfflineAttendance" oa
          INNER JOIN "OfflineSession" os ON os."id" = oa."sessionId"
          WHERE oa."userId" = ANY(${chunkUserIds}::text[])
            AND os."courseId" = ANY(${coveredCourseIds}::text[])
        `,
        tx.enrollmentRequest.findMany({
          where: {
            userId: { in: chunkUserIds },
            status: 'PENDING',
            OR: [
              { courseId: { in: coveredCourseIds } },
              ...(rule.programId ? [{ programId: rule.programId }] : []),
            ],
          },
          select: { id: true, userId: true, courseId: true, programId: true },
        }),
      ]);

      const sourceRuleIds = [
        ...new Set(
          chunkSources
            .map((s) => s.assignmentRuleId)
            .filter((id): id is string => Boolean(id && id !== rule.id)),
        ),
      ];
      const sourceReqIds = [
        ...new Set(
          chunkSources
            .map((s) => s.enrollmentRequestId)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      const [sourceRulesList, sourceReqsList] = await Promise.all([
        sourceRuleIds.length
          ? tx.courseAssignmentRule.findMany({
              where: { id: { in: sourceRuleIds } },
              select: {
                id: true,
                policy: true,
                courseId: true,
                programId: true,
                targetType: true,
                orgUnitIds: true,
                roleIds: true,
                userIds: true,
                course: { select: { organizationId: true, status: true } },
                program: {
                  select: {
                    status: true,
                    courses: { select: { courseId: true } },
                  },
                },
              },
            })
          : Promise.resolve([]),
        sourceReqIds.length
          ? tx.enrollmentRequest.findMany({
              where: { id: { in: sourceReqIds } },
              select: {
                id: true,
                userId: true,
                courseId: true,
                programId: true,
                status: true,
              },
            })
          : Promise.resolve([]),
      ]);

      const sourceRuleMap = new Map(sourceRulesList.map((r) => [r.id, r]));
      const sourceReqMap = new Map(sourceReqsList.map((r) => [r.id, r]));
      const sourcesByEnrollmentId = new Map<
        string,
        Array<{
          sourceType: string;
          sourceKey: string;
          assignmentRuleId: string | null;
          enrollmentRequestId: string | null;
          assignmentRule: (typeof sourceRulesList)[number] | null;
          enrollmentRequest: (typeof sourceReqsList)[number] | null;
        }>
      >();
      for (const s of chunkSources) {
        const list = sourcesByEnrollmentId.get(s.enrollmentId) ?? [];
        list.push({
          sourceType: s.sourceType,
          sourceKey: s.sourceKey,
          assignmentRuleId: s.assignmentRuleId,
          enrollmentRequestId: s.enrollmentRequestId,
          assignmentRule: s.assignmentRuleId
            ? (sourceRuleMap.get(s.assignmentRuleId) ?? null)
            : null,
          enrollmentRequest: s.enrollmentRequestId
            ? (sourceReqMap.get(s.enrollmentRequestId) ?? null)
            : null,
        });
        sourcesByEnrollmentId.set(s.enrollmentId, list);
      }

      const userMetaMap = new Map(
        chunkUsers.map((u) => [
          u.id,
          {
            activeAcademic: u.active && u.memberships.length > 0,
            orgUnitId: u.orgUnitId,
            roleIds: new Set(u.userRoles.map((r) => r.roleId)),
          },
        ]),
      );

      const enrollmentMap = new Map(
        chunkEnrollments.map((e) => [
          `${e.userId}:${e.courseId}`,
          {
            ...e,
            sources: sourcesByEnrollmentId.get(e.id) ?? [],
          },
        ]),
      );
      const certSet = new Set(
        chunkCertificates.map((c) => `${c.userId}:${c.courseId}`),
      );
      const videoSet = new Set(
        chunkVideoProgress.map((v) => `${v.userId}:${v.courseId}`),
      );
      const homeworkSet = new Set(
        chunkHomework.map((h) => `${h.userId}:${h.courseId}`),
      );
      const attemptSet = new Set(
        chunkAttempts.map((a) => `${a.userId}:${a.courseId}`),
      );
      const timerSet = new Set(
        chunkTimers.map((t) => `${t.userId}:${t.courseId}`),
      );

      const offlineRegisteredMap = new Map<string, string[]>();
      const offlineAttendedMap = new Map<string, string[]>();
      for (const att of chunkOfflineAttendances) {
        const key = `${att.userId}:${att.courseId}`;
        const isAttendedOrActive =
          att.status === 'CHECKED_IN' ||
          att.status === 'CHECKED_OUT' ||
          att.checkedInAt !== null ||
          att.checkedOutAt !== null ||
          att.learnerSignatureKey !== null ||
          att.sessionStatus === 'CHECK_IN_OPEN' ||
          att.sessionStatus === 'CHECK_OUT_OPEN' ||
          att.sessionStatus === 'CLOSED';
        if (isAttendedOrActive) {
          const list = offlineAttendedMap.get(key) ?? [];
          list.push(att.sessionId);
          offlineAttendedMap.set(key, list);
          affectedSessionIds.add(att.sessionId);
        } else if (
          att.status === 'REGISTERED' &&
          att.sessionStatus === 'SCHEDULED'
        ) {
          const list = offlineRegisteredMap.get(key) ?? [];
          list.push(att.sessionId);
          offlineRegisteredMap.set(key, list);
          affectedSessionIds.add(att.sessionId);
        }
      }

      const pendingReqMap = new Map<string, string[]>();
      for (const req of chunkPendingRequests) {
        if (req.courseId) {
          const key = `${req.userId}:${req.courseId}`;
          const list = pendingReqMap.get(key) ?? [];
          list.push(req.id);
          pendingReqMap.set(key, list);
        } else if (req.programId && req.programId === rule.programId) {
          for (const cid of coveredCourseIds) {
            const key = `${req.userId}:${cid}`;
            const list = pendingReqMap.get(key) ?? [];
            list.push(req.id);
            pendingReqMap.set(key, list);
          }
        }
      }

      for (const userId of chunkUserIds) {
        const userMeta = userMetaMap.get(userId);
        const inCurrentAudience = currentAudienceSet.has(userId);
        const inProposedAudience = proposedAudienceSet.has(userId);

        for (const courseId of coveredCourseIds) {
          const course = courseInfoMap.get(courseId)!;
          const pairKey = `${userId}:${courseId}`;
          const enrollment = enrollmentMap.get(pairKey);
          const pendingReqIds = (pendingReqMap.get(pairKey) ?? []).sort();

          const currentRuleApplies =
            inCurrentAudience &&
            rule.policy === 'AUTO_ENROLL' &&
            content.isGrantEligibleForCourse(courseId);
          const proposedRuleApplies =
            actionType === 'EDIT' &&
            inProposedAudience &&
            proposedPayload.policy === 'AUTO_ENROLL' &&
            content.isGrantEligibleForCourse(courseId);

          const hasRuleSource = Boolean(
            enrollment?.sources.some((s) => s.assignmentRuleId === rule.id),
          );

          if (
            !inCurrentAudience &&
            !inProposedAudience &&
            !hasRuleSource &&
            pendingReqIds.length === 0
          ) {
            continue;
          }

          let otherAutoMinDueAt: Date | null = null;
          const otherMatchedAutoRuleIds = new Set<string>();
          if (userMeta?.activeAcademic && course.status === 'PUBLISHED') {
            for (const other of otherAutoRules) {
              if (!otherRuleCourseSet.get(other.id)?.has(courseId)) continue;
              const matches = this.matchesRuleAudience(
                userId,
                userMeta,
                other,
                otherRuleExpandedUnits.get(other.id) ?? new Set(),
              );
              if (matches) {
                otherMatchedAutoRuleIds.add(other.id);
                const effDue = appliedOverrideMap.has(
                  `${other.id}:${userId}:${courseId}`,
                )
                  ? appliedOverrideMap.get(`${other.id}:${userId}:${courseId}`)!
                  : other.dueAt;
                otherAutoMinDueAt = minDate(otherAutoMinDueAt, effDue);
              }
            }
          }

          const currentDueAt =
            enrollment?.status === 'ACTIVE' ? enrollment.dueAt : null;
          const proposedMandatoryMin = minDate(
            otherAutoMinDueAt,
            proposedRuleApplies ? proposedRuleDueAt : null,
          );
          const proposedDueAt =
            enrollment?.status === 'ACTIVE'
              ? minDate(enrollment.independentDueAt, proposedMandatoryMin)
              : proposedRuleApplies
                ? proposedRuleDueAt
                : null;
          const effectiveDeadlineChanged =
            enrollment?.status === 'ACTIVE' &&
            (currentDueAt?.getTime() ?? null) !==
              (proposedDueAt?.getTime() ?? null);

          const protectionReasons: string[] = [];
          const validOtherSources: string[] = [];
          let hasLegacyUnknown = false;

          if (enrollment?.status === 'ACTIVE') {
            existingActiveEnrollments += 1;

            if (certSet.has(pairKey) || enrollment.progress >= 100) {
              protectionReasons.push('COMPLETED_OR_CERTIFIED');
            }
            const attendedSessions = offlineAttendedMap.get(pairKey) ?? [];
            const registeredSessions = offlineRegisteredMap.get(pairKey) ?? [];
            if (attendedSessions.length > 0) {
              protectionReasons.push('OFFLINE_ACTIVE_OR_ATTENDED');
              activeOrAttendedPairs += 1;
            }
            if (registeredSessions.length > 0) {
              protectionReasons.push('OFFLINE_REGISTERED_SEAT');
              registeredSeatPairs += 1;
            }
            if (timerSet.has(pairKey)) {
              protectionReasons.push('ACTIVE_ASSESSMENT_TIMER');
            }
            if (attemptSet.has(pairKey)) {
              protectionReasons.push('ASSESSMENT_ATTEMPT');
            }
            if (homeworkSet.has(pairKey)) {
              protectionReasons.push('HOMEWORK_SUBMISSION');
            }
            if (videoSet.has(pairKey) || enrollment.progress > 0) {
              protectionReasons.push('IN_PROGRESS_LEARNING');
            }

            for (const src of enrollment.sources) {
              if (src.assignmentRuleId === rule.id) {
                if (proposedRuleApplies) {
                  continue;
                }
                continue;
              }
              const valid = this.isSourceAuthoritativelyValid(
                src,
                userId,
                course,
                userMeta,
                allUnits,
                otherMatchedAutoRuleIds,
              );
              if (src.sourceType === 'LEGACY_UNKNOWN') {
                hasLegacyUnknown = true;
                sourceBreakdown.LEGACY_UNKNOWN += 1;
              } else if (valid) {
                validOtherSources.push(src.sourceKey);
                if (src.sourceType in sourceBreakdown) {
                  sourceBreakdown[
                    src.sourceType as keyof typeof sourceBreakdown
                  ] += 1;
                }
              }
            }

            if (validOtherSources.length > 0) {
              protectionReasons.push('OTHER_ACTIVE_SOURCE');
            }
            if (hasLegacyUnknown) {
              protectionReasons.push('LEGACY_UNKNOWN');
            }
          }

          let primaryProtectionCategory: PrimaryProtectionCategory | null =
            null;
          if (
            enrollment?.status === 'CANCELLED' &&
            enrollment.cancellationReason === 'ADMIN_MANUAL'
          ) {
            primaryProtectionCategory = 'ADMIN_MANUAL_EXCLUDED';
            protectionReasons.push('ADMIN_MANUAL_EXCLUDED');
          } else if (protectionReasons.length > 0) {
            for (const cat of PROTECTION_PRECEDENCE) {
              if (protectionReasons.includes(cat)) {
                primaryProtectionCategory = cat;
                break;
              }
            }
          }

          let pairOutcome: PairOutcome = 'NO_ACCESS_CHANGE';
          const isLosingRuleGrant =
            (currentRuleApplies || hasRuleSource) && !proposedRuleApplies;

          if (proposedRuleApplies && !currentRuleApplies) {
            if (
              enrollment?.status === 'CANCELLED' &&
              enrollment.cancellationReason === 'ADMIN_MANUAL'
            ) {
              pairOutcome = 'EXCLUDED_ADMIN_MANUAL';
              excludedAdminManual += 1;
            } else if (!enrollment || enrollment.status === 'CANCELLED') {
              pairOutcome = 'POTENTIAL_NEW_GRANT';
              potentialNewGrants += 1;
            } else if (effectiveDeadlineChanged) {
              pairOutcome = 'DEADLINE_CHANGE';
            } else {
              pairOutcome = 'UNCHANGED';
              unchangedPairs += 1;
            }
          } else if (isLosingRuleGrant) {
            if (enrollment?.status === 'ACTIVE') {
              if (primaryProtectionCategory === 'OTHER_ACTIVE_SOURCE') {
                pairOutcome = 'PROTECTED_OTHER_SOURCE';
                protectedByOtherValidSource += 1;
              } else if (primaryProtectionCategory === 'LEGACY_UNKNOWN') {
                pairOutcome = 'PROTECTED_LEGACY_UNKNOWN';
                protectedByLegacyUnknown += 1;
              } else if (primaryProtectionCategory !== null) {
                pairOutcome = 'PROTECTED_LEARNING';
                protectedByLearning += 1;
              } else {
                pairOutcome = 'REVOKE_CANDIDATE';
                potentiallyRevocable += 1;
              }
            } else if (pendingReqIds.length > 0) {
              pairOutcome = 'PENDING_REQUEST_AFFECTED';
            } else {
              pairOutcome = 'NO_ACCESS_CHANGE';
            }
          } else if (enrollment?.status === 'ACTIVE') {
            if (effectiveDeadlineChanged) {
              pairOutcome = 'DEADLINE_CHANGE';
            } else {
              pairOutcome = 'UNCHANGED';
              unchangedPairs += 1;
            }
          } else if (pendingReqIds.length > 0) {
            pairOutcome = 'PENDING_REQUEST_AFFECTED';
          }

          if (effectiveDeadlineChanged) {
            effectiveDeadlineChanges += 1;
          }
          if (pendingReqIds.length > 0) {
            affectedPendingRequests += pendingReqIds.length;
          }
          if (primaryProtectionCategory) {
            protectionBreakdown[primaryProtectionCategory] += 1;
          }

          const offlineSessionIds = [
            ...new Set([
              ...(offlineAttendedMap.get(pairKey) ?? []),
              ...(offlineRegisteredMap.get(pairKey) ?? []),
            ]),
          ].sort();

          uniqueAffectedEmployees.add(userId);
          items.push({
            userId,
            courseId,
            pairOutcome,
            primaryProtectionCategory,
            protectionReasons: [...new Set(protectionReasons)].sort(),
            validOtherSources: [...new Set(validOtherSources)].sort(),
            currentDueAt,
            proposedDueAt,
            effectiveDeadlineChanged,
            pendingRequestIds: pendingReqIds,
            offlineSessionIds,
          });
        }
      }
    }

    items.sort((a, b) =>
      a.userId !== b.userId
        ? a.userId.localeCompare(b.userId)
        : a.courseId.localeCompare(b.courseId),
    );

    const beforeSnapshot = {
      ruleId: rule.id,
      revision: rule.revision,
      courseId: rule.courseId,
      programId: rule.programId,
      targetType: rule.targetType,
      orgUnitIds: sortedIds(rule.orgUnitIds),
      roleIds: sortedIds(rule.roleIds),
      userIds: sortedIds(rule.userIds),
      policy: rule.policy,
      dueAt: normalizeIsoOrNull(rule.dueAt),
      note: rule.note?.trim() || null,
      programStatus: content.programStatus,
      courses: content.courses.map((c) => ({
        id: c.id,
        status: c.status,
        enrollmentMode: c.enrollmentMode,
      })),
    };

    const requiredConfirmPermissions = [
      actionType === 'DELETE'
        ? 'course_assignment:delete'
        : 'course_assignment:update',
      ...(potentialNewGrants > 0 ? ['course_assignment:create'] : []),
      ...(potentiallyRevocable > 0 && actionType === 'EDIT'
        ? ['course_assignment:delete']
        : []),
    ];

    const summary: PreviewSummary = {
      ruleId: rule.id,
      ruleRevision: rule.revision,
      actionType,
      targetContentType: rule.courseId ? 'COURSE' : 'PROGRAM',
      targetContentId: rule.courseId ?? rule.programId ?? '',
      targetContentTitle: content.title,
      audience: {
        currentEligibleUsers: currentAudienceSet.size,
        proposedEligibleUsers: proposedAudienceSet.size,
        addedUsers: addedUserIds.length,
        removedUsers: removedUserIds.length,
        unchangedUsers: unchangedUserIds.length,
      },
      courses: {
        totalCoveredCourses: content.courses.length,
        publishedCourses: content.courses.filter(
          (c) => c.status === 'PUBLISHED',
        ).length,
        draftCourses: content.courses.filter((c) => c.status === 'DRAFT')
          .length,
        archivedCourses: content.courses.filter((c) => c.status === 'ARCHIVED')
          .length,
        addedCourseIds: [],
        removedCourseIds:
          actionType === 'DELETE'
            ? content.courses.map((c) => c.id).sort()
            : [],
      },
      pairs: {
        totalAffectedPairs: items.length,
        uniqueAffectedEmployees: uniqueAffectedEmployees.size,
        existingActiveEnrollments,
        potentialNewGrants,
        potentiallyRevocable,
        protectedByOtherValidSource,
        protectedByLegacyUnknown,
        protectedByLearning,
        excludedAdminManual,
        effectiveDeadlineChanges,
        affectedPendingRequests,
        unchangedPairs,
      },
      protectionBreakdown,
      sourceBreakdown,
      offlineImpact: {
        registeredSeatPairs,
        activeOrAttendedPairs,
        totalAffectedSessions: affectedSessionIds.size,
      },
      requiredConfirmPermissions,
    };

    const previewHash = sha256({
      organizationId: academic,
      actorId,
      targetRuleId: rule.id,
      actionType,
      ruleRevision: rule.revision,
      proposedPayloadHash,
      beforeSnapshot,
      items: items.map((i) => ({
        u: i.userId,
        c: i.courseId,
        o: i.pairOutcome,
        p: i.primaryProtectionCategory,
        r: i.protectionReasons,
        s: i.validOtherSources,
        cd: i.currentDueAt?.toISOString() ?? null,
        pd: i.proposedDueAt?.toISOString() ?? null,
        pr: i.pendingRequestIds,
        os: i.offlineSessionIds,
      })),
    });

    return {
      ruleRevision: rule.revision,
      previewHash,
      proposedPayloadHash,
      proposedPayload,
      beforeSnapshot,
      summary,
      items,
      currentExpandedUnitsSize: currentExpandedUnits.size,
      proposedExpandedUnitsSize: proposedExpandedUnits.size,
    };
  }

  private async storeComputedPreview(
    actorId: string,
    targetRuleId: string,
    actionType: AssignmentPreviewActionType,
    computed: Awaited<
      ReturnType<AssignmentPreviewService['computePreviewInTx']>
    >,
  ) {
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS);
    const created = await this.db.assignmentChangePreview.create({
      data: {
        organizationId: academic,
        actorId,
        ruleId: targetRuleId,
        targetRuleId,
        actionType,
        ruleRevision: computed.ruleRevision,
        previewHash: computed.previewHash,
        proposedPayloadHash: computed.proposedPayloadHash,
        proposedPayload:
          computed.proposedPayload as unknown as Prisma.InputJsonValue,
        beforeSnapshot:
          computed.beforeSnapshot as unknown as Prisma.InputJsonValue,
        summaryJson: computed.summary as unknown as Prisma.InputJsonValue,
        totalPairs: computed.items.length,
        expiresAt,
      },
    });

    for (let i = 0; i < computed.items.length; i += ITEM_INSERT_BATCH_SIZE) {
      const batch = computed.items.slice(i, i + ITEM_INSERT_BATCH_SIZE);
      const userIds = batch.map((b) => b.userId);
      const courseIds = batch.map((b) => b.courseId);
      const pairOutcomes = batch.map((b) => b.pairOutcome);
      const primaryCats = batch.map((b) => b.primaryProtectionCategory);
      const reasons = batch.map((b) => JSON.stringify(b.protectionReasons));
      const sources = batch.map((b) => JSON.stringify(b.validOtherSources));
      const currentDues = batch.map((b) =>
        b.currentDueAt ? b.currentDueAt.toISOString() : null,
      );
      const proposedDues = batch.map((b) =>
        b.proposedDueAt ? b.proposedDueAt.toISOString() : null,
      );
      const deadlineChanged = batch.map((b) => b.effectiveDeadlineChanged);
      const pendingReqs = batch.map((b) => JSON.stringify(b.pendingRequestIds));
      const offlineSessions = batch.map((b) =>
        JSON.stringify(b.offlineSessionIds),
      );

      await this.db.$executeRaw`
        INSERT INTO "AssignmentChangePreviewItem" (
          "id",
          "previewId",
          "userId",
          "courseId",
          "pairOutcome",
          "primaryProtectionCategory",
          "protectionReasons",
          "validOtherSources",
          "currentDueAt",
          "proposedDueAt",
          "effectiveDeadlineChanged",
          "pendingRequestIds",
          "offlineSessionIds"
        )
        SELECT
          gen_random_uuid()::text,
          ${created.id},
          t.user_id,
          t.course_id,
          t.pair_outcome,
          t.primary_cat,
          t.reasons::jsonb,
          t.sources::jsonb,
          t.current_due::timestamptz,
          t.proposed_due::timestamptz,
          t.deadline_changed,
          t.pending_reqs::jsonb,
          t.offline_sessions::jsonb
        FROM unnest(
          ${userIds}::text[],
          ${courseIds}::text[],
          ${pairOutcomes}::text[],
          ${primaryCats}::text[],
          ${reasons}::text[],
          ${sources}::text[],
          ${currentDues}::text[],
          ${proposedDues}::text[],
          ${deadlineChanged}::boolean[],
          ${pendingReqs}::text[],
          ${offlineSessions}::text[]
        ) AS t(
          user_id,
          course_id,
          pair_outcome,
          primary_cat,
          reasons,
          sources,
          current_due,
          proposed_due,
          deadline_changed,
          pending_reqs,
          offline_sessions
        )
        ON CONFLICT ("previewId", "userId", "courseId") DO NOTHING
      `;
    }

    return created;
  }

  private async cleanupExpiredPreviews() {
    await this.db.$executeRaw`
      DELETE FROM "AssignmentChangePreview"
      WHERE "id" IN (
        SELECT "id" FROM "AssignmentChangePreview"
        WHERE "expiresAt" < timezone('UTC', CURRENT_TIMESTAMP) - interval '1 hour'
        ORDER BY "expiresAt" ASC
        LIMIT 100
      )
    `;
  }

  private formatPreviewResponse(preview: {
    id: string;
    targetRuleId: string;
    actionType: AssignmentPreviewActionType;
    ruleRevision: number;
    previewHash: string;
    proposedPayloadHash: string;
    proposedPayload: Prisma.JsonValue;
    summaryJson: Prisma.JsonValue;
    totalPairs: number;
    expiresAt: Date;
    validatedAt: Date | null;
    createdAt: Date;
  }) {
    return {
      previewId: preview.id,
      ruleId: preview.targetRuleId,
      actionType: preview.actionType,
      ruleRevision: preview.ruleRevision,
      previewHash: preview.previewHash,
      proposedPayloadHash: preview.proposedPayloadHash,
      proposedPayload: preview.proposedPayload,
      summary: preview.summaryJson,
      totalPairs: preview.totalPairs,
      expiresAt: preview.expiresAt,
      validatedAt: preview.validatedAt,
      createdAt: preview.createdAt,
      executionEnabled: false,
    };
  }

  private async resolveRuleContent(
    tx: Prisma.TransactionClient,
    rule: { courseId: string | null; programId: string | null },
  ): Promise<{
    title: string;
    programStatus: string | null;
    courses: Array<{
      id: string;
      status: CourseStatus;
      enrollmentMode: CourseEnrollmentMode;
    }>;
    isGrantEligibleForCourse: (courseId: string) => boolean;
  }> {
    if (rule.courseId) {
      const course = await tx.course.findFirst({
        where: { id: rule.courseId, organizationId: academic },
        select: {
          id: true,
          title: true,
          status: true,
          enrollmentMode: true,
        },
      });
      if (!course) {
        throw new NotFoundException('Referenced course not found');
      }
      return {
        title: course.title,
        programStatus: null,
        courses: [course],
        isGrantEligibleForCourse: (cid: string) =>
          cid === course.id && course.status === 'PUBLISHED',
      };
    }

    if (rule.programId) {
      const program = await tx.learningProgram.findFirst({
        where: {
          id: rule.programId,
          courses: { every: { course: { organizationId: academic } } },
        },
        select: {
          id: true,
          title: true,
          status: true,
          courses: {
            select: {
              course: {
                select: {
                  id: true,
                  status: true,
                  enrollmentMode: true,
                },
              },
            },
            orderBy: { order: 'asc' },
          },
        },
      });
      if (!program) {
        throw new NotFoundException('Referenced program not found');
      }
      const courses = program.courses.map((pc) => pc.course);
      const publishedCourseIds = new Set(
        courses.filter((c) => c.status === 'PUBLISHED').map((c) => c.id),
      );
      return {
        title: program.title,
        programStatus: program.status,
        courses,
        isGrantEligibleForCourse: (cid: string) =>
          program.status === 'PUBLISHED' && publishedCourseIds.has(cid),
      };
    }

    throw new NotFoundException('Assignment rule has no course or program');
  }

  private expandOrgUnits(
    units: Array<{ id: string; parentId: string | null }>,
    rootIds: string[],
  ): Set<string> {
    const expanded = new Set(rootIds);
    let changed = true;
    while (changed) {
      changed = false;
      for (const u of units) {
        if (u.parentId && expanded.has(u.parentId) && !expanded.has(u.id)) {
          expanded.add(u.id);
          changed = true;
        }
      }
    }
    return expanded;
  }

  private matchesRuleAudience(
    userId: string,
    userMeta: {
      activeAcademic: boolean;
      orgUnitId: string | null;
      roleIds: Set<string>;
    },
    rule: {
      targetType: AssignmentTargetType;
      orgUnitIds: Prisma.JsonValue;
      roleIds: Prisma.JsonValue;
      userIds: Prisma.JsonValue;
    },
    expandedUnits: Set<string>,
  ): boolean {
    if (!userMeta.activeAcademic) return false;
    if (rule.targetType === 'INDIVIDUAL') {
      return sortedIds(rule.userIds).includes(userId);
    }
    if (userMeta.orgUnitId && expandedUnits.has(userMeta.orgUnitId)) {
      return true;
    }
    const rIds = sortedIds(rule.roleIds);
    return rIds.some((rid) => userMeta.roleIds.has(rid));
  }

  private isSourceAuthoritativelyValid(
    src: {
      sourceType: string;
      assignmentRuleId: string | null;
      enrollmentRequestId: string | null;
      assignmentRule: {
        id: string;
        policy: AssignmentPolicy;
        courseId: string | null;
        programId: string | null;
        targetType: AssignmentTargetType;
        orgUnitIds: Prisma.JsonValue;
        roleIds: Prisma.JsonValue;
        userIds: Prisma.JsonValue;
        course: { organizationId: string; status: CourseStatus } | null;
        program: {
          status: string;
          courses: Array<{ courseId: string }>;
        } | null;
      } | null;
      enrollmentRequest: {
        id: string;
        userId: string;
        courseId: string | null;
        programId: string | null;
        status: string;
      } | null;
    },
    userId: string,
    course: {
      id: string;
      status: CourseStatus;
      enrollmentMode: CourseEnrollmentMode;
    },
    userMeta:
      | {
          activeAcademic: boolean;
          orgUnitId: string | null;
          roleIds: Set<string>;
        }
      | undefined,
    allUnits: Array<{ id: string; parentId: string | null }>,
    otherMatchedAutoRuleIds: Set<string>,
  ): boolean {
    switch (src.sourceType) {
      case 'COURSE_ASSIGNMENT': {
        if (
          !src.assignmentRule ||
          src.assignmentRule.policy !== 'AUTO_ENROLL'
        ) {
          return false;
        }
        if (src.assignmentRule.courseId !== course.id) return false;
        if (course.status !== 'PUBLISHED') return false;
        if (otherMatchedAutoRuleIds.has(src.assignmentRule.id)) return true;
        if (!userMeta) return false;
        const expanded = this.expandOrgUnits(
          allUnits,
          src.assignmentRule.targetType === 'GROUP'
            ? sortedIds(src.assignmentRule.orgUnitIds)
            : [],
        );
        return this.matchesRuleAudience(
          userId,
          userMeta,
          src.assignmentRule,
          expanded,
        );
      }
      case 'PROGRAM_ASSIGNMENT': {
        if (
          !src.assignmentRule ||
          src.assignmentRule.policy !== 'AUTO_ENROLL'
        ) {
          return false;
        }
        if (
          !src.assignmentRule.program ||
          src.assignmentRule.program.status !== 'PUBLISHED'
        ) {
          return false;
        }
        if (course.status !== 'PUBLISHED') return false;
        if (
          !src.assignmentRule.program.courses.some(
            (pc) => pc.courseId === course.id,
          )
        ) {
          return false;
        }
        if (otherMatchedAutoRuleIds.has(src.assignmentRule.id)) return true;
        if (!userMeta) return false;
        const expanded = this.expandOrgUnits(
          allUnits,
          src.assignmentRule.targetType === 'GROUP'
            ? sortedIds(src.assignmentRule.orgUnitIds)
            : [],
        );
        return this.matchesRuleAudience(
          userId,
          userMeta,
          src.assignmentRule,
          expanded,
        );
      }
      case 'APPROVAL_REQUEST': {
        const req = src.enrollmentRequest;
        if (!req || req.status !== 'APPROVED' || req.userId !== userId) {
          return false;
        }
        if (req.courseId === course.id) return true;
        if (req.programId && course.enrollmentMode === 'PUBLIC') return true;
        return false;
      }
      case 'SELF_ENROLLMENT':
        return course.enrollmentMode === 'PUBLIC';
      case 'ADMIN_MANUAL':
      case 'MANUAL_RETENTION':
        return true;
      case 'LEGACY_UNKNOWN':
      default:
        return false;
    }
  }

  private async requireAuthorizedActor(
    db: Db,
    actor: SessionActor,
    action: 'view' | 'update' | 'delete',
  ) {
    const user = await db.user.findFirst({
      where: {
        id: actor.id,
        active: true,
        memberships: { some: { organizationId: academic, active: true } },
      },
      include: { userRoles: { include: { role: true } } },
    });
    if (!user || !hasPermission(user, 'course_assignment', action)) {
      throw new ForbiddenException(
        `Missing course_assignment:${action} permission in default-academic.`,
      );
    }
    return user;
  }
}
