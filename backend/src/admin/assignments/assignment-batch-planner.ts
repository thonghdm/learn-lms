import {
  CourseEnrollmentMode,
  CourseStatus,
  EnrollmentCancellationReason,
  EnrollmentStatus,
} from '@prisma/client';
import {
  BoundOfflineSeat,
  ConsentedOfflineMapEntry,
  hasAllRegisteredSeatsConsent,
} from './assignment-offline-consent';
import {
  AuthoritativeSourceInput,
  DeleteAssignmentMode,
  evaluateSmartRevokePairDecision,
  isSourceAuthoritativelyValid,
  SmartRevokePairDecision,
  SourceUserMeta,
} from './smart-revoke-decision';

export interface BatchSourceRecord extends AuthoritativeSourceInput {
  sourceKey: string;
}

export type PlannedSmartRevokePairResult =
  | { kind: 'PAUSE_OFFLINE_CONSENT_REQUIRED' }
  | {
      kind: 'DECIDED';
      decision: SmartRevokePairDecision;
      pairHasBoundOfflineConsent: boolean;
    };

export function collectAuthoritativeOtherSources(input: {
  sources: BatchSourceRecord[];
  currentRuleId: string | null;
  withdrawnOtherRulePairs: Set<string>;
  userId: string;
  courseId: string;
  course: {
    id: string;
    status: CourseStatus;
    enrollmentMode: CourseEnrollmentMode;
  };
  userMeta: SourceUserMeta | undefined;
  allUnits: Array<{ id: string; parentId: string | null }>;
}): { validOtherSources: string[]; hasLegacyUnknown: boolean } {
  const validOtherSources: string[] = [];
  let hasLegacyUnknown = false;

  for (const src of input.sources) {
    if (src.assignmentRuleId === input.currentRuleId) continue;
    if (
      src.assignmentRuleId &&
      input.withdrawnOtherRulePairs.has(
        `${src.assignmentRuleId}:${input.userId}:${input.courseId}`,
      )
    ) {
      continue;
    }
    if (src.sourceType === 'LEGACY_UNKNOWN') {
      hasLegacyUnknown = true;
      continue;
    }
    if (
      isSourceAuthoritativelyValid(
        src,
        input.userId,
        input.course,
        input.userMeta,
        input.allUnits,
      )
    ) {
      validOtherSources.push(src.sourceKey);
    }
  }

  return { validOtherSources, hasLegacyUnknown };
}

export function planSmartRevokeBatchPair(input: {
  enrollmentStatus: EnrollmentStatus;
  cancellationReason: EnrollmentCancellationReason | null;
  progress: number;
  actionMode: DeleteAssignmentMode;
  offlineSeatConsent: boolean;
  consentedEntry: ConsentedOfflineMapEntry | undefined;
  registeredSeats: BoundOfflineSeat[];
  validOtherSources: string[];
  hasLegacyUnknown: boolean;
  hasCompletedOrCertified: boolean;
  hasOfflineActiveOrAttended: boolean;
  hasActiveAssessmentTimer: boolean;
  hasAssessmentAttempt: boolean;
  hasHomeworkSubmission: boolean;
  hasInProgressLearning: boolean;
  hasPreviewId: boolean;
  previewItem:
    | {
        pairOutcome: string;
        primaryProtectionCategory: string | null;
      }
    | undefined;
  requirePairConsentForPreviewScope?: boolean;
}): PlannedSmartRevokePairResult {
  const pairHasBoundOfflineConsent = hasAllRegisteredSeatsConsent(
    input.offlineSeatConsent,
    input.consentedEntry,
    input.registeredSeats,
  );

  let decision = evaluateSmartRevokePairDecision({
    enrollmentStatus: input.enrollmentStatus,
    cancellationReason: input.cancellationReason,
    actionMode: input.actionMode,
    offlineSeatConsent: pairHasBoundOfflineConsent,
    validOtherSources: input.validOtherSources,
    hasLegacyUnknown: input.hasLegacyUnknown,
    hasCompletedOrCertified:
      input.hasCompletedOrCertified || input.progress >= 100,
    hasOfflineActiveOrAttended: input.hasOfflineActiveOrAttended,
    registeredOfflineSessionIds: input.registeredSeats.map((s) => s.sessionId),
    hasActiveAssessmentTimer: input.hasActiveAssessmentTimer,
    hasAssessmentAttempt: input.hasAssessmentAttempt,
    hasHomeworkSubmission: input.hasHomeworkSubmission,
    hasInProgressLearning: input.hasInProgressLearning || input.progress > 0,
  });

  if (decision.requiresFreshConsent) {
    return { kind: 'PAUSE_OFFLINE_CONSENT_REQUIRED' };
  }

  const consentForScope = input.requirePairConsentForPreviewScope
    ? pairHasBoundOfflineConsent
    : input.offlineSeatConsent;
  const inApprovedDestructiveScope =
    input.previewItem?.pairOutcome === 'REVOKE_CANDIDATE' ||
    (consentForScope &&
      input.previewItem?.primaryProtectionCategory ===
        'OFFLINE_REGISTERED_SEAT');

  if (
    decision.itemStatus === 'APPLIED' &&
    input.hasPreviewId &&
    !inApprovedDestructiveScope
  ) {
    decision = {
      itemStatus: 'RETAINED',
      actionTaken: 'CREATED_MANUAL_RETENTION',
      reasonCode: 'OUTSIDE_APPROVED_PREVIEW_SCOPE',
      primaryProtectionCategory: decision.primaryProtectionCategory,
      protectionReasons: decision.protectionReasons,
      needsManualRetention: true,
      releaseOfflineSessionIds: [],
      requiresFreshConsent: false,
    };
  }

  return {
    kind: 'DECIDED',
    decision,
    pairHasBoundOfflineConsent,
  };
}
