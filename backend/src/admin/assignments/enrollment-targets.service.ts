import { recordAssignment } from './assignment-reconciliation';
import {
  recalculateEnrollmentDeadlinesForCourses,
  recordEnrollmentSourcesBatch,
  ruleSourceMeta,
} from '../../enrollments/enrollment-sources';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AssignmentTargetType,
  EnrollmentSourceType,
  Prisma,
} from '@prisma/client';
import {
  applicableRules,
  assignmentAudience,
} from '../../enrollments/mandatory-course';
import { resolveEffectiveAppliedRulePairState } from './effective-rule-state';
import { PrismaService } from '../../prisma/prisma.service';
import { Db } from '../../rbac/rbac.service';
import { activeAcademicUser } from '../../team-center/team-scope.service';
import { academicCourse } from '../courses/course-builder.helpers';
export interface Targets {
  targetType?: AssignmentTargetType;
  orgUnitIds?: unknown;
  roleIds?: unknown;
  userIds?: unknown;
}
export interface AssignmentSelection {
  courseIds: string[];
  programIds: string[];
}
export interface AssignmentContent {
  courseId: string | null;
  programId: string | null;
  courseIds: string[];
}
const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : [];
class TenantLockBusy extends Error {}
export class ReconciliationFencedError extends Error {}

export interface ReconciliationFencing {
  requestId: string;
  workerId: string;
  fenceToken: number;
}

@Injectable()
export class EnrollmentTargetsService {
  private readonly logger = new Logger(EnrollmentTargetsService.name);

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async reconcileAutoEnrollForUser(
    userId: string,
    fencing?: ReconciliationFencing,
  ): Promise<number> {
    if (!this.prisma) return 0;
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction((tx) =>
          this.reconcileUnderLock(tx, userId, fencing),
        );
      } catch (error) {
        if (!(error instanceof TenantLockBusy) || attempt >= 11) throw error;
      }
    }
  }

  private async reconcileUnderLock(
    tx: Prisma.TransactionClient,
    userId: string,
    fencing?: ReconciliationFencing,
  ) {
    await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`;
    try {
      await tx.$queryRaw`SELECT "id" FROM "TenantConfig" WHERE "id" = 'default' FOR SHARE`;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.meta?.code === '55P03'
      )
        throw new TenantLockBusy('TenantConfig lock wait expired', {
          cause: error,
        });
      throw error;
    }
    await tx.$executeRaw`SET LOCAL lock_timeout = DEFAULT`;
    if (fencing) {
      const reqRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "AssignmentReconciliationRequest"
        WHERE "id" = ${fencing.requestId}
          AND "leaseOwner" = ${fencing.workerId}
          AND "fenceToken" = ${fencing.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentReconciliationStatus"
          AND "leaseExpiresAt" > timezone('UTC', CURRENT_TIMESTAMP)
        FOR UPDATE
      `;
      if (reqRows.length === 0) {
        throw new ReconciliationFencedError(
          'HR reconciliation lease expired or was fenced by another worker',
        );
      }
    }
    const total = await this.reconcileLockedUser(tx, userId);
    if (fencing) {
      await tx.$executeRaw`
        UPDATE "AssignmentReconciliationRequest"
        SET
          "status" = 'COMPLETED'::"AssignmentReconciliationStatus",
          "reconciledCount" = ${total},
          "lastError" = NULL,
          "leaseOwner" = NULL,
          "leaseExpiresAt" = NULL,
          "completedAt" = timezone('UTC', CURRENT_TIMESTAMP),
          "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
        WHERE "id" = ${fencing.requestId}
          AND "leaseOwner" = ${fencing.workerId}
          AND "fenceToken" = ${fencing.fenceToken}
          AND "status" = 'PROCESSING'::"AssignmentReconciliationStatus"
      `;
    }
    return total;
  }

  private async reconcileLockedUser(
    tx: Prisma.TransactionClient,
    userId: string,
  ) {
    const candidateRules = await tx.courseAssignmentRule.findMany({
      where: {
        policy: 'AUTO_ENROLL',
        AND: [applicableRules, await assignmentAudience(tx, userId)],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    const candidateRuleIds = candidateRules.map((r) => r.id);
    if (candidateRuleIds.length > 0) {
      await tx.$queryRaw`
        SELECT "id" FROM "CourseAssignmentRule"
        WHERE "id" = ANY(${candidateRuleIds}::text[])
        ORDER BY "id" ASC
        FOR SHARE
      `;
    }
    const rules =
      candidateRuleIds.length > 0
        ? await tx.courseAssignmentRule.findMany({
            where: { id: { in: candidateRuleIds } },
            select: {
              id: true,
              courseId: true,
              programId: true,
              dueAt: true,
              course: {
                select: { id: true, organizationId: true, status: true },
              },
              program: {
                select: {
                  id: true,
                  status: true,
                  courses: {
                    select: {
                      courseId: true,
                      course: {
                        select: { organizationId: true, status: true },
                      },
                    },
                  },
                },
              },
            },
          })
        : [];

    const withdrawnPairs = new Set<string>();
    if (candidateRuleIds.length > 0) {
      const withdrawnItems = await tx.assignmentOperationItem.findMany({
        where: {
          userId,
          status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
          operation: {
            organizationId: 'default-academic',
            ruleId: { in: candidateRuleIds },
            type: {
              in: [
                'DELETE_RULE_KEEP_ENROLLMENTS',
                'DELETE_RULE_REVOKE_ELIGIBLE',
                'EDIT_RULE',
              ],
            },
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
        },
        select: {
          courseId: true,
          status: true,
          operation: {
            select: { ruleId: true, type: true, proposedConfig: true },
          },
        },
      });
      const hasEdit = withdrawnItems.some(
        (i) => i.operation.type === 'EDIT_RULE',
      );
      let userOrgUnitId: string | null = null;
      let userRoleIds: string[] = [];
      let unitsById = new Map<string, { id: string; parentId: string | null }>();
      if (hasEdit) {
        const [u, units] = await Promise.all([
          tx.user.findUnique({
            where: { id: userId },
            select: {
              orgUnitId: true,
              userRoles: { select: { roleId: true } },
            },
          }),
          tx.orgUnit.findMany({ select: { id: true, parentId: true } }),
        ]);
        userOrgUnitId = u?.orgUnitId ?? null;
        userRoleIds = u?.userRoles.map((r) => r.roleId) ?? [];
        unitsById = new Map(units.map((unit) => [unit.id, unit]));
      }
      for (const item of withdrawnItems) {
        if (!item.operation.ruleId) continue;
        const effective = resolveEffectiveAppliedRulePairState({
          operationType: item.operation.type,
          itemStatus: item.status,
          proposedConfig: item.operation.proposedConfig,
          userId,
          userOrgUnitId,
          userRoleIds,
          unitsById,
        });
        if (effective.withdrawnFromAutoEnroll) {
          withdrawnPairs.add(`${item.operation.ruleId}:${item.courseId}`);
        }
      }
    }

    let total = 0;
    for (const rule of rules) {
      const rawCourseIds =
        rule.courseId && rule.course
          ? rule.course.organizationId === 'default-academic' &&
            rule.course.status === 'PUBLISHED'
            ? [rule.course.id]
            : []
          : rule.programId &&
              rule.program &&
              rule.program.status === 'PUBLISHED'
            ? rule.program.courses
                .filter(
                  ({ course }) =>
                    course.organizationId === 'default-academic' &&
                    course.status === 'PUBLISHED',
                )
                .map(({ courseId }) => courseId)
            : [];
      const eligibleCourseIds = rawCourseIds.filter(
        (cid) => !withdrawnPairs.has(`${rule.id}:${cid}`),
      );
      if (eligibleCourseIds.length) {
        const source = ruleSourceMeta(rule);
        const changed = await this.enroll(
          tx,
          [{ id: userId }],
          eligibleCourseIds,
          {
            dueAt: rule.dueAt,
            assignmentRuleId: rule.id,
            programId: rule.programId,
            sourceType: source.sourceType,
            sourceKey: source.sourceKey,
            onlyMissing: true,
          },
        );
        if (changed)
          await recordAssignment(tx, null, rule.id, 'RECONCILE', {
            changed,
            trigger: 'HR',
          });
        total += changed;
      }
    }
    const activeUserEnrollments = await tx.enrollment.findMany({
      where: {
        userId,
        status: 'ACTIVE',
        course: { organizationId: 'default-academic' },
      },
      select: { courseId: true },
    });
    if (activeUserEnrollments.length) {
      await recalculateEnrollmentDeadlinesForCourses(
        tx,
        activeUserEnrollments.map((e) => e.courseId),
        [userId],
      );
    }
    return total;
  }

  async reconcileAutoEnrollForUsers(
    userIds: Iterable<string>,
  ): Promise<{ reconciled: number; failedUserIds: string[] }> {
    const uniqueIds = [...new Set(userIds)];
    let reconciled = 0;
    const failedUserIds: string[] = [];
    for (const userId of uniqueIds) {
      try {
        reconciled += await this.reconcileAutoEnrollForUser(userId);
      } catch (error) {
        failedUserIds.push(userId);
        this.logger.error(
          `Failed to reconcile AUTO_ENROLL assignments for user ${userId}`,
          error,
        );
      }
    }
    return { reconciled, failedUserIds };
  }
  async resolveContent(
    db: Db,
    selection: AssignmentSelection,
  ): Promise<AssignmentContent[]> {
    if (selection.courseIds.length) {
      const courses = await db.course.findMany({
        where: {
          id: { in: selection.courseIds },
          organizationId: 'default-academic',
          status: { not: 'ARCHIVED' },
        },
        select: { id: true },
      });
      if (courses.length !== selection.courseIds.length)
        throw new NotFoundException('Course not found');
      return selection.courseIds.map((courseId) => ({
        courseId,
        programId: null,
        courseIds: [courseId],
      }));
    }
    const programs = await db.learningProgram.findMany({
      where: { id: { in: selection.programIds }, status: { not: 'ARCHIVED' } },
      select: {
        status: true,
        id: true,
        courses: {
          select: {
            courseId: true,
            course: { select: { organizationId: true, status: true } },
          },
        },
      },
    });
    if (
      programs.length !== selection.programIds.length ||
      programs.some((program) =>
        program.courses.some(
          ({ course }) => course.organizationId !== 'default-academic',
        ),
      )
    )
      throw new NotFoundException('Program not found');
    const programsById = new Map(
      programs.map((program) => [program.id, program]),
    );
    return selection.programIds.map((programId) => ({
      courseId: null,
      programId,
      courseIds:
        programsById.get(programId)?.status !== 'PUBLISHED'
          ? []
          : (programsById
              .get(programId)
              ?.courses.filter(({ course }) => course.status !== 'ARCHIVED')
              .map(({ courseId }) => courseId) ?? []),
    }));
  }
  async courses(db: Db, courseId?: string | null, programId?: string | null) {
    if (!!courseId === !!programId)
      throw new BadRequestException(
        'Exactly one courseId or programId is required',
      );
    if (courseId) {
      await academicCourse(db, courseId);
      return [courseId];
    }
    const program = await db.learningProgram.findUnique({
      where: { id: programId! },
      include: { courses: { include: { course: true } } },
    });
    if (
      !program ||
      program.courses.some(
        (c) => c.course.organizationId !== 'default-academic',
      )
    )
      throw new NotFoundException('Program not found');
    return program.courses.map((c) => c.courseId);
  }
  async validate(db: Db, target: Targets) {
    const orgUnitIds = ids(target.orgUnitIds),
      roleIds = ids(target.roleIds),
      userIds = ids(target.userIds);
    if (
      (target.targetType === 'GROUP' &&
        !orgUnitIds.length &&
        !roleIds.length) ||
      (target.targetType === 'INDIVIDUAL' && !userIds.length)
    )
      throw new BadRequestException('Assignment target is required');
    if (!orgUnitIds.length && !roleIds.length && !userIds.length)
      throw new BadRequestException(
        'At least one assignment target is required',
      );
    const [units, roles, users] = await Promise.all([
      db.orgUnit.count({ where: { active: true, id: { in: orgUnitIds } } }),
      db.role.count({ where: { id: { in: roleIds } } }),
      db.user.count({ where: { ...activeAcademicUser, id: { in: userIds } } }),
    ]);
    if (
      units !== orgUnitIds.length ||
      roles !== roleIds.length ||
      users !== userIds.length
    )
      throw new BadRequestException('Invalid assignment targets');
  }
  async users(
    db: Db,
    target: Targets,
    page?: { after?: string; take: number },
  ) {
    const units = await db.orgUnit.findMany({
      select: { id: true, parentId: true },
    });
    const expanded = new Set(
      target.targetType === 'INDIVIDUAL' ? [] : ids(target.orgUnitIds),
    );
    let changed = true;
    while (changed) {
      changed = false;
      for (const unit of units)
        if (
          unit.parentId &&
          expanded.has(unit.parentId) &&
          !expanded.has(unit.id)
        ) {
          expanded.add(unit.id);
          changed = true;
        }
    }
    return db.user.findMany({
      where: {
        ...activeAcademicUser,
        ...(page?.after ? { id: { gt: page.after } } : {}),
        OR: [
          {
            id: {
              in: target.targetType === 'GROUP' ? [] : ids(target.userIds),
            },
          },
          { orgUnitId: { in: [...expanded] } },
          {
            userRoles: {
              some: {
                roleId: {
                  in:
                    target.targetType === 'INDIVIDUAL'
                      ? []
                      : ids(target.roleIds),
                },
              },
            },
          },
        ],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: page?.take,
    });
  }
  async resolveListTargets(
    db: Db,
    rules: readonly (Targets & { id: string })[],
    onMatch?: (ruleId: string, users: { id: string }[]) => void,
  ) {
    if (!rules.length) return new Map();
    const orgUnitIds = [
      ...new Set(rules.flatMap((rule) => ids(rule.orgUnitIds))),
    ];
    const roleIds = [...new Set(rules.flatMap((rule) => ids(rule.roleIds)))];
    const userIds = [...new Set(rules.flatMap((rule) => ids(rule.userIds)))];
    const [allUnits, roles, users] = await Promise.all([
      db.orgUnit.findMany({
        select: { id: true, parentId: true, nameI18n: true },
        orderBy: { id: 'asc' },
      }),
      db.role.findMany({
        where: { id: { in: roleIds } },
        select: { id: true, nameI18n: true },
        orderBy: { id: 'asc' },
      }),
      db.user.findMany({
        where: { ...activeAcademicUser, id: { in: userIds } },
        select: { id: true, username: true, firstName: true, lastName: true },
        orderBy: { id: 'asc' },
      }),
    ]);
    const unitById = new Map(allUnits.map((unit) => [unit.id, unit]));
    const childrenByParent = new Map<string, string[]>();
    for (const unit of allUnits) {
      if (!unit.parentId) continue;
      const children = childrenByParent.get(unit.parentId) ?? [];
      children.push(unit.id);
      childrenByParent.set(unit.parentId, children);
    }
    const candidateUnits = new Set(orgUnitIds);
    const pendingCandidateUnits = [...orgUnitIds];
    while (pendingCandidateUnits.length) {
      const parentId = pendingCandidateUnits.pop()!;
      for (const childId of childrenByParent.get(parentId) ?? [])
        if (!candidateUnits.has(childId)) {
          candidateUnits.add(childId);
          pendingCandidateUnits.push(childId);
        }
    }
    const candidates = await db.user.findMany({
      where: {
        ...activeAcademicUser,
        OR: [
          { id: { in: userIds } },
          { orgUnitId: { in: [...candidateUnits] } },
          { userRoles: { some: { roleId: { in: roleIds } } } },
        ],
      },
      select: {
        id: true,
        orgUnitId: true,
        userRoles: { select: { roleId: true } },
      },
      orderBy: { id: 'asc' },
    });
    const rolesById = new Map(roles.map((role) => [role.id, role]));
    const usersById = new Map(users.map((user) => [user.id, user]));
    const results = new Map();
    for (const rule of rules) {
      const selectedUnits =
        rule.targetType === 'INDIVIDUAL' ? [] : ids(rule.orgUnitIds);
      const selectedRoles =
        rule.targetType === 'INDIVIDUAL' ? [] : ids(rule.roleIds);
      const selectedUsers =
        rule.targetType === 'GROUP' ? [] : ids(rule.userIds);
      const expandedUnits = new Set(selectedUnits);
      const pendingUnits = [...selectedUnits];
      while (pendingUnits.length) {
        const parentId = pendingUnits.pop()!;
        for (const childId of childrenByParent.get(parentId) ?? [])
          if (!expandedUnits.has(childId)) {
            expandedUnits.add(childId);
            pendingUnits.push(childId);
          }
      }
      const roleSet = new Set(selectedRoles);
      const userSet = new Set(selectedUsers);
      const matchedUsers = candidates.filter(
        (user) =>
          userSet.has(user.id) ||
          (user.orgUnitId !== null && expandedUnits.has(user.orgUnitId)) ||
          user.userRoles.some(({ roleId }) => roleSet.has(roleId)),
      );
      if (onMatch) {
        onMatch(rule.id, matchedUsers);
        continue;
      }
      results.set(rule.id, {
        targets: {
          orgUnits: selectedUnits.flatMap((id) => {
            const unit = unitById.get(id);
            return unit ? [{ id: unit.id, nameI18n: unit.nameI18n }] : [];
          }),
          roles: selectedRoles.flatMap((id) => {
            const role = rolesById.get(id);
            return role ? [{ id: role.id, nameI18n: role.nameI18n }] : [];
          }),
          users: selectedUsers.flatMap((id) => {
            const user = usersById.get(id);
            return user ? [user] : [];
          }),
        },
        matchedUserCount: matchedUsers.length,
      });
    }
    return results;
  }
  async enroll(
    db: Db,
    users: { id: string }[],
    courses: string[],
    options?: {
      dueAt?: Date | null;
      assignmentRuleId?: string | null;
      programId?: string | null;
      sourceType?: EnrollmentSourceType;
      sourceKey?: string;
      grantedById?: string | null;
      independentDueAt?: Date | null;
      onlyMissing?: boolean;
    },
  ) {
    if (!users.length || !courses.length) return 0;
    const userIds = [...new Set(users.map((u) => u.id))];
    const courseIds = [...new Set(courses)];
    const affected = await db.$executeRaw`
      INSERT INTO "Enrollment" AS e
        ("id", "userId", "courseId", "status", "dueAt", "independentDueAt", "assignmentRuleId", "updatedAt")
      SELECT gen_random_uuid()::text, u, c, 'ACTIVE', (${options?.dueAt ?? null}::timestamptz AT TIME ZONE 'UTC'),
             (${options?.independentDueAt ?? null}::timestamptz AT TIME ZONE 'UTC'),
             ${options?.assignmentRuleId ?? null}::text, timezone('UTC', CURRENT_TIMESTAMP)
      FROM unnest(${userIds}::text[]) AS u CROSS JOIN unnest(${courseIds}::text[]) AS c
      ORDER BY u, c
      ON CONFLICT ("userId","courseId") DO UPDATE SET
        "status" = 'ACTIVE',
        "cancellationReason" = CASE
          WHEN e."status" <> 'ACTIVE' THEN NULL
          ELSE e."cancellationReason" END,
        "cancelledAt" = CASE
          WHEN e."status" <> 'ACTIVE' THEN NULL
          ELSE e."cancelledAt" END,
        "cancelledById" = CASE
          WHEN e."status" <> 'ACTIVE' THEN NULL
          ELSE e."cancelledById" END,
        "independentDueAt" = LEAST(e."independentDueAt", EXCLUDED."independentDueAt",
          CASE WHEN e."assignmentRuleId" IS NULL AND e."dueAt" IS NOT NULL
            AND NOT EXISTS (SELECT FROM "EnrollmentSource" s WHERE s."enrollmentId" = e.id
              AND s."sourceType" IN ('COURSE_ASSIGNMENT','PROGRAM_ASSIGNMENT'))
            THEN e."dueAt" END),
        "dueAt" = LEAST(e."dueAt", EXCLUDED."dueAt"),
        "assignmentRuleId" = CASE
          WHEN e."assignmentRuleId" IS NULL OR e."dueAt" IS NULL AND EXCLUDED."dueAt" IS NOT NULL
            OR EXCLUDED."dueAt" < e."dueAt"
          THEN COALESCE(EXCLUDED."assignmentRuleId", e."assignmentRuleId")
          ELSE e."assignmentRuleId" END,
        "updatedAt" = timezone('UTC', CURRENT_TIMESTAMP)
      WHERE (e."status" <> 'ACTIVE' AND e."cancellationReason" IS DISTINCT FROM 'ADMIN_MANUAL'::"EnrollmentCancellationReason")
         OR (e.status = 'ACTIVE' AND e."assignmentRuleId" IS NULL AND e."dueAt" IS NOT NULL
           AND e."independentDueAt" IS NULL AND EXCLUDED."assignmentRuleId" IS NOT NULL
           AND NOT EXISTS (SELECT FROM "EnrollmentSource" s WHERE s."enrollmentId" = e.id
             AND s."sourceType" IN ('COURSE_ASSIGNMENT','PROGRAM_ASSIGNMENT')))
         OR (e.status = 'ACTIVE' AND EXCLUDED."independentDueAt" IS NOT NULL
           AND (e."independentDueAt" IS NULL OR EXCLUDED."independentDueAt" < e."independentDueAt"))
         OR (${!options?.onlyMissing} AND e."status" = 'ACTIVE' AND (e."assignmentRuleId" IS NULL AND EXCLUDED."assignmentRuleId" IS NOT NULL
         OR EXCLUDED."dueAt" IS NOT NULL AND (e."dueAt" IS NULL OR EXCLUDED."dueAt" < e."dueAt")))
    `;
    const sourceType =
      options?.sourceType ??
      (options?.assignmentRuleId && !options.independentDueAt
        ? options.programId
          ? EnrollmentSourceType.PROGRAM_ASSIGNMENT
          : EnrollmentSourceType.COURSE_ASSIGNMENT
        : undefined);
    const sourceKey =
      options?.sourceKey ??
      (options?.assignmentRuleId && sourceType
        ? `${sourceType}:${options.assignmentRuleId}`
        : undefined);
    if (sourceType && sourceKey) {
      await recordEnrollmentSourcesBatch(db, {
        userIds,
        courseIds,
        sourceType,
        sourceKey,
        assignmentRuleId: options?.assignmentRuleId ?? null,
        programId: options?.programId ?? null,
        grantedById: options?.grantedById ?? null,
      });
    }
    return affected;
  }

  async enrollApproved(
    db: Db,
    userId: string,
    courseIds: string[],
    programId?: string,
    enrollmentRequestId?: string,
    grantedById?: string,
  ) {
    if (!courseIds.length) return;
    const rules = await db.courseAssignmentRule.findMany({
      where: {
        dueAt: { not: null },
        AND: [applicableRules, await assignmentAudience(db, userId)],
        OR: [
          { courseId: { in: courseIds } },
          ...(programId ? [{ programId }] : []),
        ],
      },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true, courseId: true, dueAt: true, policy: true },
    });
    const ruleIds = rules.map((r) => r.id);
    const activeEditOverrides = new Map<
      string,
      { policy: string; dueAt: Date | null }
    >();
    const deletedRulePairs = new Set<string>();
    if (ruleIds.length > 0) {
      const opItems = await db.assignmentOperationItem.findMany({
        where: {
          userId,
          courseId: { in: courseIds },
          status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
          operation: {
            organizationId: 'default-academic',
            ruleId: { in: ruleIds },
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
        },
        select: {
          courseId: true,
          operation: {
            select: { ruleId: true, type: true, proposedConfig: true },
          },
        },
      });
      for (const item of opItems) {
        if (!item.operation.ruleId) continue;
        const key = `${item.operation.ruleId}:${item.courseId}`;
        if (
          item.operation.type === 'DELETE_RULE_KEEP_ENROLLMENTS' ||
          item.operation.type === 'DELETE_RULE_REVOKE_ELIGIBLE'
        ) {
          deletedRulePairs.add(key);
        } else if (item.operation.type === 'EDIT_RULE') {
          const cfg = (item.operation.proposedConfig ?? {}) as {
            policy?: string;
            dueAt?: string | null;
          };
          activeEditOverrides.set(key, {
            policy: cfg.policy ?? 'AUTO_ENROLL',
            dueAt: cfg.dueAt ? new Date(cfg.dueAt) : null,
          });
        }
      }
    }
    const scheduled = new Set(courseIds);
    for (const rule of rules) {
      const ids = (rule.courseId
        ? [rule.courseId].filter((id) => scheduled.has(id))
        : [...scheduled]
      ).filter((cid) => {
        const key = `${rule.id}:${cid}`;
        if (deletedRulePairs.has(key)) return false;
        const effPolicy =
          activeEditOverrides.get(key)?.policy ?? rule.policy;
        return effPolicy !== 'AUTO_ENROLL';
      });
      if (!ids.length) continue;
      for (const cid of ids) {
        const key = `${rule.id}:${cid}`;
        const effDueAt = activeEditOverrides.has(key)
          ? (activeEditOverrides.get(key)?.dueAt ?? null)
          : rule.dueAt;
        await this.enroll(db, [{ id: userId }], [cid], {
          dueAt: effDueAt,
          independentDueAt: effDueAt,
          assignmentRuleId: rule.id,
        });
        scheduled.delete(cid);
      }
    }
    const remaining = new Set(courseIds);
    for (const rule of rules) {
      if (!remaining.size) break;
      const ids = (rule.courseId ? [rule.courseId] : [...remaining]).filter(
        (cid) => {
          if (!remaining.has(cid)) return false;
          const key = `${rule.id}:${cid}`;
          if (deletedRulePairs.has(key)) return false;
          const effPolicy =
            activeEditOverrides.get(key)?.policy ?? rule.policy;
          return effPolicy === 'AUTO_ENROLL';
        },
      );
      if (!ids.length) continue;
      for (const cid of ids) {
        const key = `${rule.id}:${cid}`;
        const effDueAt = activeEditOverrides.has(key)
          ? (activeEditOverrides.get(key)?.dueAt ?? null)
          : rule.dueAt;
        await this.enroll(db, [{ id: userId }], [cid], {
          dueAt: effDueAt,
          assignmentRuleId: rule.id,
          programId: rule.courseId ? null : (programId ?? null),
        });
        remaining.delete(cid);
      }
    }
    const unscheduled = [...remaining].filter((id) => scheduled.has(id));
    if (unscheduled.length)
      await this.enroll(db, [{ id: userId }], unscheduled);
    if (enrollmentRequestId) {
      await recordEnrollmentSourcesBatch(db, {
        userIds: [userId],
        courseIds,
        sourceType: EnrollmentSourceType.APPROVAL_REQUEST,
        sourceKey: `APPROVAL_REQUEST:${enrollmentRequestId}`,
        programId: programId ?? null,
        enrollmentRequestId,
        grantedById: grantedById ?? null,
      });
    }
  }
  async audienceOptions(db: Db) {
    const [allUnits, orgUnitCounts, roles, roleCounts, users] =
      await Promise.all([
        db.orgUnit.findMany({
          select: {
            id: true,
            code: true,
            nameI18n: true,
            parentId: true,
            active: true,
            sortOrder: true,
          },
        }),
        db.user.groupBy({
          by: ['orgUnitId'],
          where: { ...activeAcademicUser, orgUnitId: { not: null } },
          _count: { _all: true },
        }),
        db.role.findMany({
          select: { id: true, code: true, nameI18n: true, level: true },
          orderBy: [{ level: 'asc' }, { code: 'asc' }],
        }),
        db.userRole.groupBy({
          by: ['roleId'],
          where: { user: activeAcademicUser },
          _count: { _all: true },
        }),
        db.user.findMany({
          where: activeAcademicUser,
          select: {
            id: true,
            username: true,
            firstName: true,
            lastName: true,
            employeeCode: true,
            orgUnitId: true,
            userRoles: { select: { roleId: true } },
          },
          orderBy: [
            { lastName: 'asc' },
            { firstName: 'asc' },
            { username: 'asc' },
          ],
        }),
      ]);
    const unitById = new Map(allUnits.map((unit) => [unit.id, unit]));
    const subtreeCounts = new Map(allUnits.map((unit) => [unit.id, 0]));
    for (const group of orgUnitCounts) {
      if (!group.orgUnitId) continue;
      let unit = unitById.get(group.orgUnitId);
      const visited = new Set<string>();
      while (unit && !visited.has(unit.id)) {
        visited.add(unit.id);
        subtreeCounts.set(
          unit.id,
          (subtreeCounts.get(unit.id) ?? 0) + group._count._all,
        );
        unit = unit.parentId ? unitById.get(unit.parentId) : undefined;
      }
    }
    const activeRoles = new Map(
      roleCounts.map(({ roleId, _count }) => [roleId, _count._all]),
    );
    const orgUnits = allUnits
      .filter(({ active }) => active)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code))
      .map(({ id, code, nameI18n, parentId }) => ({
        id,
        code,
        nameI18n,
        parentId,
        memberCount: subtreeCounts.get(id) ?? 0,
      }));
    return {
      orgUnits,
      roles: roles.map((role) => ({
        ...role,
        memberCount: activeRoles.get(role.id) ?? 0,
      })),
      users: users.map(({ userRoles, ...user }) => {
        const orgUnitPathIds: string[] = [];
        let unit = user.orgUnitId ? unitById.get(user.orgUnitId) : undefined;
        const visited = new Set<string>();
        while (unit && !visited.has(unit.id)) {
          visited.add(unit.id);
          orgUnitPathIds.push(unit.id);
          unit = unit.parentId ? unitById.get(unit.parentId) : undefined;
        }
        return {
          ...user,
          orgUnitPathIds,
          roleIds: userRoles.map(({ roleId }) => roleId).sort(),
        };
      }),
    };
  }
  async labels(db: Db, target: Targets) {
    const [orgUnits, roles, users] = await Promise.all([
      db.orgUnit.findMany({
        where: { id: { in: ids(target.orgUnitIds) } },
        select: { id: true, nameI18n: true },
      }),
      db.role.findMany({
        where: {
          id: {
            in: target.targetType === 'INDIVIDUAL' ? [] : ids(target.roleIds),
          },
        },
        select: { id: true, nameI18n: true },
      }),
      db.user.findMany({
        where: {
          ...activeAcademicUser,
          id: { in: target.targetType === 'GROUP' ? [] : ids(target.userIds) },
        },
        select: { id: true, username: true, firstName: true, lastName: true },
      }),
    ]);
    return { orgUnits, roles, users };
  }
}
