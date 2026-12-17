import {
  AssignmentPolicy,
  AssignmentTargetType,
  CourseEnrollmentMode,
  CourseStatus,
  EnrollmentCancellationReason,
  EnrollmentStatus,
  Prisma,
} from '@prisma/client';

export type DeleteAssignmentMode =
  | 'DELETE_RULE_KEEP_ENROLLMENTS'
  | 'DELETE_RULE_REVOKE_ELIGIBLE';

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

export const PROTECTION_PRECEDENCE: PrimaryProtectionCategory[] = [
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

export interface AuthoritativeSourceInput {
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
}

export interface SourceUserMeta {
  activeAcademic: boolean;
  orgUnitId: string | null;
  roleIds: Set<string>;
}

export function sortedStringIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(value.filter((v): v is string => typeof v === 'string')),
  ].sort();
}

export function expandOrgUnitTree(
  allUnits: Array<{ id: string; parentId: string | null }>,
  rootIds: string[],
): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const unit of allUnits) {
    if (!unit.parentId) continue;
    const list = childrenByParent.get(unit.parentId) ?? [];
    list.push(unit.id);
    childrenByParent.set(unit.parentId, list);
  }
  const result = new Set<string>(rootIds);
  const queue = [...rootIds];
  while (queue.length > 0) {
    const next = queue.shift()!;
    for (const childId of childrenByParent.get(next) ?? []) {
      if (!result.has(childId)) {
        result.add(childId);
        queue.push(childId);
      }
    }
  }
  return result;
}

export function matchesRuleAudienceForUser(
  userId: string,
  userMeta: SourceUserMeta,
  rule: {
    targetType: AssignmentTargetType;
    roleIds: Prisma.JsonValue;
    userIds: Prisma.JsonValue;
  },
  expandedOrgUnits: Set<string>,
): boolean {
  if (!userMeta.activeAcademic) return false;
  if (rule.targetType === 'INDIVIDUAL') {
    return sortedStringIds(rule.userIds).includes(userId);
  }
  if (userMeta.orgUnitId && expandedOrgUnits.has(userMeta.orgUnitId)) {
    return true;
  }
  const rIds = sortedStringIds(rule.roleIds);
  return rIds.some((rid) => userMeta.roleIds.has(rid));
}

export function isSourceAuthoritativelyValid(
  src: AuthoritativeSourceInput,
  userId: string,
  course: {
    id: string;
    status: CourseStatus;
    enrollmentMode: CourseEnrollmentMode;
  },
  userMeta: SourceUserMeta | undefined,
  allUnits: Array<{ id: string; parentId: string | null }>,
  otherMatchedAutoRuleIds?: Set<string>,
): boolean {
  switch (src.sourceType) {
    case 'COURSE_ASSIGNMENT': {
      if (!src.assignmentRule || src.assignmentRule.policy !== 'AUTO_ENROLL') {
        return false;
      }
      if (src.assignmentRule.courseId !== course.id) return false;
      if (course.status !== 'PUBLISHED') return false;
      if (otherMatchedAutoRuleIds?.has(src.assignmentRule.id)) return true;
      if (!userMeta) return false;
      const expanded = expandOrgUnitTree(
        allUnits,
        src.assignmentRule.targetType === 'GROUP'
          ? sortedStringIds(src.assignmentRule.orgUnitIds)
          : [],
      );
      return matchesRuleAudienceForUser(
        userId,
        userMeta,
        src.assignmentRule,
        expanded,
      );
    }
    case 'PROGRAM_ASSIGNMENT': {
      if (!src.assignmentRule || src.assignmentRule.policy !== 'AUTO_ENROLL') {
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
      if (otherMatchedAutoRuleIds?.has(src.assignmentRule.id)) return true;
      if (!userMeta) return false;
      const expanded = expandOrgUnitTree(
        allUnits,
        src.assignmentRule.targetType === 'GROUP'
          ? sortedStringIds(src.assignmentRule.orgUnitIds)
          : [],
      );
      return matchesRuleAudienceForUser(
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

export interface SmartRevokeDecisionInput {
  enrollmentStatus: EnrollmentStatus;
  cancellationReason: EnrollmentCancellationReason | null;
  actionMode: DeleteAssignmentMode;
  offlineSeatConsent: boolean;
  validOtherSources: string[];
  hasLegacyUnknown: boolean;
  hasCompletedOrCertified: boolean;
  hasOfflineActiveOrAttended: boolean;
  registeredOfflineSessionIds: string[];
  hasActiveAssessmentTimer: boolean;
  hasAssessmentAttempt: boolean;
  hasHomeworkSubmission: boolean;
  hasInProgressLearning: boolean;
}

export interface SmartRevokePairDecision {
  itemStatus: 'APPLIED' | 'RETAINED' | 'PROTECTED' | 'SKIPPED';
  actionTaken:
    | 'RETAINED_BY_OTHER_SOURCE'
    | 'CREATED_MANUAL_RETENTION'
    | 'REVOKED_SMART_REVOKE'
    | 'PROTECTED_LEARNING'
    | 'PROTECTED_LEGACY_UNKNOWN'
    | 'PROTECTED_OFFLINE_SEAT'
    | 'PROTECTED_ADMIN_MANUAL'
    | 'SKIPPED_NOT_ACTIVE';
  reasonCode: string;
  primaryProtectionCategory: PrimaryProtectionCategory | null;
  protectionReasons: PrimaryProtectionCategory[];
  needsManualRetention: boolean;
  releaseOfflineSessionIds: string[];
  requiresFreshConsent: boolean;
}

export function evaluateSmartRevokePairDecision(
  input: SmartRevokeDecisionInput,
): SmartRevokePairDecision {
  if (input.enrollmentStatus === 'CANCELLED') {
    if (input.cancellationReason === 'ADMIN_MANUAL') {
      return {
        itemStatus: 'PROTECTED',
        actionTaken: 'PROTECTED_ADMIN_MANUAL',
        reasonCode: 'ADMIN_MANUAL_EXCLUDED',
        primaryProtectionCategory: 'ADMIN_MANUAL_EXCLUDED',
        protectionReasons: ['ADMIN_MANUAL_EXCLUDED'],
        needsManualRetention: false,
        releaseOfflineSessionIds: [],
        requiresFreshConsent: false,
      };
    }
    return {
      itemStatus: 'SKIPPED',
      actionTaken: 'SKIPPED_NOT_ACTIVE',
      reasonCode: 'ENROLLMENT_NOT_ACTIVE',
      primaryProtectionCategory: null,
      protectionReasons: [],
      needsManualRetention: false,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  const protectionReasons: PrimaryProtectionCategory[] = [];
  if (input.hasCompletedOrCertified) {
    protectionReasons.push('COMPLETED_OR_CERTIFIED');
  }
  if (input.hasOfflineActiveOrAttended) {
    protectionReasons.push('OFFLINE_ACTIVE_OR_ATTENDED');
  }
  if (input.registeredOfflineSessionIds.length > 0) {
    protectionReasons.push('OFFLINE_REGISTERED_SEAT');
  }
  if (input.hasActiveAssessmentTimer) {
    protectionReasons.push('ACTIVE_ASSESSMENT_TIMER');
  }
  if (input.hasAssessmentAttempt) {
    protectionReasons.push('ASSESSMENT_ATTEMPT');
  }
  if (input.hasHomeworkSubmission) {
    protectionReasons.push('HOMEWORK_SUBMISSION');
  }
  if (input.hasInProgressLearning) {
    protectionReasons.push('IN_PROGRESS_LEARNING');
  }
  if (input.validOtherSources.length > 0) {
    protectionReasons.push('OTHER_ACTIVE_SOURCE');
  }
  if (input.hasLegacyUnknown) {
    protectionReasons.push('LEGACY_UNKNOWN');
  }

  const primaryProtectionCategory =
    PROTECTION_PRECEDENCE.find((cat) => protectionReasons.includes(cat)) ??
    null;

  if (input.actionMode === 'DELETE_RULE_KEEP_ENROLLMENTS') {
    if (input.validOtherSources.length > 0) {
      return {
        itemStatus: 'RETAINED',
        actionTaken: 'RETAINED_BY_OTHER_SOURCE',
        reasonCode: 'OTHER_ACTIVE_SOURCE',
        primaryProtectionCategory,
        protectionReasons,
        needsManualRetention: false,
        releaseOfflineSessionIds: [],
        requiresFreshConsent: false,
      };
    }
    if (input.hasLegacyUnknown) {
      return {
        itemStatus: 'RETAINED',
        actionTaken: 'PROTECTED_LEGACY_UNKNOWN',
        reasonCode: 'LEGACY_UNKNOWN',
        primaryProtectionCategory,
        protectionReasons,
        needsManualRetention: false,
        releaseOfflineSessionIds: [],
        requiresFreshConsent: false,
      };
    }
    return {
      itemStatus: 'RETAINED',
      actionTaken: 'CREATED_MANUAL_RETENTION',
      reasonCode: 'MANUAL_RETENTION',
      primaryProtectionCategory,
      protectionReasons,
      needsManualRetention: true,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  if (input.validOtherSources.length > 0) {
    return {
      itemStatus: 'RETAINED',
      actionTaken: 'RETAINED_BY_OTHER_SOURCE',
      reasonCode: 'OTHER_ACTIVE_SOURCE',
      primaryProtectionCategory,
      protectionReasons,
      needsManualRetention: false,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  if (input.hasLegacyUnknown) {
    return {
      itemStatus: 'PROTECTED',
      actionTaken: 'PROTECTED_LEGACY_UNKNOWN',
      reasonCode: 'LEGACY_UNKNOWN',
      primaryProtectionCategory,
      protectionReasons,
      needsManualRetention: false,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  const hasLearningOrAttendanceProtection =
    input.hasCompletedOrCertified ||
    input.hasOfflineActiveOrAttended ||
    input.hasActiveAssessmentTimer ||
    input.hasAssessmentAttempt ||
    input.hasHomeworkSubmission ||
    input.hasInProgressLearning;

  if (hasLearningOrAttendanceProtection) {
    return {
      itemStatus: 'PROTECTED',
      actionTaken: 'PROTECTED_LEARNING',
      reasonCode: primaryProtectionCategory ?? 'IN_PROGRESS_LEARNING',
      primaryProtectionCategory,
      protectionReasons,
      needsManualRetention: true,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  if (input.registeredOfflineSessionIds.length > 0) {
    if (!input.offlineSeatConsent) {
      return {
        itemStatus: 'PROTECTED',
        actionTaken: 'PROTECTED_OFFLINE_SEAT',
        reasonCode: 'OFFLINE_SEAT_CONSENT_REQUIRED',
        primaryProtectionCategory,
        protectionReasons,
        needsManualRetention: false,
        releaseOfflineSessionIds: [],
        requiresFreshConsent: true,
      };
    }
    return {
      itemStatus: 'APPLIED',
      actionTaken: 'REVOKED_SMART_REVOKE',
      reasonCode: 'SMART_REVOKE_WITH_SEAT_CONSENT',
      primaryProtectionCategory,
      protectionReasons,
      needsManualRetention: false,
      releaseOfflineSessionIds: input.registeredOfflineSessionIds,
      requiresFreshConsent: false,
    };
  }

  return {
    itemStatus: 'APPLIED',
    actionTaken: 'REVOKED_SMART_REVOKE',
    reasonCode: 'SMART_REVOKE_ELIGIBLE',
    primaryProtectionCategory: null,
    protectionReasons: [],
    needsManualRetention: false,
    releaseOfflineSessionIds: [],
    requiresFreshConsent: false,
  };
}
