import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CourseStatus, Prisma } from '@prisma/client';
import { academicRules } from '../../enrollments/mandatory-course';
import {
  recordEnrollmentSourcesBatch,
  ruleSourceMeta,
} from '../../enrollments/enrollment-sources';
import { Actor, Db, hasPermission } from '../../rbac/rbac.service';
import type { EnrollmentTargetsService } from './enrollment-targets.service';

type Scope = { courseId: string } | { programId: string };

export async function reconcileGrants(
  db: Db,
  targets: EnrollmentTargetsService,
  actor: Actor,
  scope: Scope,
  courseIds: string[],
  requireAuthority = false,
) {
  const course = 'courseId' in scope;
  const filter: Prisma.CourseAssignmentRuleWhereInput = course
    ? {
        OR: [
          scope,
          { program: { status: 'PUBLISHED', courses: { some: scope } } },
        ],
      }
    : scope;
  const rules = await db.courseAssignmentRule.findMany({
    where: { policy: 'AUTO_ENROLL', AND: [academicRules, filter] },
    orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
  });
  if (!rules.length) return;
  const allowed = hasPermission(actor, 'course_assignment', 'create');
  if (requireAuthority && !allowed)
    throw new ForbiddenException('Assignment permission required');
  if (!courseIds.length) return;
  const withdrawnItems = await db.assignmentOperationItem.findMany({
    where: {
      courseId: { in: courseIds },
      status: { in: ['APPLIED', 'RETAINED', 'PROTECTED'] },
      operation: {
        organizationId: 'default-academic',
        ruleId: { in: rules.map((r) => r.id) },
        type: {
          in: ['DELETE_RULE_KEEP_ENROLLMENTS', 'DELETE_RULE_REVOKE_ELIGIBLE'],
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
      userId: true,
      courseId: true,
      operation: { select: { ruleId: true } },
    },
  });
  const withdrawnPairs = new Set<string>();
  for (const item of withdrawnItems) {
    if (item.operation.ruleId) {
      withdrawnPairs.add(`${item.operation.ruleId}:${item.userId}:${item.courseId}`);
    }
  }
  const recipients = new Map<string, { id: string }[]>();
  const allMatchedByRule = new Map<string, { id: string }[]>();
  const seen = new Set<string>();
  await targets.resolveListTargets(db, rules, (id, users) => {
    allMatchedByRule.set(id, users);
    const pending = users.filter((user) => !seen.has(user.id));
    for (const user of pending) seen.add(user.id);
    if (pending.length) recipients.set(id, pending);
  });
  if (!allowed) {
    const active = await db.enrollment.count({
      where: {
        userId: { in: [...seen] },
        courseId: { in: courseIds },
        status: 'ACTIVE',
      },
    });
    if (active !== seen.size * courseIds.length)
      throw new ForbiddenException('Assignment permission required');
    for (const rule of rules) {
      const matched = allMatchedByRule.get(rule.id);
      if (!matched?.length) continue;
      const source = ruleSourceMeta(rule);
      await recordEnrollmentSourcesBatch(db, {
        userIds: matched.map((u) => u.id),
        courseIds,
        ...source,
        grantedById: actor.id,
      });
    }
    return;
  }
  for (const rule of rules) {
    const source = ruleSourceMeta(rule);
    const users = recipients.get(rule.id);
    for (const cid of courseIds) {
      const eligiblePrimary = (users ?? []).filter(
        (u) => !withdrawnPairs.has(`${rule.id}:${u.id}:${cid}`),
      );
      if (eligiblePrimary.length) {
        const changed = await targets.enroll(db, eligiblePrimary, [cid], {
          dueAt: rule.dueAt,
          assignmentRuleId: rule.id,
          programId: rule.programId,
          sourceType: source.sourceType,
          sourceKey: source.sourceKey,
          grantedById: actor.id,
          onlyMissing: true,
        });
        await recordAssignment(db, actor.id, rule.id, 'RECONCILE', {
          ...scope,
          matched: eligiblePrimary.length,
          changed,
        });
      }
      const allMatched = allMatchedByRule.get(rule.id) ?? [];
      const secondary = (users
        ? allMatched.filter((u) => !users.some((primary) => primary.id === u.id))
        : allMatched
      ).filter((u) => !withdrawnPairs.has(`${rule.id}:${u.id}:${cid}`));
      if (secondary.length) {
        await recordEnrollmentSourcesBatch(db, {
          userIds: secondary.map((u) => u.id),
          courseIds: [cid],
          ...source,
          grantedById: actor.id,
        });
      }
    }
  }
}

export async function reconcileCoursePublication(
  db: Db,
  targets: EnrollmentTargetsService,
  actor: Actor,
  previous: { id: string; status: CourseStatus },
  status: CourseStatus,
) {
  if (previous.status !== 'PUBLISHED' && status === 'PUBLISHED')
    await reconcileGrants(db, targets, actor, { courseId: previous.id }, [
      previous.id,
    ]);
}

export async function syncRulePage(
  db: Db,
  targets: EnrollmentTargetsService,
  actorId: string,
  id: string,
  after?: string,
) {
  const rule = await db.courseAssignmentRule.findFirst({
    where: { id, ...academicRules },
    include: {
      course: { select: { status: true } },
      program: {
        select: {
          status: true,
          courses: {
            where: { course: { status: 'PUBLISHED' } },
            select: { courseId: true },
          },
        },
      },
    },
  });
  if (!rule) throw new NotFoundException('Assignment rule not found');
  const courses =
    rule.course?.status === 'PUBLISHED' && rule.courseId
      ? [rule.courseId]
      : rule.program?.status === 'PUBLISHED'
        ? rule.program.courses.map((c) => c.courseId)
        : [];
  const eligible = rule.policy === 'AUTO_ENROLL' && courses.length > 0;
  const limit = Math.max(
    1,
    Math.min(100, Math.floor(1000 / Math.max(1, courses.length))),
  );
  const matches = eligible
    ? await targets.users(db, rule, { after, take: limit + 1 })
    : [];
  const users = matches.slice(0, limit);
  const source = ruleSourceMeta(rule);
  const success = await targets.enroll(db, users, courses, {
    dueAt: rule.dueAt,
    assignmentRuleId: id,
    programId: rule.programId,
    sourceType: source.sourceType,
    sourceKey: source.sourceKey,
    grantedById: actorId,
    onlyMissing: true,
  });
  const result = {
    success,
    skipped: users.length * courses.length - success,
    failed: 0,
    reason: !eligible ? 'INELIGIBLE' : !users.length ? 'NO_MATCH' : null,
    nextAfter: matches.length > limit ? users[limit - 1].id : null,
  };
  await recordAssignment(db, actorId, id, 'SYNC', {
    success,
    skipped: result.skipped,
    reason: result.reason,
    hasMore: !!result.nextAfter,
  });
  return result;
}

export async function recordAssignment(
  db: Db,
  actorId: string | null,
  resourceId: string,
  operation: 'CREATE' | 'UPDATE' | 'SYNC' | 'RECONCILE',
  metadataJson: Prisma.InputJsonObject,
) {
  await db.auditLog.create({
    data: {
      actorId,
      resourceId,
      resourceType: 'CourseAssignmentRule',
      action: 'COURSE_ASSIGNMENT.' + operation,
      source: actorId ? 'HTTP' : 'SYSTEM',
      auditScope: 'ACADEMIC',
      organizationId: 'default-academic',
      metadataJson,
    },
  });
}
