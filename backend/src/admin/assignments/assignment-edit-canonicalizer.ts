import { createHash } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  AssignmentPolicy,
  AssignmentTargetType,
  CourseEnrollmentMode,
  CourseStatus,
  Prisma,
} from '@prisma/client';
import { academicRules } from '../../enrollments/mandatory-course';
import { Db } from '../../rbac/rbac.service';
import { academic } from '../courses/course-builder.helpers';
import { sortedStringIds } from './smart-revoke-decision';

export interface CanonicalProposedPayload {
  action: 'EDIT' | 'DELETE';
  targetType: AssignmentTargetType;
  orgUnitIds: string[];
  roleIds: string[];
  userIds: string[];
  policy: AssignmentPolicy;
  dueAt: string | null;
  note: string | null;
}

export interface RuleCanonicalSource {
  id?: string;
  courseId?: string | null;
  programId?: string | null;
  targetType: AssignmentTargetType;
  orgUnitIds: Prisma.JsonValue;
  roleIds: Prisma.JsonValue;
  userIds: Prisma.JsonValue;
  policy: AssignmentPolicy;
  dueAt: Date | null;
  note: string | null;
}

export interface ResolvedRuleContent {
  title: string;
  programStatus: string | null;
  courses: Array<{
    id: string;
    status: CourseStatus;
    enrollmentMode: CourseEnrollmentMode;
  }>;
  isGrantEligibleForCourse: (courseId: string) => boolean;
}

export function hashCanonicalPayload(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export const CANONICAL_DELETE_PAYLOAD_HASH = hashCanonicalPayload({
  action: 'DELETE',
});

export function hasTimezoneOffset(value: string): boolean {
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(value.trim());
}

export function normalizeIsoOrNull(
  value: string | Date | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export function canonicalizeEditRulePayload(
  rule: RuleCanonicalSource,
  rawPayload: Record<string, unknown>,
  options?: { requireTimezoneOffset?: boolean },
): CanonicalProposedPayload & { action: 'EDIT' } {
  const targetType =
    (rawPayload.targetType as AssignmentTargetType | undefined) ??
    rule.targetType;
  if (targetType !== 'GROUP' && targetType !== 'INDIVIDUAL') {
    throw new BadRequestException('Invalid targetType.');
  }

  const rawOrgUnitIds =
    rawPayload.orgUnitIds !== undefined
      ? sortedStringIds(rawPayload.orgUnitIds)
      : targetType === 'GROUP'
        ? sortedStringIds(rule.orgUnitIds)
        : [];
  const rawRoleIds =
    rawPayload.roleIds !== undefined
      ? sortedStringIds(rawPayload.roleIds)
      : targetType === 'GROUP'
        ? sortedStringIds(rule.roleIds)
        : [];
  const rawUserIds =
    rawPayload.userIds !== undefined
      ? sortedStringIds(rawPayload.userIds)
      : targetType === 'INDIVIDUAL'
        ? sortedStringIds(rule.userIds)
        : [];

  if (
    targetType === 'GROUP' &&
    rawPayload.userIds !== undefined &&
    rawUserIds.length > 0
  ) {
    throw new BadRequestException(
      'GROUP assignments cannot specify individual userIds.',
    );
  }
  if (
    targetType === 'INDIVIDUAL' &&
    ((rawPayload.orgUnitIds !== undefined && rawOrgUnitIds.length > 0) ||
      (rawPayload.roleIds !== undefined && rawRoleIds.length > 0))
  ) {
    throw new BadRequestException(
      'INDIVIDUAL assignments cannot specify orgUnitIds or roleIds.',
    );
  }

  const orgUnitIds = targetType === 'GROUP' ? rawOrgUnitIds : [];
  const roleIds = targetType === 'GROUP' ? rawRoleIds : [];
  const userIds = targetType === 'INDIVIDUAL' ? rawUserIds : [];

  const policy =
    (rawPayload.policy as AssignmentPolicy | undefined) ?? rule.policy;
  if (
    policy !== 'AUTO_ENROLL' &&
    policy !== 'SELF_ENROLL' &&
    policy !== 'APPROVAL_REQUIRED'
  ) {
    throw new BadRequestException('Invalid policy.');
  }

  let dueAt: string | null = null;
  if (rawPayload.dueAt !== undefined) {
    if (rawPayload.dueAt === null) {
      dueAt = null;
    } else if (typeof rawPayload.dueAt === 'string') {
      if (
        options?.requireTimezoneOffset &&
        !hasTimezoneOffset(rawPayload.dueAt)
      ) {
        throw new BadRequestException(
          'dueAt must be an ISO-8601 timestamp with timezone offset.',
        );
      }
      const parsed = new Date(rawPayload.dueAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('Invalid dueAt timestamp.');
      }
      dueAt = parsed.toISOString();
    } else {
      throw new BadRequestException('Invalid dueAt timestamp.');
    }
  } else {
    dueAt = normalizeIsoOrNull(rule.dueAt);
  }

  const note =
    rawPayload.note !== undefined
      ? rawPayload.note === null
        ? null
        : typeof rawPayload.note === 'string'
          ? rawPayload.note.trim() || null
          : null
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

export async function assertNoDuplicateAssignmentRule(
  db: Db,
  ruleId: string,
  courseId: string | null | undefined,
  programId: string | null | undefined,
  proposed: {
    targetType: AssignmentTargetType;
    orgUnitIds: string[];
    roleIds: string[];
    userIds: string[];
    policy: AssignmentPolicy;
    dueAt: string | null;
    note: string | null;
  },
): Promise<void> {
  const duplicates = await db.courseAssignmentRule.findMany({
    where: {
      id: { not: ruleId },
      ...(courseId ? { courseId } : { programId }),
      targetType: proposed.targetType,
      policy: proposed.policy,
      dueAt: proposed.dueAt ? new Date(proposed.dueAt) : null,
      AND: [
        academicRules,
        proposed.note
          ? { note: proposed.note }
          : { OR: [{ note: null }, { note: '' }] },
      ],
    },
    select: { orgUnitIds: true, roleIds: true, userIds: true },
  });
  const sameSorted = (raw: Prisma.JsonValue, target: string[]) => {
    const list = sortedStringIds(raw);
    return (
      list.length === target.length &&
      list.every((id, idx) => id === target[idx])
    );
  };
  if (
    duplicates.some(
      (dup) =>
        sameSorted(dup.orgUnitIds, proposed.orgUnitIds) &&
        sameSorted(dup.roleIds, proposed.roleIds) &&
        sameSorted(dup.userIds, proposed.userIds),
    )
  ) {
    throw new ConflictException({
      code: 'DUPLICATE_ASSIGNMENT_RULE',
      message: 'An identical assignment rule already exists.',
    });
  }
}

export async function resolveRuleContent(
  db: Db,
  rule: { courseId: string | null; programId: string | null },
): Promise<ResolvedRuleContent> {
  if (rule.courseId) {
    const course = await db.course.findFirst({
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
    const program = await db.learningProgram.findFirst({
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
