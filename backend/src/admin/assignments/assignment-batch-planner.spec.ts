import {
  collectAuthoritativeOtherSources,
  planSmartRevokeBatchPair,
} from './assignment-batch-planner';

describe('assignment-batch-planner', () => {
  const baseInput = {
    enrollmentStatus: 'ACTIVE' as const,
    cancellationReason: null,
    progress: 0,
    actionMode: 'DELETE_RULE_REVOKE_ELIGIBLE' as const,
    offlineSeatConsent: false,
    consentedEntry: undefined,
    registeredSeats: [],
    validOtherSources: [],
    hasLegacyUnknown: false,
    hasCompletedOrCertified: false,
    hasOfflineActiveOrAttended: false,
    hasActiveAssessmentTimer: false,
    hasAssessmentAttempt: false,
    hasHomeworkSubmission: false,
    hasInProgressLearning: false,
    hasPreviewId: true,
    previewItem: {
      pairOutcome: 'REVOKE_CANDIDATE',
      primaryProtectionCategory: null,
    },
  };

  it('preserves ADMIN_MANUAL cancelled enrollments without revoking or retaining', () => {
    const res = planSmartRevokeBatchPair({
      ...baseInput,
      enrollmentStatus: 'CANCELLED',
      cancellationReason: 'ADMIN_MANUAL',
    });
    expect(res).toEqual({
      kind: 'DECIDED',
      pairHasBoundOfflineConsent: false,
      decision: expect.objectContaining({
        itemStatus: 'PROTECTED',
        actionTaken: 'PROTECTED_ADMIN_MANUAL',
        primaryProtectionCategory: 'ADMIN_MANUAL_EXCLUDED',
      }),
    });
  });

  it('protects existing learning activity and certificates from revocation', () => {
    const certified = planSmartRevokeBatchPair({
      ...baseInput,
      hasCompletedOrCertified: true,
    });
    expect(certified.kind).toBe('DECIDED');
    if (certified.kind === 'DECIDED') {
      expect(certified.decision.itemStatus).toBe('PROTECTED');
      expect(certified.decision.primaryProtectionCategory).toBe(
        'COMPLETED_OR_CERTIFIED',
      );
    }

    const attempted = planSmartRevokeBatchPair({
      ...baseInput,
      hasAssessmentAttempt: true,
    });
    expect(attempted.kind).toBe('DECIDED');
    if (attempted.kind === 'DECIDED') {
      expect(attempted.decision.itemStatus).toBe('PROTECTED');
      expect(attempted.decision.primaryProtectionCategory).toBe(
        'ASSESSMENT_ATTEMPT',
      );
    }
  });

  it('pauses for fresh consent when an unconsented registered offline seat is present', () => {
    const res = planSmartRevokeBatchPair({
      ...baseInput,
      registeredSeats: [
        { sessionId: 's-1', attendanceId: 'a-1', updatedAtMs: 100 },
      ],
    });
    expect(res).toEqual({ kind: 'PAUSE_OFFLINE_CONSENT_REQUIRED' });
  });

  it('retains pairs outside approved preview scope even when eligible for revoke', () => {
    const res = planSmartRevokeBatchPair({
      ...baseInput,
      previewItem: {
        pairOutcome: 'UNCHANGED',
        primaryProtectionCategory: null,
      },
    });
    expect(res.kind).toBe('DECIDED');
    if (res.kind === 'DECIDED') {
      expect(res.decision.itemStatus).toBe('RETAINED');
      expect(res.decision.reasonCode).toBe('OUTSIDE_APPROVED_PREVIEW_SCOPE');
      expect(res.decision.needsManualRetention).toBe(true);
    }
  });

  it('collects authoritative other sources while flagging LEGACY_UNKNOWN and skipping withdrawn rules', () => {
    const collected = collectAuthoritativeOtherSources({
      sources: [
        {
          sourceType: 'COURSE_ASSIGNMENT',
          sourceKey: 'COURSE_ASSIGNMENT:r-cur',
          assignmentRuleId: 'r-cur',
          enrollmentRequestId: null,
          assignmentRule: null,
          enrollmentRequest: null,
        },
        {
          sourceType: 'COURSE_ASSIGNMENT',
          sourceKey: 'COURSE_ASSIGNMENT:r-withdrawn',
          assignmentRuleId: 'r-withdrawn',
          enrollmentRequestId: null,
          assignmentRule: null,
          enrollmentRequest: null,
        },
        {
          sourceType: 'LEGACY_UNKNOWN',
          sourceKey: 'LEGACY_UNKNOWN',
          assignmentRuleId: null,
          enrollmentRequestId: null,
          assignmentRule: null,
          enrollmentRequest: null,
        },
        {
          sourceType: 'SELF_ENROLLMENT',
          sourceKey: 'SELF_ENROLLMENT',
          assignmentRuleId: null,
          enrollmentRequestId: null,
          assignmentRule: null,
          enrollmentRequest: null,
        },
      ],
      currentRuleId: 'r-cur',
      withdrawnOtherRulePairs: new Set(['r-withdrawn:u-1:c-1']),
      userId: 'u-1',
      courseId: 'c-1',
      course: {
        id: 'c-1',
        status: 'PUBLISHED',
        enrollmentMode: 'PUBLIC',
      },
      userMeta: {
        activeAcademic: true,
        orgUnitId: null,
        roleIds: new Set(),
      },
      allUnits: [],
    });

    expect(collected).toEqual({
      validOtherSources: ['SELF_ENROLLMENT'],
      hasLegacyUnknown: true,
    });
  });
});
